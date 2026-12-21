import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  History,
  Loader2,
  PiggyBank,
  Wallet,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import UserAvatar from "../components/UserAvatar";
import { supabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import type { Account, Transaction } from "../lib/types";

export default function Dashboard() {
  const { user, avatarUrl, avatarColour } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !user) return;
    let cancelled = false;
    (async () => {
      const [accountsRes, txRes, notifRes] = await Promise.all([
        supabase.from("accounts").select("*").eq("user_id", user.id).order("account_type"),
        supabase
          .from("transactions")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("is_read", false),
      ]);
      if (cancelled) return;
      if (accountsRes.error) setError(accountsRes.error.message);
      setAccounts((accountsRes.data as Account[] | null) ?? []);
      setTransactions((txRes.data as Transaction[] | null) ?? []);
      setUnread(notifRes.count ?? 0);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const total = accounts.reduce((sum, a) => sum + Number(a.balance), 0);
  const fullName = user?.user_metadata?.full_name as string | undefined;
  const firstName = fullName?.split(" ")[0] ?? "there";

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            to="/app/settings/profile"
            aria-label="Profile settings"
            className="shrink-0 rounded-full transition hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
          >
            <UserAvatar
              url={avatarUrl}
              name={fullName}
              email={user?.email}
              colourId={avatarColour}
              className="h-14 w-14 ring-2 ring-violet-100 dark:ring-slate-800 sm:h-16 sm:w-16"
              textClassName="text-lg sm:text-xl"
            />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              Hi, {firstName} 👋
            </h1>
            <p className="mt-1 text-slate-600 dark:text-slate-300">
              Your USD accounts at a glance.
            </p>
          </div>
        </div>
        <Link
          to="/app/notifications"
          aria-label={
            unread > 0
              ? `Notifications, ${unread} unread`
              : "Notifications"
          }
          className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
        >
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">
              {unread}
            </span>
          )}
        </Link>
      </div>

      <section className="nova-gradient relative mt-7 overflow-hidden rounded-[2rem] p-7 text-white shadow-xl shadow-violet-600/25 sm:p-9">
        <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <p className="relative text-sm font-semibold text-white/80">
          Total balance (USD)
        </p>
        <p className="relative mt-2 text-5xl font-extrabold tracking-tight">
          {loading ? "…" : formatUsd(total)}
        </p>
        <div className="relative mt-7 flex flex-wrap gap-3">
          <Link
            to="/app/transfer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-bold text-violet-700 dark:text-violet-300 shadow"
          >
            <ArrowLeftRight className="h-4 w-4" /> Transfer
          </Link>
          <Link
            to="/app/accounts"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10"
          >
            <ArrowDownToLine className="h-4 w-4" /> Add funds
          </Link>
          <Link
            to="/app/history"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/40 px-5 py-2.5 text-sm font-bold text-white hover:bg-white/10"
          >
            <History className="h-4 w-4" /> History
          </Link>
        </div>
      </section>

      {error && (
        <p role="alert" className="mt-5 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300">
          Could not load your accounts: {error}. Make sure db/schema.sql has
          been run in your Supabase project.
        </p>
      )}

      <section className="mt-7 grid gap-5 sm:grid-cols-2">
        {loading ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm sm:col-span-2">
            <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-300" />
            Loading your accounts…
          </div>
        ) : accounts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm sm:col-span-2">
            No accounts found yet. Accounts are created automatically at
            sign-up once the database schema is installed. See the README.
          </div>
        ) : (
          accounts.map((account) => {
            const isChecking = account.account_type === "checking";
            return (
              <article
                key={account.id}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-2xl text-white ${
                      isChecking ? "bg-violet-600" : "bg-teal-600"
                    }`}
                  >
                    {isChecking ? (
                      <Wallet className="h-5 w-5" />
                    ) : (
                      <PiggyBank className="h-5 w-5" />
                    )}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
                      account.status === "active"
                        ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                        : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {account.status}
                  </span>
                </div>
                <h2 className="mt-4 font-bold text-slate-900 dark:text-slate-100 capitalize">
                  {account.account_type} account
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Account •• {account.account_number.slice(-4)}
                  {!isChecking &&
                    ` · ${(Number(account.interest_rate) * 100).toFixed(2)}% APY`}
                </p>
                <p className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                  {formatUsd(Number(account.balance))}
                </p>
              </article>
            );
          })
        )}
      </section>

      <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Recent activity</h2>
          <Link to="/app/history" className="text-sm font-bold text-violet-700 dark:text-violet-300 hover:underline">
            View all
          </Link>
        </div>
        {transactions.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            No transactions yet. Your welcome bonus and transfers will show
            up here.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {transactions.map((tx) => {
              const incoming = Number(tx.amount) >= 0;
              return (
                <li key={tx.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                        incoming ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300" : "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300"
                      }`}
                    >
                      {incoming ? (
                        <ArrowDownLeft className="h-5 w-5" />
                      ) : (
                        <ArrowUpRight className="h-5 w-5" />
                      )}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tx.description ?? tx.type.replaceAll("_", " ")}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {new Date(tx.created_at).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`font-extrabold ${
                      incoming ? "text-teal-700 dark:text-teal-300" : "text-slate-900 dark:text-slate-100"
                    }`}
                  >
                    {incoming ? "+" : "−"}
                    {formatUsd(Math.abs(Number(tx.amount)))}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
