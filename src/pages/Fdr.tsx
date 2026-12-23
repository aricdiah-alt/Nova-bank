import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowDownToLine,
  CalendarClock,
  CheckCircle2,
  Info,
  Loader2,
  Lock,
  TriangleAlert,
  Vault,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  formatTxDate,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account } from "../lib/types";
import { savePlanDraft } from "../lib/planPayment";
import { KycChecking, KycPrompt, useKycStatus } from "../components/KycGate";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

type FdrStatus = "pending_payment" | "active" | "closed";

interface FdrDeposit {
  id: string;
  user_id: string;
  account_id: string;
  principal: number;
  interest_rate: number;
  term_months: number;
  maturity_date: string;
  maturity_value: number;
  status: FdrStatus;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

const TERM_OPTIONS: { months: number; rate: number }[] = [
  { months: 3, rate: 0.06 },
  { months: 6, rate: 0.08 },
  { months: 12, rate: 0.1 },
  { months: 24, rate: 0.12 },
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Maturity value with simple interest for the full term. */
function maturityValueFor(
  principal: number,
  rate: number,
  termMonths: number,
): number {
  return round2(principal * (1 + (rate * termMonths) / 12));
}

function toDateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDateOnly(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

/** Date-only string a whole number of months from today, clamping to shorter months. */
function maturityDateFor(termMonths: number): string {
  const start = new Date();
  const day = start.getDate();
  const target = new Date(start.getFullYear(), start.getMonth() + termMonths, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(day, lastDay));
  return toDateOnly(target);
}

/** Whole days from today until the maturity date. Zero or less means matured. */
function daysRemaining(maturityDate: string): number {
  const today = new Date();
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const maturity = parseDateOnly(maturityDate);
  return Math.round(
    (maturity.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24),
  );
}

function isMissingTable(err: unknown): boolean {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  return (
    code === "PGRST205" ||
    code === "42P01" ||
    /fdr_deposits|does not exist|schema cache|could not find the table/i.test(
      message,
    )
  );
}

const SETUP_MESSAGE =
  "Fixed deposits are not switched on yet. A database update is needed before you can open or manage a deposit here. Please contact support if this message stays.";

type ConfirmKind = "claim" | "break";

export default function Fdr() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const kyc = useKycStatus();
  const [kycAttempted, setKycAttempted] = useState(false);
  const [deposits, setDeposits] = useState<FdrDeposit[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Prefill from an Our Plans Subscribe link, e.g. /app/fdr?amount=500&term=3.
  const [searchParams] = useSearchParams();
  const prefillAmount = parseAmount(searchParams.get("amount") ?? "");
  const prefillTerm = Number(searchParams.get("term"));
  const [showForm, setShowForm] = useState(prefillAmount !== null);
  const [amount, setAmount] = useState(
    prefillAmount !== null ? String(prefillAmount) : "",
  );
  const [termMonths, setTermMonths] = useState(
    TERM_OPTIONS.some((option) => option.months === prefillTerm)
      ? prefillTerm
      : 12,
  );
  const [accountId, setAccountId] = useState("");
  const [createConfirm, setCreateConfirm] = useState(false);
  const [submitting] = useState(false);

  const [confirm, setConfirm] = useState<{
    depositId: string;
    kind: ConfirmKind;
  } | null>(null);
  const [busyDepositId, setBusyDepositId] = useState<string | null>(null);

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(deposits);


  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const accts = await fetchAccounts();
      setAccounts(accts);
      const checking =
        accts.find((a) => a.account_type === "checking") ?? accts[0];
      if (checking) {
        setAccountId((prev) =>
          accts.some((a) => a.id === prev) ? prev : checking.id,
        );
      }
    } catch (err) {
      setError(`Could not load your accounts. ${friendlyError(err)}`);
    }
    try {
      const { data, error: depositsError } = await requireSupabase()
        .from("fdr_deposits")
        .select("*")
        .eq("user_id", user?.id ?? "")
        .order("created_at", { ascending: false });
      if (depositsError) throw depositsError;
      setDeposits((data as FdrDeposit[] | null) ?? []);
      setSetupNeeded(false);
    } catch (err) {
      setDeposits([]);
      if (isMissingTable(err)) {
        setSetupNeeded(true);
      } else {
        setError(`Could not load your fixed deposits. ${friendlyError(err)}`);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const selectedTerm =
    TERM_OPTIONS.find((t) => t.months === termMonths) ?? TERM_OPTIONS[2];

  const estimate = useMemo(() => {
    const principal = parseAmount(amount);
    if (!principal) return null;
    const maturityValue = maturityValueFor(
      principal,
      selectedTerm.rate,
      selectedTerm.months,
    );
    return {
      principal,
      maturityValue,
      interest: round2(maturityValue - principal),
      maturityDate: maturityDateFor(selectedTerm.months),
    };
  }, [amount, selectedTerm]);

  const sourceAccount = accounts.find((a) => a.id === accountId) ?? null;

  function validateCreate(): string | null {
    if (setupNeeded) return SETUP_MESSAGE;
    if (!estimate) return "Enter a valid deposit amount, for example 1000.";
    if (estimate.principal > 100000) {
      return "Fixed deposits are capped at $100,000.";
    }
    if (!sourceAccount) return "Choose your payout account.";
    if (sourceAccount.status !== "active") {
      return `This account is ${sourceAccount.status}, so it cannot be used for this deposit right now.`;
    }
    return null;
  }

  function reviewCreate(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const problem = validateCreate();
    setFormError(problem);
    setCreateConfirm(!problem);
  }

  async function createDeposit() {
    const problem = validateCreate();
    if (problem || !estimate || !sourceAccount || !user) {
      setFormError(problem ?? "Please sign in again and retry.");
      setCreateConfirm(false);
      return;
    }
    const status = await kyc.refresh();
    if (status !== "approved") {
      setKycAttempted(true);
      setShowForm(false);
      setCreateConfirm(false);
      return;
    }
    const draft = savePlanDraft({
      kind: "fdr",
      accountId: sourceAccount.id,
      amountDue: estimate.principal,
      termMonths: selectedTerm.months,
      interestRate: selectedTerm.rate,
      title: `Fixed deposit: ${formatUsd(estimate.principal)} for ${selectedTerm.months} months`,
      summary: `${(selectedTerm.rate * 100).toFixed(0)}% per year. Projected maturity value ${formatUsd(estimate.maturityValue)}, paid to your ${accountLabel(sourceAccount)}. The term starts once we approve your payment.`,
    });
    navigate("/app/grow/pay", { state: { draft } });
  }

  async function closeDeposit(deposit: FdrDeposit, kind: ConfirmKind) {
    setFormError(null);
    setNotice(null);
    if (setupNeeded) {
      setFormError(SETUP_MESSAGE);
      return;
    }
    const account =
      accounts.find((a) => a.id === deposit.account_id) ?? null;
    const principal = round2(Number(deposit.principal));
    const maturityValue = round2(Number(deposit.maturity_value));
    const payout = kind === "claim" ? maturityValue : principal;
    if (!account) {
      setFormError(
        "The account linked to this deposit could not be found. Please contact support.",
      );
      return;
    }
    if (kind === "claim" && daysRemaining(deposit.maturity_date) > 0) {
      setFormError(
        "This deposit has not matured yet, so the maturity value cannot be claimed. You can break it early instead, but the interest would be forfeited.",
      );
      setConfirm(null);
      return;
    }
    setBusyDepositId(deposit.id);
    // Mark the deposit closed first, guarded on it still being active, so a
    // payout can never be credited twice for the same deposit.
    try {
      const { data, error: updateError } = await requireSupabase()
        .from("fdr_deposits")
        .update({ status: "closed", closed_at: new Date().toISOString() })
        .eq("id", deposit.id)
        .eq("user_id", user?.id ?? "")
        .eq("status", "active")
        .select("id");
      if (updateError) throw updateError;
      if (!data || data.length === 0) {
        throw new Error("Deposit was no longer active.");
      }
    } catch (err) {
      setConfirm(null);
      setFormError(
        isMissingTable(err)
          ? SETUP_MESSAGE
          : "This deposit could not be closed, and no money has moved. Please refresh the page and try again.",
      );
      setBusyDepositId(null);
      await load();
      return;
    }
    setConfirm(null);
    try {
      const { error: payoutError } = await requireSupabase().rpc(
        "simulate_deposit",
        {
          p_account_id: account.id,
          p_amount: payout,
          p_description:
            kind === "claim"
              ? "FDR maturity payout"
              : "FDR early closure refund",
        },
      );
      if (payoutError) throw payoutError;
    } catch {
      setFormError(
        kind === "claim"
          ? `This deposit has been closed, but the maturity payout of ${formatUsd(payout)} could not be credited to your ${account.account_type} account. Please contact support so the payout can be completed.`
          : `This deposit has been closed, but the refund of your ${formatUsd(payout)} principal could not be credited to your ${account.account_type} account. Please contact support so the refund can be completed.`,
      );
      setBusyDepositId(null);
      await load();
      return;
    }
    setNotice(
      kind === "claim"
        ? `Maturity claimed. ${formatUsd(maturityValue)} has been credited to your ${account.account_type} account, including ${formatUsd(round2(maturityValue - principal))} of interest.`
        : `Deposit closed early. Your principal of ${formatUsd(principal)} has been refunded to your ${account.account_type} account. No interest was paid.`,
    );
    setBusyDepositId(null);
    await load();
  }

  return (
    <div>
      <PageHeader
        title="Fixed deposits"
        subtitle="Fixed Deposit Receipt: lock in a lump sum for a set term and earn a higher rate."
      />

      <section className="nova-gradient mt-6 rounded-3xl p-5 text-white shadow-lg shadow-violet-600/20 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <Vault className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold">
              Higher rates for money you can set aside
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-white/90">
              Deposit a lump sum for 3 to 24 months, paid by crypto payment
              or bank transfer. Longer terms earn more, up to{" "}
              <strong className="text-amber-300">12% per year</strong>. Your
              deposit activates once we approve your payment, and at maturity
              you claim it back with interest. If you
              need the money sooner, you can break the deposit early, but the
              interest is forfeited and only your principal is refunded.
            </p>
          </div>
        </div>
      </section>

      {setupNeeded && <ErrorBanner message={SETUP_MESSAGE} onRetry={() => void load()} />}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {formError && <ErrorBanner message={formError} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      <div className="mt-6">
        <button
          type="button"
          disabled={setupNeeded}
          onClick={() => {
            void (async () => {
              if (showForm) {
                setShowForm(false);
                setCreateConfirm(false);
                return;
              }
              const status = await kyc.refresh();
              if (status !== "approved") {
                setKycAttempted(true);
                setShowForm(false);
                return;
              }
              setKycAttempted(false);
              setShowForm(true);
              setCreateConfirm(false);
            })();
          }}
          className={primaryButtonClass}
        >
          <Lock className="h-4 w-4 shrink-0" />
          {showForm ? "Close form" : "Open a fixed deposit"}
        </button>
      </div>

      {(kycAttempted || (showForm && !kyc.loading)) && !kyc.approved && (
        <KycPrompt status={kyc.status} feature="Opening a fixed deposit is restricted." />
      )}
      {showForm && kyc.loading && <KycChecking />}
      {showForm && kyc.approved && !setupNeeded && (
        <form
          onSubmit={reviewCreate}
          className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="fdr-amount" className={labelClass}>
                Deposit amount (USD)
              </label>
              <input
                id="fdr-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="1000"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setCreateConfirm(false);
                }}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="fdr-account" className={labelClass}>
                Payout account
              </label>
              <select
                id="fdr-account"
                value={accountId}
                onChange={(e) => {
                  setAccountId(e.target.value);
                  setCreateConfirm(false);
                }}
                className={inputClass}
              >
                {accounts.map((acct) => (
                  <option key={acct.id} value={acct.id}>
                    {accountLabel(acct)} ({formatUsd(Number(acct.balance))})
                    {acct.status !== "active" ? ` (${acct.status})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="mt-5">
            <legend className={labelClass}>Term and rate</legend>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {TERM_OPTIONS.map((option) => (
                <button
                  key={option.months}
                  type="button"
                  aria-pressed={termMonths === option.months}
                  onClick={() => {
                    setTermMonths(option.months);
                    setCreateConfirm(false);
                  }}
                  className={`min-h-11 rounded-2xl border px-4 py-3 text-left shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                    termMonths === option.months
                      ? "border-violet-500 bg-violet-50 dark:bg-violet-950 ring-2 ring-violet-200 dark:ring-violet-900"
                      : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <span className="block text-sm font-bold text-slate-900 dark:text-slate-100">
                    {option.months} months
                  </span>
                  <span className="block text-xs font-semibold text-teal-700 dark:text-teal-300">
                    {(option.rate * 100).toFixed(0)}% per year
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          {estimate ? (
            <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-violet-50 dark:bg-violet-950 p-4 text-sm lg:grid-cols-4">
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">You deposit</p>
                <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.principal)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">Interest</p>
                <p className="break-words text-base font-extrabold text-teal-700 dark:text-teal-300">
                  {formatUsd(estimate.interest)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {(selectedTerm.rate * 100).toFixed(0)}% per year for{" "}
                  {selectedTerm.months} months
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">
                  Maturity value
                </p>
                <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.maturityValue)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">
                  Maturity date
                </p>
                <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {formatTxDate(estimate.maturityDate)}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-5 flex items-start gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" />
              Enter an amount and pick a term to see your maturity date and
              maturity value.
            </p>
          )}

          {!createConfirm ? (
            <button
              type="submit"
              disabled={submitting}
              className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
            >
              Review deposit
            </button>
          ) : (
            estimate &&
            sourceAccount && (
              <div className="mt-6 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950 p-4">
                <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span>
                    Next, choose how to pay {formatUsd(estimate.principal)}:
                    crypto payment or bank transfer. Your deposit activates
                    once we approve your payment, and the term starts then.
                    You can later claim {formatUsd(estimate.maturityValue)}{" "}
                    into your {accountLabel(sourceAccount)}. Breaking the
                    deposit early refunds your principal only, with no
                    interest.
                  </span>
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void createDeposit()}
                    className={primaryButtonClass}
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    Continue to payment
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setCreateConfirm(false)}
                    className={secondaryButtonClass}
                  >
                    Go back
                  </button>
                </div>
              </div>
            )
          )}
        </form>
      )}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : deposits.length === 0 && !error && !setupNeeded ? (
        <div className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm">
          <Vault className="mx-auto h-10 w-10 text-violet-600 dark:text-violet-300" />
          <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">
            No fixed deposits yet
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Open a deposit above and it will appear here with its maturity
            date, maturity value and days remaining.
          </p>
        </div>
      ) : (
        <div ref={listRef} className="mt-7 scroll-mt-24 space-y-5">
          {pageItems.map((deposit) => {
            const principal = Number(deposit.principal);
            const maturityValue = Number(deposit.maturity_value);
            const remaining = daysRemaining(deposit.maturity_date);
            const matured = deposit.status === "active" && remaining <= 0;
            const account =
              accounts.find((a) => a.id === deposit.account_id) ?? null;
            const busy = busyDepositId === deposit.id;
            const confirmKind =
              confirm?.depositId === deposit.id ? confirm.kind : null;
            return (
              <section
                key={deposit.id}
                className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(principal)} for {deposit.term_months} months
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      Opened {formatTxDate(deposit.created_at)} ·{" "}
                      {(Number(deposit.interest_rate) * 100).toFixed(1)}% per
                      year
                      {account ? ` · ${accountLabel(account)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {matured && (
                      <span className="rounded-full bg-amber-100 dark:bg-amber-950 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">
                        Matured
                      </span>
                    )}
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        deposit.status === "active"
                          ? "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300"
                          : deposit.status === "pending_payment"
                            ? "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                            : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {deposit.status === "active"
                        ? "Active"
                        : deposit.status === "pending_payment"
                          ? "Pending payment"
                          : "Closed"}
                    </span>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Principal
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(principal)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Maturity value
                    </p>
                    <p className="break-words text-base font-extrabold text-teal-700 dark:text-teal-300">
                      {formatUsd(maturityValue)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Includes {formatUsd(round2(maturityValue - principal))}{" "}
                      interest
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Maturity date
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatTxDate(deposit.maturity_date)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      {deposit.status === "closed"
                        ? "Closed on"
                        : "Time remaining"}
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {deposit.status === "closed"
                        ? deposit.closed_at
                          ? formatTxDate(deposit.closed_at)
                          : "Closed"
                        : deposit.status === "pending_payment"
                          ? "Starts on approval"
                          : matured
                            ? "Ready to claim"
                          : remaining === 1
                            ? "1 day"
                            : `${remaining} days`}
                    </p>
                  </div>
                </div>

                {deposit.status === "active" && confirmKind === null && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    {matured ? (
                      <button
                        type="button"
                        disabled={busy || setupNeeded}
                        onClick={() =>
                          setConfirm({ depositId: deposit.id, kind: "claim" })
                        }
                        className={primaryButtonClass}
                      >
                        <ArrowDownToLine className="h-4 w-4 shrink-0" />
                        Claim maturity
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || setupNeeded}
                        onClick={() =>
                          setConfirm({ depositId: deposit.id, kind: "break" })
                        }
                        className={secondaryButtonClass}
                      >
                        <CalendarClock className="h-4 w-4 shrink-0" />
                        Break early
                      </button>
                    )}
                  </div>
                )}

                {deposit.status === "active" && confirmKind === "claim" && (
                  <div className="mt-5 rounded-2xl border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950 p-4">
                    <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300" />
                      <span>
                        Confirm: {formatUsd(maturityValue)} will be credited
                        to your {account?.account_type ?? "linked"} account,
                        made up of your {formatUsd(principal)} deposit plus{" "}
                        {formatUsd(round2(maturityValue - principal))} of
                        interest. This deposit will then be closed.
                      </span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void closeDeposit(deposit, "claim")}
                        className={primaryButtonClass}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        Confirm claim
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(null)}
                        className={secondaryButtonClass}
                      >
                        Go back
                      </button>
                    </div>
                  </div>
                )}

                {deposit.status === "active" && confirmKind === "break" && (
                  <div className="mt-5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950 p-4">
                    <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" />
                      <span>
                        Break this deposit early? It matures on{" "}
                        {formatTxDate(deposit.maturity_date)}, and breaking it
                        now forfeits all interest. Only your principal of{" "}
                        {formatUsd(principal)} will be refunded to your{" "}
                        {account?.account_type ?? "linked"} account, and this
                        cannot be undone.
                      </span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void closeDeposit(deposit, "break")}
                        className={primaryButtonClass}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        Confirm early closure
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(null)}
                        className={secondaryButtonClass}
                      >
                        Keep deposit
                      </button>
                    </div>
                  </div>
                )}

                {deposit.status === "pending_payment" && (
                  <p className="mt-5 rounded-2xl bg-amber-50 dark:bg-amber-950 px-4 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300">
                    Pending payment approval. This deposit is not active yet
                    and the term starts once we approve your payment.
                  </p>
                )}
                {deposit.status === "closed" && (
                  <p className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
                    This deposit is closed. The payout was credited to your
                    linked account.
                  </p>
                )}
              </section>
            );
          })}
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Fixed deposits"
          />
        </div>
      )}
    </div>
  );
}
