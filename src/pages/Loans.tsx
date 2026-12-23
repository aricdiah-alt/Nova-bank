import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarClock, CheckCircle2, Landmark, Loader2 } from "lucide-react";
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
import type { Account, Loan, LoanStatus } from "../lib/types";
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

const APR = 0.12;
const TERM_OPTIONS = [3, 6, 12, 18, 24, 36];

function monthlyFor(principal: number, termMonths: number, apr = APR): number {
  const r = apr / 12;
  if (r === 0) return principal / termMonths;
  return (principal * r) / (1 - Math.pow(1 + r, -termMonths));
}

const STATUS_STYLES: Record<LoanStatus, string> = {
  pending: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300",
  approved: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  active: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300",
  paid_off: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  rejected: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300",
  defaulted: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300",
};

const STATUS_LABELS: Record<LoanStatus, string> = {
  pending: "Pending approval",
  approved: "Approved",
  active: "Active",
  paid_off: "Paid off",
  rejected: "Rejected",
  defaulted: "Defaulted",
};

function scheduleFor(loan: Loan) {
  const start = loan.approved_at ? new Date(loan.approved_at) : new Date(loan.created_at);
  const total = Number(loan.monthly_payment) * loan.term_months;
  return Array.from({ length: loan.term_months }, (_, i) => {
    const due = new Date(start);
    due.setMonth(due.getMonth() + i + 1);
    const amount =
      i === loan.term_months - 1
        ? Math.round((total - Number(loan.monthly_payment) * (loan.term_months - 1)) * 100) / 100
        : Number(loan.monthly_payment);
    return { n: i + 1, due, amount };
  });
}

export default function Loans() {
  const { user } = useAuth();
  const kyc = useKycStatus();
  const [kycAttempted, setKycAttempted] = useState(false);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Prefill from an Our Plans Subscribe link, e.g. /app/loans?amount=100&term=12.
  const [searchParams] = useSearchParams();
  const prefillAmount = parseAmount(searchParams.get("amount") ?? "");
  const prefillTerm = Number(searchParams.get("term"));
  const [showForm, setShowForm] = useState(prefillAmount !== null);
  const [openSchedule, setOpenSchedule] = useState<string | null>(null);

  const [amount, setAmount] = useState(
    prefillAmount !== null ? String(prefillAmount) : "",
  );
  const [term, setTerm] = useState(
    TERM_OPTIONS.includes(prefillTerm) ? prefillTerm : 12,
  );
  const [purpose, setPurpose] = useState("");
  const [accountId, setAccountId] = useState("");

  const [repayLoanId, setRepayLoanId] = useState<string | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayAccountId, setRepayAccountId] = useState("");
  const [repaying, setRepaying] = useState(false);

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(loans);


  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accts, loansRes] = await Promise.all([
        fetchAccounts(),
        requireSupabase()
          .from("loans")
          .select("*")
          .eq("user_id", user?.id ?? "")
          .order("created_at", { ascending: false }),
      ]);
      if (loansRes.error) throw loansRes.error;
      setAccounts(accts);
      setLoans((loansRes.data as Loan[] | null) ?? []);
      const checking = accts.find((a) => a.account_type === "checking") ?? accts[0];
      if (checking) {
        setAccountId((prev) => prev || checking.id);
        setRepayAccountId((prev) => prev || checking.id);
      }
    } catch (err) {
      setError(`Could not load your loans. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const estimate = useMemo(() => {
    const principal = parseAmount(amount);
    if (!principal) return null;
    const monthly = monthlyFor(principal, term);
    return { principal, monthly, total: monthly * term };
  }, [amount, term]);

  async function apply(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    const kycStatus = await kyc.refresh();
    if (kycStatus !== "approved") {
      setKycAttempted(true);
      setShowForm(false);
      return;
    }
    if (!estimate) {
      setFormError("Enter a valid loan amount, for example 5000.");
      return;
    }
    if (estimate.principal > 50000) {
      setFormError("Loan applications are capped at $50,000.");
      return;
    }
    if (!accountId) {
      setFormError("Choose the account the loan should be paid into.");
      return;
    }
    setSubmitting(true);
    try {
      const monthly = Math.round(estimate.monthly * 100) / 100;
      const { error: insertError } = await requireSupabase()
        .from("loans")
        .insert({
          user_id: user?.id,
          account_id: accountId,
          principal: estimate.principal,
          interest_rate: APR,
          term_months: term,
          monthly_payment: monthly,
          outstanding_balance: Math.round(monthly * term * 100) / 100,
          purpose: purpose.trim() || null,
          status: "pending",
        });
      if (insertError) throw insertError;
      setAmount("");
      setPurpose("");
      setShowForm(false);
      setNotice(
        "Application received. Your loan is pending approval, and you will be notified here once a decision is made. No money has moved yet.",
      );
      await load();
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function repay(loan: Loan) {
    setFormError(null);
    setNotice(null);
    const value = parseAmount(repayAmount);
    if (!value) {
      setFormError("Enter a valid repayment amount.");
      return;
    }
    if (value > Number(loan.outstanding_balance)) {
      setFormError(
        `That is more than the outstanding balance of ${formatUsd(Number(loan.outstanding_balance))}.`,
      );
      return;
    }
    const source = accounts.find((a) => a.id === repayAccountId);
    if (!source) {
      setFormError("Choose an account to repay from.");
      return;
    }
    if (value > Number(source.balance)) {
      setFormError("Insufficient funds in the selected account.");
      return;
    }
    setRepaying(true);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "repay_loan",
        {
          p_loan_id: loan.id,
          p_from_account_id: repayAccountId,
          p_amount: value,
        },
      );
      if (rpcError) throw rpcError;
      const result = data as { outstanding_balance?: number; status?: string } | null;
      setRepayLoanId(null);
      setRepayAmount("");
      setNotice(
        result?.status === "paid_off"
          ? "Repayment complete. This loan is now fully paid off. Well done."
          : `Repayment of ${formatUsd(value)} received. Outstanding balance is now ${formatUsd(Number(result?.outstanding_balance ?? 0))}.`,
      );
      await load();
    } catch (err) {
      const message = friendlyError(err);
      setFormError(
        /repay_loan|function|schema cache/i.test(message)
          ? "Repayments are not switched on yet. The Phase 3 database update (db/phase3-loans.sql) still needs to be run in Supabase."
          : message,
      );
    } finally {
      setRepaying(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Loans"
        subtitle={`Borrow in dollars at ${(APR * 100).toFixed(0)}% APR, with clear monthly repayments.`}
      />
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {formError && <ErrorBanner message={formError} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      <div className="mt-6">
        <button
          type="button"
          onClick={() => {
            void (async () => {
              if (showForm) {
                setShowForm(false);
                return;
              }
              const kycStatus = await kyc.refresh();
              if (kycStatus !== "approved") {
                setKycAttempted(true);
                setShowForm(false);
                return;
              }
              setKycAttempted(false);
              setShowForm(true);
            })();
          }}
          className={primaryButtonClass}
        >
          <Landmark className="h-4 w-4" />
          {showForm ? "Close application" : "Apply for a loan"}
        </button>
      </div>

      {(kycAttempted || (showForm && !kyc.loading)) && !kyc.approved && (
        <KycPrompt status={kyc.status} feature="Applying for a loan is restricted." />
      )}
      {showForm && kyc.loading && <KycChecking />}
      {showForm && kyc.approved && (
        <form
          onSubmit={apply}
          className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="loan-amount" className={labelClass}>
                Amount (USD)
              </label>
              <input
                id="loan-amount"
                inputMode="decimal"
                placeholder="5000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="loan-term" className={labelClass}>
                Term
              </label>
              <select
                id="loan-term"
                value={term}
                onChange={(e) => setTerm(Number(e.target.value))}
                className={inputClass}
              >
                {TERM_OPTIONS.map((months) => (
                  <option key={months} value={months}>
                    {months} months
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="loan-account" className={labelClass}>
                Pay into account
              </label>
              <select
                id="loan-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={inputClass}
              >
                {accounts.map((acct) => (
                  <option key={acct.id} value={acct.id}>
                    {accountLabel(acct)} ({formatUsd(Number(acct.balance))})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="loan-purpose" className={labelClass}>
                Purpose (optional)
              </label>
              <input
                id="loan-purpose"
                placeholder="Home, business, education..."
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {estimate && (
            <div className="mt-5 grid gap-3 rounded-2xl bg-violet-50 dark:bg-violet-950 p-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Monthly repayment</p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.monthly)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Total repayable</p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {formatUsd(estimate.total)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Rate</p>
                <p className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {(APR * 100).toFixed(0)}% APR fixed
                </p>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Submit application
          </button>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Applications are reviewed before any money is paid out. You will
            see the decision on this page.
          </p>
        </form>
      )}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : loans.length === 0 && !error ? (
        <div className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm">
          <Landmark className="mx-auto h-10 w-10 text-violet-600 dark:text-violet-300" />
          <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">No loans yet</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            When you apply, your loan, its status and repayment schedule will
            appear here.
          </p>
        </div>
      ) : (
        <div ref={listRef} className="mt-7 scroll-mt-24 space-y-5">
          {pageItems.map((loan) => {
            const scheduleOpen = openSchedule === loan.id;
            const repayOpen = repayLoanId === loan.id;
            const progress =
              Number(loan.monthly_payment) * loan.term_months > 0
                ? Math.min(
                    100,
                    Math.max(
                      0,
                      (1 -
                        Number(loan.outstanding_balance) /
                          (Number(loan.monthly_payment) * loan.term_months)) *
                        100,
                    ),
                  )
                : 0;
            return (
              <section
                key={loan.id}
                className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(loan.principal))} loan
                      {loan.purpose ? ` for ${loan.purpose}` : ""}
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                      Applied {formatTxDate(loan.created_at)} · {loan.term_months}{" "}
                      months · {(Number(loan.interest_rate) * 100).toFixed(1)}%
                      APR
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[loan.status]}`}
                  >
                    {STATUS_LABELS[loan.status]}
                  </span>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Outstanding</p>
                    <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(loan.outstanding_balance))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Monthly repayment</p>
                    <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(loan.monthly_payment))}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Total repayable</p>
                    <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(loan.monthly_payment) * loan.term_months)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Next repayment</p>
                    <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {loan.status === "active" && loan.next_due_date
                        ? formatTxDate(loan.next_due_date)
                        : loan.status === "pending"
                          ? "After approval"
                          : "None"}
                    </p>
                  </div>
                </div>

                {(loan.status === "active" || loan.status === "paid_off") && (
                  <div className="mt-5">
                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="nova-gradient h-full rounded-full"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {progress.toFixed(0)}% repaid
                    </p>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap gap-3">
                  {(loan.status === "active" ||
                    loan.status === "approved" ||
                    loan.status === "paid_off") && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenSchedule(scheduleOpen ? null : loan.id)
                      }
                      className={secondaryButtonClass}
                    >
                      <CalendarClock className="h-4 w-4" />
                      {scheduleOpen ? "Hide schedule" : "Repayment schedule"}
                    </button>
                  )}
                  {loan.status === "active" && (
                    <button
                      type="button"
                      onClick={() => {
                        setRepayLoanId(repayOpen ? null : loan.id);
                        setRepayAmount(String(Number(loan.monthly_payment)));
                      }}
                      className={primaryButtonClass}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Make a repayment
                    </button>
                  )}
                </div>

                {scheduleOpen && (
                  <div className="mt-5 overflow-hidden rounded-2xl border border-slate-100 dark:border-slate-800">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5 font-bold">#</th>
                          <th className="px-4 py-2.5 font-bold">Due date</th>
                          <th className="px-4 py-2.5 text-right font-bold">
                            Amount
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {scheduleFor(loan).map((row) => (
                          <tr key={row.n} className="border-t border-slate-100 dark:border-slate-800">
                            <td className="px-4 py-2.5">{row.n}</td>
                            <td className="px-4 py-2.5">
                              {row.due.toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              })}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold">
                              {formatUsd(row.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {repayOpen && loan.status === "active" && (
                  <div className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`repay-amount-${loan.id}`} className={labelClass}>
                          Repayment amount (USD)
                        </label>
                        <input
                          id={`repay-amount-${loan.id}`}
                          inputMode="decimal"
                          value={repayAmount}
                          onChange={(e) => setRepayAmount(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor={`repay-account-${loan.id}`} className={labelClass}>
                          Repay from
                        </label>
                        <select
                          id={`repay-account-${loan.id}`}
                          value={repayAccountId}
                          onChange={(e) => setRepayAccountId(e.target.value)}
                          className={inputClass}
                        >
                          {accounts.map((acct) => (
                            <option key={acct.id} value={acct.id}>
                              {accountLabel(acct)} (
                              {formatUsd(Number(acct.balance))})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={repaying}
                      onClick={() => void repay(loan)}
                      className={`${primaryButtonClass} mt-4 w-full sm:w-auto`}
                    >
                      {repaying && <Loader2 className="h-4 w-4 animate-spin" />}
                      Confirm repayment
                    </button>
                  </div>
                )}
              </section>
            );
          })}
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Loans"
          />
        </div>
      )}
    </div>
  );
}
