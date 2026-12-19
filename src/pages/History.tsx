import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, Search } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import {
  accountLabel,
  fetchAccounts,
  friendlyError,
} from "../lib/banking";
import type { Account, Transaction } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  TransactionRow,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "../components/banking";

const PAGE_SIZE = 50;

type TypeFilter =
  | "all"
  | "in"
  | "out"
  | "transfers"
  | "deposits"
  | "withdrawals";

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All activity" },
  { value: "in", label: "Money in" },
  { value: "out", label: "Money out" },
  { value: "transfers", label: "Transfers" },
  { value: "deposits", label: "Deposits" },
  { value: "withdrawals", label: "Withdrawals" },
];

export default function History() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const accountFilter = searchParams.get("account") ?? "all";

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(search.trim()),
      350,
    );
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!user) return;
    fetchAccounts()
      .then(setAccounts)
      .catch(() => undefined);
  }, [user]);

  const accountNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const account of accounts) map.set(account.id, accountLabel(account));
    return map;
  }, [accounts]);

  const loadPage = useCallback(
    async (offset: number) => {
      const myRequest = ++requestId.current;
      if (offset === 0) setLoading(true);
      else setLoadingMore(true);
      setError(null);
      try {
        let query = requireSupabase()
          .from("transactions")
          .select("*")
          .eq("user_id", user?.id ?? "")
          .order("created_at", { ascending: false })
          .range(offset, offset + PAGE_SIZE - 1);

        if (accountFilter !== "all") {
          query = query.eq("account_id", accountFilter);
        }
        if (typeFilter === "in") query = query.gt("amount", 0);
        if (typeFilter === "out") query = query.lt("amount", 0);
        if (typeFilter === "transfers") {
          query = query.in("type", ["transfer_in", "transfer_out"]);
        }
        if (typeFilter === "deposits") query = query.eq("type", "deposit");
        if (typeFilter === "withdrawals") {
          query = query.eq("type", "withdrawal");
        }
        if (debouncedSearch) {
          const term = debouncedSearch.replace(/[%_]/g, "");
          query = query.ilike("description", `%${term}%`);
        }

        const { data, error: queryError } = await query;
        if (queryError) throw queryError;
        if (requestId.current !== myRequest) return;
        const rows = (data as Transaction[] | null) ?? [];
        setHasMore(rows.length === PAGE_SIZE);
        setTransactions((current) =>
          offset === 0 ? rows : [...current, ...rows],
        );
      } catch (err) {
        if (requestId.current !== myRequest) return;
        setError(`Could not load your history. ${friendlyError(err)}`);
      } finally {
        if (requestId.current === myRequest) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [accountFilter, typeFilter, debouncedSearch, user],
  );

  useEffect(() => {
    if (user) void loadPage(0);
  }, [user, loadPage]);

  const hasFilters =
    accountFilter !== "all" || typeFilter !== "all" || debouncedSearch !== "";

  function clearFilters() {
    setSearch("");
    setTypeFilter("all");
    setSearchParams({});
  }

  return (
    <div>
      <PageHeader
        title="Transaction"
        subtitle="Every deposit, withdrawal and transfer across your accounts."
      />

      <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <label htmlFor="history-search" className={labelClass}>
              Search description
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                id="history-search"
                type="search"
                placeholder="Search transactions"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`${inputClass} pl-11`}
              />
            </div>
          </div>
          <div>
            <label htmlFor="history-account" className={labelClass}>
              Account
            </label>
            <select
              id="history-account"
              value={accountFilter}
              onChange={(e) => {
                const value = e.target.value;
                setSearchParams(value === "all" ? {} : { account: value });
              }}
              className={inputClass}
            >
              <option value="all">All accounts</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {accountLabel(account)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="history-type" className={labelClass}>
              Type
            </label>
            <select
              id="history-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              className={inputClass}
            >
              {TYPE_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Clear filters
          </button>
        )}
      </section>

      {error && (
        <ErrorBanner message={error} onRetry={() => void loadPage(0)} />
      )}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
          {transactions.length === 0 ? (
            <div className="py-8 text-center">
              <p className="font-bold text-slate-900 dark:text-slate-100">
                {hasFilters
                  ? "No transactions match your filters"
                  : "No transactions yet"}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                {hasFilters
                  ? "Try a different search, account or type."
                  : "Deposits, withdrawals and transfers will show up here."}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`${secondaryButtonClass} mt-5`}
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    accountName={
                      accountFilter === "all"
                        ? accountNames.get(tx.account_id)
                        : undefined
                    }
                  />
                ))}
              </ul>
              {hasMore && (
                <div className="mt-5 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadPage(transactions.length)}
                    className={secondaryButtonClass}
                  >
                    {loadingMore && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
