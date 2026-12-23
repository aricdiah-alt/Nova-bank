import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CalendarClock,
  CheckCircle2,
  CircleX,
  Info,
  Loader2,
  PiggyBank,
  TriangleAlert,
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

type DpsStatus = "pending_payment" | "active" | "completed" | "cancelled";

interface DpsPlan {
  id: string;
  user_id: string;
  account_id: string;
  monthly_amount: number;
  tenure_months: number;
  interest_rate: number;
  installments_paid: number;
  accumulated: number;
  status: DpsStatus;
  next_due_date: string | null;
  created_at: string;
  updated_at: string;
}

const DPS_RATE = 0.08;
const TENURE_OPTIONS = [6, 12, 24, 36];

const STATUS_STYLES: Record<DpsStatus, string> = {
  pending_payment: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300",
  active: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300",
  completed: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  cancelled: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300",
};

const STATUS_LABELS: Record<DpsStatus, string> = {
  pending_payment: "Pending payment",
  active: "Active",
  completed: "Completed",
  cancelled: "Cancelled",
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Projected maturity value: future value of monthly deposits paid at the start of each month. */
function projectedMaturity(
  monthly: number,
  tenureMonths: number,
  annualRate: number,
): number {
  const r = annualRate / 12;
  if (r === 0) return round2(monthly * tenureMonths);
  return round2(
    monthly * ((Math.pow(1 + r, tenureMonths) - 1) / r) * (1 + r),
  );
}

function toDateOnly(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Add whole months to a date-only string (or today), clamping to the end of shorter months. */
function addMonthsToDateOnly(base: string | null, months: number): string {
  const start = base ? parseDateOnly(base) : new Date();
  const day = start.getDate();
  const target = new Date(start.getFullYear(), start.getMonth() + months, 1);
  const lastDay = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(day, lastDay));
  return toDateOnly(target);
}

function parseDateOnly(value: string): Date {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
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
    /dps_plans|does not exist|schema cache|could not find the table/i.test(
      message,
    )
  );
}

const SETUP_MESSAGE =
  "DPS plans are not switched on yet. A database update is needed before you can open or manage a plan here. Please contact support if this message stays.";

type ConfirmKind = "pay" | "cancel";

export default function Dps() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const kyc = useKycStatus();
  const [kycAttempted, setKycAttempted] = useState(false);
  const [plans, setPlans] = useState<DpsPlan[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Prefill from an Our Plans Subscribe link, e.g. /app/dps?amount=50&months=12.
  const [searchParams] = useSearchParams();
  const prefillAmount = parseAmount(searchParams.get("amount") ?? "");
  const prefillMonths = Number(searchParams.get("months"));
  const [showForm, setShowForm] = useState(prefillAmount !== null);
  const [amount, setAmount] = useState(
    prefillAmount !== null ? String(prefillAmount) : "",
  );
  const [tenure, setTenure] = useState(
    TENURE_OPTIONS.includes(prefillMonths) ? prefillMonths : 12,
  );
  const [accountId, setAccountId] = useState("");
  const [createConfirm, setCreateConfirm] = useState(false);
  const [submitting] = useState(false);

  const [confirm, setConfirm] = useState<{
    planId: string;
    kind: ConfirmKind;
  } | null>(null);
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(plans);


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
      const { data, error: plansError } = await requireSupabase()
        .from("dps_plans")
        .select("*")
        .eq("user_id", user?.id ?? "")
        .order("created_at", { ascending: false });
      if (plansError) throw plansError;
      setPlans((data as DpsPlan[] | null) ?? []);
      setSetupNeeded(false);
    } catch (err) {
      setPlans([]);
      if (isMissingTable(err)) {
        setSetupNeeded(true);
      } else {
        setError(`Could not load your DPS plans. ${friendlyError(err)}`);
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const estimate = useMemo(() => {
    const monthly = parseAmount(amount);
    if (!monthly) return null;
    const maturity = projectedMaturity(monthly, tenure, DPS_RATE);
    const totalDeposited = round2(monthly * tenure);
    return {
      monthly,
      maturity,
      totalDeposited,
      interest: round2(maturity - totalDeposited),
    };
  }, [amount, tenure]);

  const sourceAccount = accounts.find((a) => a.id === accountId) ?? null;

  function validateCreate(): string | null {
    if (setupNeeded) return SETUP_MESSAGE;
    if (!estimate) return "Enter a valid monthly amount, for example 100.";
    if (estimate.monthly > 100000) {
      return "Monthly installments are capped at $100,000.";
    }
    if (!sourceAccount) return "Choose your payout account.";
    if (sourceAccount.status !== "active") {
      return `This account is ${sourceAccount.status}, so it cannot be used for this plan right now.`;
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

  async function createPlan() {
    const problem = validateCreate();
    if (problem || !estimate || !sourceAccount || !user) {
      setFormError(problem ?? "Please sign in again and retry.");
      setCreateConfirm(false);
      return;
    }
    // KYC is re-checked at the point of paying, not just on page load.
    const status = await kyc.refresh();
    if (status !== "approved") {
      setKycAttempted(true);
      setShowForm(false);
      setCreateConfirm(false);
      return;
    }
    const draft = savePlanDraft({
      kind: "dps",
      accountId: sourceAccount.id,
      amountDue: estimate.monthly,
      termMonths: tenure,
      interestRate: DPS_RATE,
      title: `DPS plan: ${formatUsd(estimate.monthly)} a month for ${tenure} months`,
      summary: `First installment due now. Projected maturity value ${formatUsd(estimate.maturity)} at 8% per year. Payouts go to your ${accountLabel(sourceAccount)}.`,
    });
    navigate("/app/grow/pay", { state: { draft } });
  }

  async function payInstallment(plan: DpsPlan) {
    setFormError(null);
    setNotice(null);
    if (setupNeeded) {
      setFormError(SETUP_MESSAGE);
      return;
    }
    const account = accounts.find((a) => a.id === plan.account_id) ?? null;
    const monthly = Number(plan.monthly_amount);
    if (!account) {
      setFormError(
        "The account linked to this plan could not be found. Please contact support.",
      );
      return;
    }
    if (account.status !== "active") {
      setFormError(
        `Your ${account.account_type} account is ${account.status}, so this installment cannot be paid right now.`,
      );
      return;
    }
    if (monthly > Number(account.balance)) {
      setFormError(
        `Insufficient funds for this installment. Your ${account.account_type} balance is ${formatUsd(Number(account.balance))}. Add funds and try again.`,
      );
      return;
    }
    setBusyPlanId(plan.id);
    try {
      const { error: rpcError } = await requireSupabase().rpc(
        "simulate_withdrawal",
        {
          p_account_id: account.id,
          p_amount: monthly,
          p_description: "DPS installment",
        },
      );
      if (rpcError) throw rpcError;
    } catch (err) {
      setFormError(friendlyError(err));
      setBusyPlanId(null);
      return;
    }
    const newPaid = plan.installments_paid + 1;
    const isFinal = newPaid >= plan.tenure_months;
    const maturity = projectedMaturity(
      monthly,
      plan.tenure_months,
      Number(plan.interest_rate),
    );
    try {
      const { data, error: updateError } = await requireSupabase()
        .from("dps_plans")
        .update({
          installments_paid: newPaid,
          accumulated: round2(Number(plan.accumulated) + monthly),
          status: isFinal ? "completed" : "active",
          next_due_date: isFinal
            ? null
            : addMonthsToDateOnly(plan.next_due_date, 1),
        })
        .eq("id", plan.id)
        .eq("user_id", user?.id ?? "")
        .eq("status", "active")
        .select("id");
      if (updateError) throw updateError;
      if (!data || data.length === 0) {
        throw new Error("Plan was no longer active.");
      }
    } catch {
      setConfirm(null);
      setFormError(
        `Your installment of ${formatUsd(monthly)} was debited from your ${account.account_type} account, but the plan could not be updated, so it may still show ${plan.installments_paid} of ${plan.tenure_months} installments paid. Please do not pay again. Contact support with the date and amount so this can be put right.`,
      );
      setBusyPlanId(null);
      await load();
      return;
    }
    setConfirm(null);
    if (!isFinal) {
      setNotice(
        `Installment paid. You have now paid ${newPaid} of ${plan.tenure_months} installments, with ${formatUsd(round2(Number(plan.accumulated) + monthly))} saved so far.`,
      );
      setBusyPlanId(null);
      await load();
      return;
    }
    // Final installment: plan is marked completed before the payout is
    // credited, so a failure here cannot lead to a double payout.
    try {
      const { error: payoutError } = await requireSupabase().rpc(
        "simulate_deposit",
        {
          p_account_id: account.id,
          p_amount: maturity,
          p_description: "DPS maturity payout",
        },
      );
      if (payoutError) throw payoutError;
    } catch {
      setFormError(
        `Your final installment was paid and this plan is now completed, but the maturity payout of ${formatUsd(maturity)} could not be credited to your ${account.account_type} account. Please contact support so the payout can be completed.`,
      );
      setBusyPlanId(null);
      await load();
      return;
    }
    const totalDeposited = round2(monthly * plan.tenure_months);
    setNotice(
      `Plan completed. A maturity payout of ${formatUsd(maturity)} has been credited to your ${account.account_type} account. That is your ${formatUsd(totalDeposited)} of installments plus ${formatUsd(round2(maturity - totalDeposited))} of interest.`,
    );
    setBusyPlanId(null);
    await load();
  }

  async function cancelPlan(plan: DpsPlan) {
    setFormError(null);
    setNotice(null);
    if (setupNeeded) {
      setFormError(SETUP_MESSAGE);
      return;
    }
    const account = accounts.find((a) => a.id === plan.account_id) ?? null;
    const refund = round2(Number(plan.accumulated));
    if (!account) {
      setFormError(
        "The account linked to this plan could not be found. Please contact support.",
      );
      return;
    }
    setBusyPlanId(plan.id);
    // Mark the plan cancelled first, guarded on it still being active, so a
    // refund can never be paid twice for the same plan.
    try {
      const { data, error: updateError } = await requireSupabase()
        .from("dps_plans")
        .update({ status: "cancelled", next_due_date: null })
        .eq("id", plan.id)
        .eq("user_id", user?.id ?? "")
        .eq("status", "active")
        .select("id");
      if (updateError) throw updateError;
      if (!data || data.length === 0) {
        throw new Error("Plan was no longer active.");
      }
    } catch (err) {
      setConfirm(null);
      setFormError(
        isMissingTable(err)
          ? SETUP_MESSAGE
          : "This plan could not be cancelled, and no money has moved. Please refresh the page and try again.",
      );
      setBusyPlanId(null);
      await load();
      return;
    }
    setConfirm(null);
    if (refund > 0) {
      try {
        const { error: refundError } = await requireSupabase().rpc(
          "simulate_deposit",
          {
            p_account_id: account.id,
            p_amount: refund,
            p_description: "DPS cancellation refund",
          },
        );
        if (refundError) throw refundError;
      } catch {
        setFormError(
          `This plan has been cancelled, but the refund of ${formatUsd(refund)} could not be credited to your ${account.account_type} account. Please contact support so the refund can be completed.`,
        );
        setBusyPlanId(null);
        await load();
        return;
      }
    }
    setNotice(
      `Plan cancelled. ${formatUsd(refund)} has been refunded to your ${account.account_type} account.`,
    );
    setBusyPlanId(null);
    await load();
  }

  return (
    <div>
      <PageHeader
        title="DPS savings"
        subtitle="Deposit Pension Scheme: save a fixed amount every month and earn interest on the way."
      />

      <section className="nova-gradient mt-6 rounded-3xl p-5 text-white shadow-lg shadow-violet-600/20 sm:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <PiggyBank className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold">
              Build a lump sum, one month at a time
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-white/90">
              Choose a monthly amount and a term of 6 to 36 months. You pay
              your first installment by crypto payment or bank transfer, and
              the plan activates once we approve your payment. Then you pay
              each month from this page. At the end of the term, your installments
              are paid back with interest at{" "}
              <strong className="text-amber-300">8% per year</strong>. If you
              cancel early, the installments you have paid in are refunded.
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
          <PiggyBank className="h-4 w-4 shrink-0" />
          {showForm ? "Close form" : "Open a DPS plan"}
        </button>
      </div>

      {(kycAttempted || (showForm && !kyc.loading)) && !kyc.approved && (
        <KycPrompt status={kyc.status} feature="Opening a DPS plan is restricted." />
      )}
      {showForm && kyc.loading && <KycChecking />}
      {showForm && kyc.approved && !setupNeeded && (
        <form
          onSubmit={reviewCreate}
          className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="dps-amount" className={labelClass}>
                Monthly amount (USD)
              </label>
              <input
                id="dps-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="100"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setCreateConfirm(false);
                }}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="dps-account" className={labelClass}>
                Payout account
              </label>
              <select
                id="dps-account"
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
            <legend className={labelClass}>Term at 8% per year</legend>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {TENURE_OPTIONS.map((months) => (
                <button
                  key={months}
                  type="button"
                  aria-pressed={tenure === months}
                  onClick={() => {
                    setTenure(months);
                    setCreateConfirm(false);
                  }}
                  className={`min-h-11 rounded-2xl border px-4 py-3 text-sm font-bold shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                    tenure === months
                      ? "border-violet-500 bg-violet-50 dark:bg-violet-950 text-violet-800 dark:text-violet-200 ring-2 ring-violet-200 dark:ring-violet-900"
                      : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  {months} months
                </button>
              ))}
            </div>
          </fieldset>

          {estimate ? (
            <div className="mt-5 grid grid-cols-2 gap-4 rounded-2xl bg-violet-50 dark:bg-violet-950 p-4 text-sm lg:grid-cols-4">
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">You pay in</p>
                <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.totalDeposited)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {formatUsd(estimate.monthly)} x {tenure} months
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">
                  Projected interest
                </p>
                <p className="break-words text-base font-extrabold text-teal-700 dark:text-teal-300">
                  {formatUsd(estimate.interest)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">
                  Projected maturity value
                </p>
                <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.maturity)}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-slate-500 dark:text-slate-400">Rate</p>
                <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  8% per year
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-5 flex items-start gap-2 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" />
              Enter a monthly amount to see your projected maturity value.
              Projections assume every installment is paid on time.
            </p>
          )}

          {!createConfirm ? (
            <button
              type="submit"
              disabled={submitting}
              className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
            >
              Review plan
            </button>
          ) : (
            estimate &&
            sourceAccount && (
              <div className="mt-6 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950 p-4">
                <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                  <span>
                    Next, choose how to pay your first installment of{" "}
                    {formatUsd(estimate.monthly)}: crypto payment or bank
                    transfer. Your plan activates once we approve your
                    payment. You will then pay {formatUsd(estimate.monthly)} a
                    month for {tenure - 1} more months, with a projected
                    maturity value of {formatUsd(estimate.maturity)}. Payouts
                    go to your {accountLabel(sourceAccount)}.
                  </span>
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void createPlan()}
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
      ) : plans.length === 0 && !error && !setupNeeded ? (
        <div className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm">
          <PiggyBank className="mx-auto h-10 w-10 text-violet-600 dark:text-violet-300" />
          <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">
            No DPS plans yet
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Open a plan above and it will appear here with your progress, next
            due date and projected maturity value.
          </p>
        </div>
      ) : (
        <div ref={listRef} className="mt-7 scroll-mt-24 space-y-5">
          {pageItems.map((plan) => {
            const monthly = Number(plan.monthly_amount);
            const accumulated = Number(plan.accumulated);
            const maturity = projectedMaturity(
              monthly,
              plan.tenure_months,
              Number(plan.interest_rate),
            );
            const progress =
              plan.tenure_months > 0
                ? Math.min(
                    100,
                    (plan.installments_paid / plan.tenure_months) * 100,
                  )
                : 0;
            const account =
              accounts.find((a) => a.id === plan.account_id) ?? null;
            const busy = busyPlanId === plan.id;
            const confirmKind =
              confirm?.planId === plan.id ? confirm.kind : null;
            return (
              <section
                key={plan.id}
                className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(monthly)} a month for {plan.tenure_months}{" "}
                      months
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      Started {formatTxDate(plan.created_at)} ·{" "}
                      {(Number(plan.interest_rate) * 100).toFixed(1)}% per
                      year
                      {account ? ` · ${accountLabel(account)}` : ""}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[plan.status]}`}
                  >
                    {STATUS_LABELS[plan.status]}
                  </span>
                </div>

                <div className="mt-5">
                  <div
                    className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                    role="progressbar"
                    aria-valuenow={plan.installments_paid}
                    aria-valuemin={0}
                    aria-valuemax={plan.tenure_months}
                    aria-label="Installments paid"
                  >
                    <div
                      className="nova-gradient h-full rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {plan.installments_paid} of {plan.tenure_months}{" "}
                    installments paid
                  </p>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Saved so far
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(accumulated)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Monthly installment
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(monthly)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Projected maturity value
                    </p>
                    <p className="break-words text-base font-extrabold text-teal-700 dark:text-teal-300">
                      {formatUsd(maturity)}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-slate-500 dark:text-slate-400">
                      Next installment due
                    </p>
                    <p className="break-words text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {plan.status === "active" && plan.next_due_date
                        ? formatTxDate(plan.next_due_date)
                        : "None"}
                    </p>
                  </div>
                </div>

                {plan.status === "active" && confirmKind === null && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busy || setupNeeded}
                      onClick={() =>
                        setConfirm({ planId: plan.id, kind: "pay" })
                      }
                      className={primaryButtonClass}
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Pay next installment
                    </button>
                    <button
                      type="button"
                      disabled={busy || setupNeeded}
                      onClick={() =>
                        setConfirm({ planId: plan.id, kind: "cancel" })
                      }
                      className={secondaryButtonClass}
                    >
                      <CircleX className="h-4 w-4 shrink-0" />
                      Cancel plan
                    </button>
                  </div>
                )}

                {plan.status === "active" && confirmKind === "pay" && (
                  <div className="mt-5 rounded-2xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950 p-4">
                    <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                      <span>
                        {plan.installments_paid + 1 >= plan.tenure_months ? (
                          <>
                            Confirm: {formatUsd(monthly)} will be taken from
                            your {account?.account_type ?? "linked"} account as
                            your final installment. The plan will then complete
                            and a maturity payout of {formatUsd(maturity)},
                            including interest, will be credited back to the
                            same account.
                          </>
                        ) : (
                          <>
                            Confirm: {formatUsd(monthly)} will be taken from
                            your {account?.account_type ?? "linked"} account
                            now. This will be installment{" "}
                            {plan.installments_paid + 1} of {plan.tenure_months}
                            .
                          </>
                        )}
                      </span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void payInstallment(plan)}
                        className={primaryButtonClass}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        Confirm payment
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

                {plan.status === "active" && confirmKind === "cancel" && (
                  <div className="mt-5 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950 p-4">
                    <p className="flex items-start gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-300" />
                      <span>
                        Cancel this plan? The {formatUsd(accumulated)} you have
                        paid in will be refunded to your{" "}
                        {account?.account_type ?? "linked"} account. No interest
                        is paid on a cancelled plan, and this cannot be undone.
                      </span>
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void cancelPlan(plan)}
                        className={primaryButtonClass}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        Confirm cancellation
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirm(null)}
                        className={secondaryButtonClass}
                      >
                        Keep plan
                      </button>
                    </div>
                  </div>
                )}

                {plan.status === "pending_payment" && (
                  <p className="mt-5 rounded-2xl bg-amber-50 dark:bg-amber-950 px-4 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300">
                    Pending payment approval. This plan is not active yet and
                    does not count towards your savings until we approve your
                    payment.
                  </p>
                )}
                {plan.status === "completed" && (
                  <p className="mt-5 rounded-2xl bg-teal-50 dark:bg-teal-950 px-4 py-3 text-sm font-semibold text-teal-800 dark:text-teal-300">
                    This plan is complete. The maturity payout, including
                    interest, was credited to your linked account.
                  </p>
                )}
                {plan.status === "cancelled" && (
                  <p className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
                    This plan was cancelled and the installments paid in were
                    refunded to your linked account.
                  </p>
                )}
              </section>
            );
          })}
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="DPS plans"
          />
        </div>
      )}
    </div>
  );
}
