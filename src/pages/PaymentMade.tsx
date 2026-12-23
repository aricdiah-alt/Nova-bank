import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Landmark,
  Receipt,
  Search,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  TRANSACTION_LABELS,
  formatTxDateTime,
  friendlyError,
} from "../lib/banking";
import type { Transaction } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "../components/banking";

type PaymentFilter = "all" | "transfers" | "bills" | "other";

const FILTERS: { value: PaymentFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "transfers", label: "Transfers" },
  { value: "bills", label: "Bill payments" },
  { value: "other", label: "Bulk/other withdrawals" },
];

function isBillPayment(tx: Transaction): boolean {
  return (tx.description ?? "").startsWith("Bill payment:");
}

function matchesFilter(tx: Transaction, filter: PaymentFilter): boolean {
  if (filter === "all") return true;
  if (filter === "transfers") return tx.type === "transfer_out";
  if (filter === "bills") return isBillPayment(tx);
  // Everything else that left the account: bulk payments, other
  // withdrawals and loan repayments.
  return tx.type !== "transfer_out" && !isBillPayment(tx);
}

function paymentIcon(tx: Transaction): LucideIcon {
  if (isBillPayment(tx)) return Receipt;
  if (tx.type === "loan_repayment") return Landmark;
  if (tx.type === "withdrawal") return Wallet;
  return ArrowUpRight;
}

export default function PaymentMade() {
  const { user } = useAuth();
  const [payments, setPayments] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<PaymentFilter>("all");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await requireSupabase()
        .from("transactions")
        .select("*")
        .eq("user_id", user.id)
        .in("type", ["transfer_out", "withdrawal", "loan_repayment"])
        .lt("amount", 0)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (queryError) throw queryError;
      setPayments((data as Transaction[] | null) ?? []);
    } catch (err) {
      setError(`Could not load your payments. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const monthTotals = useMemo(() => {
    const now = new Date();
    const thisMonth = payments.filter((tx) => {
      const date = new Date(tx.created_at);
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth()
      );
    });
    return {
      total: thisMonth.reduce(
        (sum, tx) => sum + Math.abs(Number(tx.amount)),
        0,
      ),
      count: thisMonth.length,
      label: now.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      }),
    };
  }, [payments]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return payments.filter((tx) => {
      if (!matchesFilter(tx, filter)) return false;
      if (!query) return true;
      const haystack = [
        tx.description ?? "",
        tx.counterparty_account_number ?? "",
        tx.reference ?? "",
        TRANSACTION_LABELS[tx.type],
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [payments, filter, search]);

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(visible, 10, `${filter}|${search}`);

  return (
    <div>
      <PageHeader
        title="Payments made"
        subtitle="Money you have sent out: transfers, bill payments, bulk payments and other withdrawals."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <>
          <section className="nova-gradient mt-7 rounded-3xl p-6 text-white shadow-lg shadow-violet-600/25 sm:p-8">
            <p className="text-sm font-bold tracking-wide text-white/85 uppercase">
              Total paid in {monthTotals.label}
            </p>
            <p className="mt-2 text-4xl font-extrabold break-words">
              {formatUsd(monthTotals.total)}
            </p>
            <p className="mt-2 text-sm text-white/90">
              {monthTotals.count === 0
                ? "No payments made yet this month."
                : monthTotals.count === 1
                  ? "1 payment made this month."
                  : `${monthTotals.count} payments made this month.`}
            </p>
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <div>
              <label htmlFor="payment-search" className={labelClass}>
                Search payments
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  id="payment-search"
                  type="search"
                  autoComplete="off"
                  placeholder="Search by description, account number or reference"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={`${inputClass} pl-12`}
                />
              </div>
            </div>

            <div
              className="mt-5 flex flex-wrap gap-2"
              role="group"
              aria-label="Filter payments"
            >
              {FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setFilter(item.value)}
                  aria-pressed={filter === item.value}
                  className={`min-h-11 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                    filter === item.value
                      ? "nova-gradient text-white shadow-violet-600/25"
                      : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {payments.length === 0 && !error ? (
              <div className="mt-6 rounded-2xl border border-dashed border-violet-300 dark:border-violet-700 p-6 text-center">
                <Receipt className="mx-auto h-8 w-8 text-violet-600 dark:text-violet-300" />
                <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">
                  No payments made yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                  Transfers, bill payments and withdrawals you make will
                  show up here.
                </p>
                <Link
                  to="/app/transfer"
                  className={`${secondaryButtonClass} mt-5`}
                >
                  Make a transfer
                </Link>
              </div>
            ) : visible.length === 0 ? (
              <p className="mt-6 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-5 text-center text-sm text-slate-600 dark:text-slate-300">
                No payments match this filter
                {search.trim() ? ` and search "${search.trim()}"` : ""}. Try
                a different filter or search.
              </p>
            ) : (
              <div ref={listRef} className="scroll-mt-24">
                <p className="mt-5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Showing {visible.length}{" "}
                  {visible.length === 1 ? "payment" : "payments"}, newest
                  first.
                </p>
                <ul className="mt-1 divide-y divide-slate-100 dark:divide-slate-800">
                  {pageItems.map((tx) => {
                    const Icon = paymentIcon(tx);
                    return (
                      <li
                        key={tx.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                            <Icon className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {tx.description ??
                                TRANSACTION_LABELS[tx.type]}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {TRANSACTION_LABELS[tx.type]} ·{" "}
                              {formatTxDateTime(tx.created_at)}
                            </p>
                            {tx.counterparty_account_number && (
                              <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                                To account {tx.counterparty_account_number}
                              </p>
                            )}
                            {tx.reference && (
                              <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                                Reference {tx.reference}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-extrabold text-slate-900 dark:text-slate-100">
                            {formatUsd(Number(tx.amount))}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            Balance {formatUsd(Number(tx.balance_after))}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                label="Payments"
              />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
