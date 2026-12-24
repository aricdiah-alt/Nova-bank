import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpFromLine,
  Banknote,
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { sendTransactionalEmail } from "../lib/email";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

const METHODS: { id: string; label: string; hint: string; icon: LucideIcon }[] =
  [
    {
      id: "bank-transfer",
      label: "Bank transfer out",
      hint: "To an account at another bank",
      icon: Building2,
    },
    {
      id: "atm",
      label: "ATM cash",
      hint: "Cash from a cash machine",
      icon: Banknote,
    },
    {
      id: "card-payout",
      label: "Card payout",
      hint: "Back to your debit card",
      icon: CreditCard,
    },
  ];

const QUICK_AMOUNTS = [10, 25, 50, 100, 250, 500];

export default function Withdraw() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState(METHODS[0].id);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    amount: number;
    account: Account;
    methodLabel: string;
    newBalance: number | null;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const accts = await fetchAccounts();
      setAccounts(accts);
      setAccountId((current) =>
        accts.some((a) => a.id === current) ? current : (accts[0]?.id ?? ""),
      );
    } catch (err) {
      setError(`Could not load your accounts. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const parsed = parseAmount(amount);
  const balance = account ? Number(account.balance) : 0;

  async function submit() {
    if (!account) {
      setFormError("Choose an account to withdraw from.");
      return;
    }
    if (parsed === null) {
      setFormError("Enter a valid amount, for example 250 or 250.50.");
      return;
    }
    if (account.status !== "active") {
      setFormError(
        `This account is ${account.status}, so money cannot be withdrawn right now.`,
      );
      return;
    }
    if (parsed > balance) {
      setFormError(
        `Insufficient funds. Your balance is ${formatUsd(balance)}.`,
      );
      return;
    }
    const methodLabel =
      METHODS.find((m) => m.id === method)?.label ?? "Bank transfer out";
    setSubmitting(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "simulate_withdrawal",
        {
          p_account_id: account.id,
          p_amount: parsed,
          p_description: `Withdrawal via ${methodLabel.toLowerCase()}`,
        },
      );
      if (rpcError) throw rpcError;
      const newBalance = (data as { new_balance?: number } | null)
        ?.new_balance;
      void sendTransactionalEmail("withdrawal", {
        amount: formatUsd(parsed),
        detail: methodLabel,
      });
      setSuccess({
        amount: parsed,
        account,
        methodLabel,
        newBalance: newBalance !== undefined ? Number(newBalance) : null,
      });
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
        title="Withdraw"
        subtitle="Take money out of your checking or savings account."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : success ? (
        <section className="mt-7 rounded-3xl border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950 p-6 text-center shadow-sm sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600 dark:text-teal-300" />
          <h2 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {formatUsd(success.amount)} withdrawn
          </h2>
          <p className="mt-2 text-slate-600 dark:text-slate-300">
            Taken from your {success.account.account_type} account by{" "}
            {success.methodLabel.toLowerCase()}.
            {success.newBalance !== null &&
              ` New balance ${formatUsd(success.newBalance)}.`}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSuccess(null);
                setAmount("");
              }}
              className={primaryButtonClass}
            >
              <ArrowUpFromLine className="h-4 w-4 shrink-0" /> Withdraw again
            </button>
            <Link to="/app/transactions" className={secondaryButtonClass}>
              View transactions
            </Link>
          </div>
        </section>
      ) : accounts.length === 0 && !error ? (
        <div className="mt-7 rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
          No accounts found yet. Accounts are created automatically at
          sign-up.
        </div>
      ) : (
        <form
          className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <label htmlFor="withdraw-account" className={labelClass}>
            Withdraw from account
          </label>
          <select
            id="withdraw-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className={inputClass}
          >
            {accounts.map((acct) => (
              <option key={acct.id} value={acct.id}>
                {accountLabel(acct)} · {formatUsd(Number(acct.balance))}
                {acct.status !== "active" ? ` (${acct.status})` : ""}
              </option>
            ))}
          </select>
          {account && (
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Available balance {formatUsd(balance)}
            </p>
          )}

          <div className="mt-5">
            <label htmlFor="withdraw-amount" className={labelClass}>
              Amount (USD)
            </label>
            <input
              id="withdraw-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
              aria-describedby={formError ? "withdraw-error" : undefined}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  aria-pressed={parsed === value}
                  className={`min-h-11 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                    parsed === value
                      ? "nova-gradient text-white"
                      : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950"
                  }`}
                >
                  {formatUsd(value)}
                </button>
              ))}
              {account && balance > 0 && (
                <button
                  type="button"
                  onClick={() => setAmount(balance.toFixed(2))}
                  className="min-h-11 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:bg-violet-50 dark:hover:bg-violet-950 focus:outline-none focus:ring-2 focus:ring-violet-300"
                >
                  Max
                </button>
              )}
            </div>
          </div>

          <fieldset className="mt-6">
            <legend className={labelClass}>Withdrawal method</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {METHODS.map(({ id, label, hint, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMethod(id)}
                  aria-pressed={method === id}
                  className={`min-h-12 rounded-2xl border p-4 text-left shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                    method === id
                      ? "border-violet-500 bg-violet-50 dark:bg-violet-950 ring-2 ring-violet-200 dark:ring-violet-900"
                      : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                  }`}
                >
                  <Icon className="h-5 w-5 text-violet-700 dark:text-violet-300" />
                  <span className="mt-2 block text-sm font-bold text-slate-900 dark:text-slate-100">
                    {label}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                    {hint}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          {account && parsed !== null && (
            <p
              className={`mt-5 rounded-2xl px-4 py-3 text-sm ${
                parsed > balance
                  ? "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
                  : "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {parsed > balance ? (
                <>
                  That is more than your balance of {formatUsd(balance)}.
                </>
              ) : (
                <>
                  Balance after:{" "}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatUsd(balance - parsed)}
                  </strong>
                </>
              )}
            </p>
          )}

          {formError && (
            <p
              id="withdraw-error"
              role="alert"
              className="mt-4 text-sm font-semibold text-rose-700 dark:text-rose-300"
            >
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUpFromLine className="h-4 w-4 shrink-0" />
            )}
            {parsed !== null
              ? `Withdraw ${formatUsd(parsed)}`
              : "Withdraw"}
          </button>
        </form>
      )}
    </div>
  );
}
