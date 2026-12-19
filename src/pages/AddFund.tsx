import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownToLine,
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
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
      label: "Bank transfer",
      hint: "From another bank account",
      icon: Landmark,
    },
    {
      id: "card",
      label: "Card",
      hint: "Debit or credit card top up",
      icon: CreditCard,
    },
    {
      id: "cash",
      label: "Cash deposit",
      hint: "Cash paid in over the counter",
      icon: Banknote,
    },
  ];

const QUICK_AMOUNTS = [10, 25, 50, 100, 250, 500];

export default function AddFund() {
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

  async function submit() {
    if (!account) {
      setFormError("Choose an account to add funds to.");
      return;
    }
    if (parsed === null) {
      setFormError("Enter a valid amount, for example 250 or 250.50.");
      return;
    }
    if (parsed > 100000) {
      setFormError("You can add up to $100,000 at a time.");
      return;
    }
    if (account.status !== "active") {
      setFormError(
        `This account is ${account.status}, so funds cannot be added right now.`,
      );
      return;
    }
    const methodLabel =
      METHODS.find((m) => m.id === method)?.label ?? "Bank transfer";
    setSubmitting(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "simulate_deposit",
        {
          p_account_id: account.id,
          p_amount: parsed,
          p_description: `Deposit via ${methodLabel.toLowerCase()}`,
        },
      );
      if (rpcError) throw rpcError;
      const newBalance = (data as { new_balance?: number } | null)
        ?.new_balance;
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
        title="Add fund"
        subtitle="Top up your checking or savings account. Funds land straight away."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : success ? (
        <section className="mt-7 rounded-3xl border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950 p-6 text-center shadow-sm sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600 dark:text-teal-300" />
          <h2 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {formatUsd(success.amount)} added
          </h2>
          <p className="mt-2 text-slate-600 dark:text-slate-300">
            Paid into your {success.account.account_type} account by{" "}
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
              <ArrowDownToLine className="h-4 w-4 shrink-0" /> Add more funds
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
          <label htmlFor="add-fund-account" className={labelClass}>
            Add to account
          </label>
          <select
            id="add-fund-account"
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

          <div className="mt-5">
            <label htmlFor="add-fund-amount" className={labelClass}>
              Amount (USD)
            </label>
            <input
              id="add-fund-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
              aria-describedby={formError ? "add-fund-error" : undefined}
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
            </div>
          </div>

          <fieldset className="mt-6">
            <legend className={labelClass}>Payment method</legend>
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
            <p className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
              Balance after:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatUsd(Number(account.balance) + parsed)}
              </strong>
            </p>
          )}

          {formError && (
            <p
              id="add-fund-error"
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
              <ArrowDownToLine className="h-4 w-4 shrink-0" />
            )}
            {parsed !== null
              ? `Add ${formatUsd(parsed)}`
              : "Add funds"}
          </button>
        </form>
      )}
    </div>
  );
}
