import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Landmark, PiggyBank, Wallet } from "lucide-react";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
} from "../components/banking";
import { useAuth } from "../lib/auth";
import { accountLabel, fetchAccounts, friendlyError } from "../lib/banking";
import { formatUsd } from "../lib/format";
import { requireSupabase } from "../lib/supabase";
import type { Account, Loan } from "../lib/types";

export default function Portfolio() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [accountRows, loansRes] = await Promise.all([
          fetchAccounts(),
          requireSupabase()
            .from("loans")
            .select("*")
            .eq("user_id", user?.id ?? "")
            .order("created_at", { ascending: false }),
        ]);
        if (cancelled) return;
        if (loansRes.error) throw loansRes.error;
        setAccounts(accountRows);
        setLoans((loansRes.data as Loan[] | null) ?? []);
      } catch (err) {
        if (!cancelled) setError(friendlyError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey, user]);

  const checking = accounts
    .filter((a) => a.account_type === "checking")
    .reduce((sum, a) => sum + Number(a.balance), 0);
  const savings = accounts
    .filter((a) => a.account_type === "savings")
    .reduce((sum, a) => sum + Number(a.balance), 0);
  const totalBalances = checking + savings;
  const activeLoans = loans.filter(
    (loan) => loan.status === "active" || loan.status === "approved",
  );
  const loansOutstanding = activeLoans.reduce(
    (sum, loan) => sum + Number(loan.outstanding_balance),
    0,
  );
  const netWorth = totalBalances - loansOutstanding;
  const savingsShare =
    totalBalances > 0 ? Math.round((savings / totalBalances) * 100) : 0;
  const checkingShare = totalBalances > 0 ? 100 - savingsShare : 0;

  const donutBackground =
    totalBalances > 0
      ? `conic-gradient(#7c3aed 0% ${checkingShare}%, #0d9488 ${checkingShare}% 100%)`
      : "conic-gradient(#e2e8f0 0% 100%)";

  return (
    <div>
      <PageHeader
        title="Portfolio"
        subtitle="Your net position across accounts and loans, at a glance."
      />

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <>
          <section className="nova-gradient mt-7 rounded-3xl p-6 text-white shadow-lg shadow-violet-600/25 sm:p-8">
            <p className="text-xs font-extrabold tracking-widest text-white/80 uppercase">
              Net worth (USD)
            </p>
            <p className="mt-2 text-4xl font-extrabold tracking-tight sm:text-5xl">
              {formatUsd(netWorth)}
            </p>
            <p className="mt-2 text-sm text-white/85">
              {formatUsd(totalBalances)} in accounts
              {loansOutstanding > 0
                ? `, minus ${formatUsd(loansOutstanding)} of loans outstanding`
                : ", with no loans outstanding"}
              .
            </p>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Where your money sits
              </h2>
              <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
                <div
                  className="relative h-40 w-40 shrink-0 rounded-full"
                  style={{ background: donutBackground }}
                  role="img"
                  aria-label={`Checking ${checkingShare} percent, savings ${savingsShare} percent`}
                >
                  <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-white dark:bg-slate-900 text-center">
                    <span className="text-[11px] font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                      Total
                    </span>
                    <span className="px-2 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(totalBalances)}
                    </span>
                  </div>
                </div>
                <ul className="w-full min-w-0 flex-1 space-y-4">
                  <li>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                        <span className="h-3 w-3 rounded-full bg-violet-600" />
                        Checking
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(checking)} · {checkingShare}%
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-violet-600"
                        style={{ width: `${checkingShare}%` }}
                      />
                    </div>
                  </li>
                  <li>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
                        <span className="h-3 w-3 rounded-full bg-teal-600" />
                        Savings
                      </span>
                      <span className="font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(savings)} · {savingsShare}%
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-teal-600"
                        style={{ width: `${savingsShare}%` }}
                      />
                    </div>
                  </li>
                </ul>
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Account breakdown
              </h2>
              {accounts.length === 0 ? (
                <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
                  No accounts found yet.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {accounts.map((account) => (
                    <li
                      key={account.id}
                      className="flex items-center justify-between gap-3 py-3.5"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                          {account.account_type === "savings" ? (
                            <PiggyBank className="h-5 w-5" />
                          ) : (
                            <Wallet className="h-5 w-5" />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {accountLabel(account)}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {account.status}
                            {account.account_type === "savings"
                              ? ` · ${(Number(account.interest_rate) * 100).toFixed(2)}% APY`
                              : ""}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(Number(account.balance))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                to="/app/wallet"
                className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet-700 dark:text-violet-300 hover:text-violet-800 dark:hover:text-violet-300"
              >
                Open All wallet <ArrowRight className="h-4 w-4" />
              </Link>
            </section>
          </div>

          <section className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                <Landmark className="h-5 w-5 text-violet-700 dark:text-violet-300" />
                Loans
              </h2>
              <Link
                to="/app/loans"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet-700 dark:text-violet-300 hover:text-violet-800 dark:hover:text-violet-300"
              >
                Manage loans <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {loans.length === 0 ? (
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                You have no loans. When you take one, its outstanding balance
                will count against your net worth here.
              </p>
            ) : (
              <>
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                  {activeLoans.length} active{" "}
                  {activeLoans.length === 1 ? "loan" : "loans"} with{" "}
                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                    {formatUsd(loansOutstanding)}
                  </span>{" "}
                  outstanding in total.
                </p>
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {loans.map((loan) => (
                    <li
                      key={loan.id}
                      className="flex items-center justify-between gap-3 py-3.5"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {loan.purpose?.trim() || "Nova Bank loan"} ·{" "}
                          {formatUsd(Number(loan.principal))}
                        </span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400 capitalize">
                          {loan.status.replace("_", " ")} · {loan.term_months}{" "}
                          months ·{" "}
                          {(Number(loan.interest_rate) * 100).toFixed(0)}% APR
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-extrabold text-slate-900 dark:text-slate-100">
                          {formatUsd(Number(loan.outstanding_balance))}
                        </span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          outstanding
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
