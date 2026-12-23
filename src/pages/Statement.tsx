import { Pagination, usePagination } from "../components/Pagination";
import { useEffect, useMemo, useState } from "react";
import { Printer } from "lucide-react";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../components/banking";
import { useAuth } from "../lib/auth";
import { accountLabel, fetchAccounts, friendlyError } from "../lib/banking";
import { formatUsd } from "../lib/format";
import { requireSupabase } from "../lib/supabase";
import type { Account, Transaction } from "../lib/types";

function monthOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 0; i < 12; i += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    const label = date.toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
    options.push({ value, label });
  }
  return options;
}

export default function Statement() {
  const { user } = useAuth();
  const months = useMemo(monthOptions, []);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState("");
  const [month, setMonth] = useState(months[0]?.value ?? "");
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingTx, setLoadingTx] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const rows = await fetchAccounts();
        if (cancelled) return;
        setAccounts(rows);
        setAccountId((current) => current || rows[0]?.id || "");
      } catch (err) {
        if (!cancelled) setError(friendlyError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!accountId || !month) return;
    let cancelled = false;
    (async () => {
      setLoadingTx(true);
      setError(null);
      const [year, monthNumber] = month.split("-").map(Number);
      const start = new Date(year, monthNumber - 1, 1);
      const end = new Date(year, monthNumber, 1);
      const { data, error: txError } = await requireSupabase()
        .from("transactions")
        .select("*")
        .eq("user_id", user?.id ?? "")
        .eq("account_id", accountId)
        .gte("created_at", start.toISOString())
        .lt("created_at", end.toISOString())
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (txError) {
        setError(friendlyError(txError));
        setTransactions([]);
      } else {
        setTransactions((data as Transaction[] | null) ?? []);
      }
      setLoadingTx(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId, month, reloadKey, user]);

  const account = accounts.find((a) => a.id === accountId);
  const moneyIn = transactions
    .filter((tx) => Number(tx.amount) > 0)
    .reduce((sum, tx) => sum + Number(tx.amount), 0);
  const moneyOut = transactions
    .filter((tx) => Number(tx.amount) < 0)
    .reduce((sum, tx) => sum + Math.abs(Number(tx.amount)), 0);
  const closingBalance =
    transactions.length > 0
      ? Number(transactions[transactions.length - 1].balance_after)
      : null;
  const openingBalance =
    transactions.length > 0
      ? Number(transactions[0].balance_after) - Number(transactions[0].amount)
      : null;
  const monthLabel =
    months.find((m) => m.value === month)?.label ?? month;

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(transactions, 10, `${accountId}|${month}`);

  // Statements always print in light mode, whatever the screen theme.
  function handlePrint() {
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    if (wasDark) root.classList.remove("dark");
    const restore = () => {
      if (wasDark) root.classList.add("dark");
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
    window.setTimeout(restore, 1000);
  }

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          title="Statement"
          subtitle="Monthly statement for one account, ready to print or save as PDF."
        />
      </div>

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : accounts.length === 0 ? (
        <p className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
          No accounts found yet, so there is no statement to show.
        </p>
      ) : (
        <>
          <div className="mt-7 grid gap-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:grid-cols-3 sm:p-6 print:hidden">
            <div>
              <label htmlFor="statement-account" className={labelClass}>
                Account
              </label>
              <select
                id="statement-account"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                className={inputClass}
              >
                {accounts.map((row) => (
                  <option key={row.id} value={row.id}>
                    {accountLabel(row)} · {formatUsd(Number(row.balance))}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="statement-month" className={labelClass}>
                Month
              </label>
              <select
                id="statement-month"
                value={month}
                onChange={(event) => setMonth(event.target.value)}
                className={inputClass}
              >
                {months.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={handlePrint}
                className={`${primaryButtonClass} w-full sm:w-auto`}
              >
                <Printer className="h-5 w-5" />
                Print / Save as PDF
              </button>
            </div>
          </div>

          <section className="mt-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-7 print:border-none print:shadow-none">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {account ? accountLabel(account) : "Account"} statement
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {monthLabel}
                  {account
                    ? ` · Account number ${account.account_number}`
                    : ""}
                </p>
              </div>
              <p className="text-sm font-bold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                Nova Bank
              </p>
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
                <dt className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Opening balance
                </dt>
                <dd className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {openingBalance === null
                    ? "No activity"
                    : formatUsd(openingBalance)}
                </dd>
              </div>
              <div className="rounded-2xl bg-teal-50 dark:bg-teal-950 p-4">
                <dt className="text-xs font-bold tracking-wide text-teal-700 dark:text-teal-300 uppercase">
                  Money in
                </dt>
                <dd className="mt-1 text-lg font-extrabold text-teal-800 dark:text-teal-300">
                  {formatUsd(moneyIn)}
                </dd>
              </div>
              <div className="rounded-2xl bg-violet-50 dark:bg-violet-950 p-4">
                <dt className="text-xs font-bold tracking-wide text-violet-700 dark:text-violet-300 uppercase">
                  Money out
                </dt>
                <dd className="mt-1 text-lg font-extrabold text-violet-800 dark:text-violet-300">
                  {formatUsd(moneyOut)}
                </dd>
              </div>
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
                <dt className="text-xs font-bold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
                  Closing balance
                </dt>
                <dd className="mt-1 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  {closingBalance === null
                    ? "No activity"
                    : formatUsd(closingBalance)}
                </dd>
              </div>
            </dl>

            {loadingTx ? (
              <SkeletonRows rows={2} />
            ) : transactions.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-6 text-center text-sm text-slate-600 dark:text-slate-300">
                No transactions on this account in {monthLabel}.
              </p>
            ) : (
              <>
                <div ref={listRef} className="scroll-mt-24 print:hidden">
                  <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                    {pageItems.map((tx) => (
                      <TransactionRow key={tx.id} tx={tx} />
                    ))}
                  </ul>
                  <Pagination
                    page={page}
                    totalPages={totalPages}
                    onPageChange={setPage}
                    label="Statement transactions"
                  />
                </div>
                {/* Printing always shows the full month, not one page. */}
                <ul className="mt-4 hidden divide-y divide-slate-100 print:block">
                  {transactions.map((tx) => (
                    <TransactionRow key={tx.id} tx={tx} />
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
