import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Droplets,
  Loader2,
  Receipt,
  Signal,
  Smartphone,
  Tv,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  formatTxDateTime,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account, Transaction } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

interface BillerCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  providers: string[];
  numberLabel: string;
  numberPlaceholder: string;
  numberHint: string;
}

const CATEGORIES: BillerCategory[] = [
  {
    id: "electricity",
    label: "Electricity",
    icon: Zap,
    providers: ["City Electric", "Metro Power", "BrightGrid Energy"],
    numberLabel: "Meter number",
    numberPlaceholder: "Enter meter number",
    numberHint: "The meter number printed on your electricity bill.",
  },
  {
    id: "internet",
    label: "Internet",
    icon: Wifi,
    providers: ["FiberWave Internet", "SkyLink Broadband", "CityNet Internet"],
    numberLabel: "Customer number",
    numberPlaceholder: "Enter customer number",
    numberHint: "Your internet account or customer number.",
  },
  {
    id: "cable-tv",
    label: "Cable TV",
    icon: Tv,
    providers: ["NovaView Cable", "StarCast TV", "HomeScreen Cable"],
    numberLabel: "Customer number",
    numberPlaceholder: "Enter smartcard or customer number",
    numberHint: "Your smartcard or cable customer number.",
  },
  {
    id: "water",
    label: "Water",
    icon: Droplets,
    providers: ["City Water Utility", "ClearFlow Water", "Metro Water"],
    numberLabel: "Meter number",
    numberPlaceholder: "Enter meter or account number",
    numberHint: "The meter or account number on your water bill.",
  },
  {
    id: "airtime",
    label: "Airtime",
    icon: Smartphone,
    providers: ["Mobile One", "TalkMobile", "AirGo"],
    numberLabel: "Phone number",
    numberPlaceholder: "Enter phone number",
    numberHint: "The phone number to top up with airtime.",
  },
  {
    id: "data",
    label: "Data",
    icon: Signal,
    providers: ["DataPlus", "SwiftData", "Mobile One Data"],
    numberLabel: "Phone number",
    numberPlaceholder: "Enter phone number",
    numberHint: "The phone number to top up with data.",
  },
];

interface BillPaymentResult {
  new_balance?: number;
  reference?: string;
}

export default function PayBill() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recent, setRecent] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState(CATEGORIES[0].id);
  const [provider, setProvider] = useState(CATEGORIES[0].providers[0]);
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    amount: number;
    provider: string;
    number: string;
    newBalance: number | null;
    reference: string | null;
  } | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    setRecentError(null);
    const [accountsResult, recentResult] = await Promise.allSettled([
      fetchAccounts(),
      requireSupabase()
        .from("transactions")
        .select("*")
        .eq("user_id", user.id)
        .ilike("description", "Bill payment:%")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);
    if (accountsResult.status === "fulfilled") {
      const accts = accountsResult.value;
      setAccounts(accts);
      setAccountId((current) =>
        accts.some((a) => a.id === current) ? current : (accts[0]?.id ?? ""),
      );
    } else {
      setError(
        `Could not load your accounts. ${friendlyError(accountsResult.reason)}`,
      );
    }
    if (recentResult.status === "fulfilled") {
      if (recentResult.value.error) {
        setRecentError(
          `Could not load recent bill payments. ${friendlyError(recentResult.value.error)}`,
        );
      } else {
        setRecent((recentResult.value.data as Transaction[] | null) ?? []);
      }
    } else {
      setRecentError(
        `Could not load recent bill payments. ${friendlyError(recentResult.reason)}`,
      );
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const category = useMemo(
    () => CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0],
    [categoryId],
  );
  const account = accounts.find((a) => a.id === accountId) ?? null;
  const parsed = parseAmount(amount);

  function chooseCategory(next: BillerCategory) {
    setCategoryId(next.id);
    setProvider(next.providers[0]);
    setFormError(null);
  }

  async function submit() {
    const cleanNumber = number.trim();
    if (!account) {
      setFormError("Choose the account to pay from.");
      return;
    }
    if (!provider) {
      setFormError("Choose a provider.");
      return;
    }
    if (!/^[A-Za-z0-9-]{4,30}$/.test(cleanNumber)) {
      setFormError(
        `Enter a valid ${category.numberLabel.toLowerCase()} (4 to 30 letters, numbers or dashes).`,
      );
      return;
    }
    if (parsed === null) {
      setFormError("Enter a valid amount, for example 45 or 45.50.");
      return;
    }
    if (parsed > 100000) {
      setFormError("You can pay up to $100,000 at a time.");
      return;
    }
    if (account.status !== "active") {
      setFormError(
        `This account is ${account.status}, so bills cannot be paid from it right now.`,
      );
      return;
    }
    if (parsed > Number(account.balance)) {
      setFormError(
        `Insufficient funds. Your ${account.account_type} balance is ${formatUsd(Number(account.balance))}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "simulate_withdrawal",
        {
          p_account_id: account.id,
          p_amount: parsed,
          p_description: `Bill payment: ${provider} ${cleanNumber}`,
        },
      );
      if (rpcError) throw rpcError;
      const result = (data as BillPaymentResult | null) ?? {};
      setSuccess({
        amount: parsed,
        provider,
        number: cleanNumber,
        newBalance:
          result.new_balance !== undefined
            ? Number(result.new_balance)
            : null,
        reference: result.reference ?? null,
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
        title="Pay a bill"
        subtitle="Pay electricity, internet, TV, water, airtime and data from your Nova Bank account."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : success ? (
        <section className="mt-7 rounded-3xl border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950 p-6 text-center shadow-sm sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600 dark:text-teal-300" />
          <h2 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {formatUsd(success.amount)} bill paid
          </h2>
          <p className="mx-auto mt-2 max-w-md break-words text-slate-600 dark:text-slate-300">
            Paid to {success.provider} for {success.number}.
            {success.newBalance !== null &&
              ` Your new balance is ${formatUsd(success.newBalance)}.`}
          </p>
          {success.reference && (
            <p className="mt-3 text-xs break-all text-slate-400 dark:text-slate-500">
              Reference {success.reference}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSuccess(null);
                setAmount("");
                setNumber("");
              }}
              className={primaryButtonClass}
            >
              <Receipt className="h-4 w-4 shrink-0" /> Pay another bill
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
          <fieldset>
            <legend className={labelClass}>Bill type</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {CATEGORIES.map((item) => {
                const Icon = item.icon;
                const selected = item.id === categoryId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseCategory(item)}
                    aria-pressed={selected}
                    className={`min-h-12 rounded-2xl border p-4 text-left shadow-sm transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                      selected
                        ? "border-violet-500 bg-violet-50 dark:bg-violet-950 ring-2 ring-violet-200 dark:ring-violet-900"
                        : "border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                    }`}
                  >
                    <Icon className="h-5 w-5 text-violet-700 dark:text-violet-300" />
                    <span className="mt-2 block text-sm font-bold text-slate-900 dark:text-slate-100">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-5">
            <label htmlFor="bill-provider" className={labelClass}>
              Provider
            </label>
            <select
              id="bill-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className={inputClass}
            >
              {category.providers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-5">
            <label htmlFor="bill-number" className={labelClass}>
              {category.numberLabel}
            </label>
            <input
              id="bill-number"
              type="text"
              inputMode="text"
              autoComplete="off"
              maxLength={30}
              placeholder={category.numberPlaceholder}
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              className={inputClass}
            />
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {category.numberHint}
            </p>
          </div>

          <div className="mt-5">
            <label htmlFor="bill-amount" className={labelClass}>
              Amount (USD)
            </label>
            <input
              id="bill-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="mt-5">
            <label htmlFor="bill-account" className={labelClass}>
              Pay from account
            </label>
            <select
              id="bill-account"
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
                Available balance {formatUsd(Number(account.balance))}
                {parsed !== null &&
                  parsed <= Number(account.balance) &&
                  ` · Balance after payment ${formatUsd(Number(account.balance) - parsed)}`}
              </p>
            )}
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-700 dark:text-rose-300"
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
              <Receipt className="h-4 w-4 shrink-0" />
            )}
            {submitting
              ? "Paying..."
              : parsed !== null
                ? `Pay ${formatUsd(parsed)}`
                : "Pay bill"}
          </button>
        </form>
      )}

      {!loading && (
        <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Recent bill payments
          </h2>
          {recentError ? (
            <p
              role="alert"
              className="mt-3 text-sm font-semibold text-rose-700 dark:text-rose-300"
            >
              {recentError}
            </p>
          ) : recent.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No bill payments yet. Payments you make here will show up in
              this list.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {recent.map((tx) => (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-3 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                      <Receipt className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {tx.description ?? "Bill payment"}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {formatTxDateTime(tx.created_at)}
                        {tx.reference ? ` · Ref ${tx.reference}` : ""}
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 font-extrabold text-slate-900 dark:text-slate-100">
                    {formatUsd(Number(tx.amount))}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
