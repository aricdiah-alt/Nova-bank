import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  Loader2,
  PiggyBank,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import { fetchAccounts, friendlyError, parseAmount } from "../lib/banking";
import type { Account, Transaction } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

type MoneyAction = "deposit" | "withdrawal";

export default function Accounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recent, setRecent] = useState<Record<string, Transaction[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [openAction, setOpenAction] = useState<{
    accountId: string;
    action: MoneyAction;
  } | null>(null);
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const accts = await fetchAccounts();
      setAccounts(accts);
      const entries = await Promise.all(
        accts.map(async (acct) => {
          const { data } = await requireSupabase()
            .from("transactions")
            .select("*")
            .eq("user_id", user?.id ?? "")
            .eq("account_id", acct.id)
            .order("created_at", { ascending: false })
            .limit(4);
          return [acct.id, (data as Transaction[] | null) ?? []] as const;
        }),
      );
      setRecent(Object.fromEntries(entries));
    } catch (err) {
      setError(`Could not load your accounts. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function copyNumber(account: Account) {
    try {
      await navigator.clipboard.writeText(account.account_number);
      setCopiedId(account.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setNotice(`Your account number is ${account.account_number}.`);
    }
  }

  function toggleAction(accountId: string, action: MoneyAction) {
    setNotice(null);
    setFormError(null);
    setAmount("");
    setOpenAction((current) =>
      current?.accountId === accountId && current.action === action
        ? null
        : { accountId, action },
    );
  }

  async function submitMoney(account: Account, action: MoneyAction) {
    const value = parseAmount(amount);
    if (value === null) {
      setFormError("Enter a valid amount, for example 250 or 250.50.");
      return;
    }
    if (action === "deposit" && value > 100000) {
      setFormError("You can add up to $100,000 at a time.");
      return;
    }
    if (action === "withdrawal" && value > Number(account.balance)) {
      setFormError(
        `Insufficient funds. Your balance is ${formatUsd(Number(account.balance))}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const rpc =
        action === "deposit" ? "simulate_deposit" : "simulate_withdrawal";
      const { data, error: rpcError } = await requireSupabase().rpc(rpc, {
        p_account_id: account.id,
        p_amount: value,
        p_description: action === "deposit" ? "Deposit" : "Withdrawal",
      });
      if (rpcError) throw rpcError;
      const newBalance = (data as { new_balance?: number } | null)
        ?.new_balance;
      setOpenAction(null);
      setAmount("");
      setNotice(
        action === "deposit"
          ? `${formatUsd(value)} added to your ${account.account_type} account.${
              newBalance !== undefined
                ? ` New balance ${formatUsd(Number(newBalance))}.`
                : ""
            }`
          : `${formatUsd(value)} withdrawn from your ${account.account_type} account.${
              newBalance !== undefined
                ? ` New balance ${formatUsd(Number(newBalance))}.`
                : ""
            }`,
      );
      await load();
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="All wallet"
        subtitle="All your wallets in one place: checking and savings balances, account numbers and quick actions."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : accounts.length === 0 && !error ? (
        <div className="mt-7 rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
          No accounts found yet. Accounts are created automatically at
          sign-up once the database schema is installed. See the README.
        </div>
      ) : (
        <div className="mt-7 grid gap-5 lg:grid-cols-2">
          {accounts.map((account) => {
            const isChecking = account.account_type === "checking";
            const isOpen = openAction?.accountId === account.id;
            const action = isOpen ? openAction.action : null;
            const txs = recent[account.id] ?? [];
            return (
              <article
                key={account.id}
                className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white ${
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
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
                      account.status === "active"
                        ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                        : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {account.status}
                  </span>
                </div>

                <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100 capitalize">
                  {account.account_type} account
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {account.currency}
                  {!isChecking &&
                    ` · ${(Number(account.interest_rate) * 100).toFixed(2)}% APY`}
                </p>
                <p className="mt-3 text-4xl font-extrabold tracking-tight break-words text-slate-900 dark:text-slate-100">
                  {formatUsd(Number(account.balance))}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="min-w-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm font-semibold break-all text-slate-700 dark:text-slate-300">
                    {account.account_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyNumber(account)}
                    aria-label={`Copy ${account.account_type} account number`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {copiedId === account.id ? (
                      <Check className="h-4 w-4 text-teal-600 dark:text-teal-300" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedId === account.id ? "Copied" : "Copy"}
                  </button>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => toggleAction(account.id, "deposit")}
                    aria-expanded={action === "deposit"}
                    className={primaryButtonClass}
                  >
                    <ArrowDownToLine className="h-4 w-4 shrink-0" />
                    Add funds
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAction(account.id, "withdrawal")}
                    aria-expanded={action === "withdrawal"}
                    className={secondaryButtonClass}
                  >
                    <ArrowUpFromLine className="h-4 w-4 shrink-0" />
                    Withdraw
                  </button>
                </div>

                {isOpen && action && (
                  <form
                    className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void submitMoney(account, action);
                    }}
                  >
                    <label
                      htmlFor={`amount-${account.id}`}
                      className={labelClass}
                    >
                      {action === "deposit"
                        ? "Amount to add (USD)"
                        : "Amount to withdraw (USD)"}
                    </label>
                    <input
                      id={`amount-${account.id}`}
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className={inputClass}
                      aria-describedby={
                        formError ? `amount-error-${account.id}` : undefined
                      }
                    />
                    {action === "withdrawal" && (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                        Available balance {formatUsd(Number(account.balance))}
                      </p>
                    )}
                    {formError && (
                      <p
                        id={`amount-error-${account.id}`}
                        role="alert"
                        className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-300"
                      >
                        {formError}
                      </p>
                    )}
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className={primaryButtonClass}
                      >
                        {submitting && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        {action === "deposit"
                          ? "Confirm deposit"
                          : "Confirm withdrawal"}
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setOpenAction(null)}
                        className={secondaryButtonClass}
                      >
                        <X className="h-4 w-4" /> Cancel
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Recent activity
                    </h3>
                    <Link
                      to={`/app/history?account=${account.id}`}
                      className="inline-flex min-h-11 items-center text-sm font-bold text-violet-700 dark:text-violet-300 hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  {txs.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                      No transactions on this account yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                      {txs.map((tx) => (
                        <TransactionRow key={tx.id} tx={tx} />
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
