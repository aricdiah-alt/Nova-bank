import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, Link2Off, Loader2, Lock } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase, supabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account } from "../lib/types";
import Logo from "../components/Logo";
import {
  ErrorBanner,
  LoadingCard,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

interface PaymentLink {
  id: string;
  user_id: string;
  slug: string;
  account_id: string;
  account_number: string;
  payee_name: string;
  amount: number | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface TransferResult {
  new_balance?: number;
  reference?: string;
}

function isMissingTableError(err: unknown): boolean {
  const record =
    typeof err === "object" && err !== null
      ? (err as { message?: unknown; code?: unknown })
      : null;
  const message = String(record?.message ?? err ?? "").toLowerCase();
  const code = String(record?.code ?? "");
  return (
    code === "PGRST205" ||
    message.includes("pgrst205") ||
    (message.includes("relation") && message.includes("does not exist")) ||
    message.includes("schema cache") ||
    message.includes("could not find the table")
  );
}

function paymentLinkError(err: unknown): string {
  if (isMissingTableError(err)) {
    return "Payment links are not ready yet. A database update is needed before this link can be opened. Please try again later.";
  }
  return friendlyError(err);
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 pt-5 sm:px-6">
        <Logo />
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 shadow-sm ring-1 ring-slate-200 dark:ring-slate-800">
          <Lock className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
          Secure payment
        </span>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 pb-8 text-center sm:px-6">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          © Nova Bank 2026
        </p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
          Nova Bank is a digital banking demonstration platform. Balances are
          simulated and no real funds are held or moved.
        </p>
      </footer>
    </div>
  );
}

export default function PublicPay() {
  const { slug } = useParams<{ slug: string }>();
  const { user, loading: authLoading } = useAuth();
  const [link, setLink] = useState<PaymentLink | null>(null);
  const [linkLoading, setLinkLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [fromId, setFromId] = useState("");
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    amount: number;
    newBalance: number | null;
    reference: string | null;
  } | null>(null);

  const loadLink = useCallback(async () => {
    setLinkLoading(true);
    setError(null);
    setNotFound(false);
    if (!slug) {
      setNotFound(true);
      setLinkLoading(false);
      return;
    }
    if (!supabase) {
      setError(
        "Nova Bank is not connected yet, so this payment link cannot be opened right now.",
      );
      setLinkLoading(false);
      return;
    }
    try {
      const { data, error: queryError } = await supabase
        .from("payment_links")
        .select("*")
        .eq("slug", slug)
        .eq("is_active", true)
        .maybeSingle();
      if (queryError) throw queryError;
      if (!data) {
        setNotFound(true);
        setLink(null);
      } else {
        setLink(data as PaymentLink);
      }
    } catch (err) {
      setError(paymentLinkError(err));
    } finally {
      setLinkLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadLink();
  }, [loadLink]);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const accts = await fetchAccounts();
      setAccounts(accts);
      setFromId((current) =>
        accts.some((a) => a.id === current)
          ? current
          : (accts.find((a) => a.account_type === "checking")?.id ??
            accts[0]?.id ??
            ""),
      );
    } catch (err) {
      setAccountsError(
        `Could not load your accounts. ${friendlyError(err)}`,
      );
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && link) void loadAccounts();
  }, [user, link, loadAccounts]);

  const fromAccount = accounts.find((a) => a.id === fromId) ?? null;
  const fixedAmount =
    link?.amount !== null && link?.amount !== undefined
      ? Number(link.amount)
      : null;
  const parsed = fixedAmount ?? parseAmount(amount);
  const isOwnLink = useMemo(() => {
    if (!link || !user) return false;
    if (link.user_id === user.id) return true;
    return accounts.some(
      (acct) => acct.account_number === link.account_number,
    );
  }, [link, user, accounts]);

  const nextPath = `/pay/${slug ?? ""}`;
  const loginHref = `/login?next=${encodeURIComponent(nextPath)}`;
  const signupHref = `/signup?next=${encodeURIComponent(nextPath)}`;

  async function pay() {
    if (!link) return;
    if (!fromAccount) {
      setFormError("Choose the account to pay from.");
      return;
    }
    if (isOwnLink) {
      setFormError(
        "This is your own payment link, so you cannot pay it. Share the link with someone else instead.",
      );
      return;
    }
    if (parsed === null) {
      setFormError("Enter a valid amount, for example 25 or 25.50.");
      return;
    }
    if (parsed > Number(fromAccount.balance)) {
      setFormError(
        `Insufficient funds. Your ${fromAccount.account_type} balance is ${formatUsd(Number(fromAccount.balance))}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "transfer_funds",
        {
          p_from_account_id: fromAccount.id,
          p_to_account_number: link.account_number,
          p_amount: parsed,
          p_description: `Payment link: ${link.description || link.payee_name}`,
        },
      );
      if (rpcError) throw rpcError;
      const result = (data as TransferResult | null) ?? {};
      setSuccess({
        amount: parsed,
        newBalance:
          result.new_balance !== undefined
            ? Number(result.new_balance)
            : null,
        reference: result.reference ?? null,
      });
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (linkLoading || authLoading) {
    return (
      <Shell>
        <LoadingCard label="Loading payment link..." />
      </Shell>
    );
  }

  if (error) {
    return (
      <Shell>
        <ErrorBanner message={error} onRetry={() => void loadLink()} />
        <div className="mt-6 text-center">
          <Link to="/" className={secondaryButtonClass}>
            Go to Nova Bank home
          </Link>
        </div>
      </Shell>
    );
  }

  if (notFound || !link) {
    return (
      <Shell>
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm sm:p-9">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
            <Link2Off className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            This payment link is not available
          </h1>
          <p className="mx-auto mt-2 max-w-md text-slate-600 dark:text-slate-300">
            The link may have been switched off or deleted, or the address
            may have a typing mistake. Ask the person who sent it for a new
            link.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link to="/" className={primaryButtonClass}>
              Go to Nova Bank home
            </Link>
            {!user && (
              <Link to={loginHref} state={{ next: nextPath }} className={secondaryButtonClass}>
                Log in
              </Link>
            )}
          </div>
        </section>
      </Shell>
    );
  }

  return (
    <Shell>
      <section className="overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
        <div className="nova-gradient px-6 py-7 text-center text-white sm:px-8">
          <p className="text-sm font-bold tracking-wide text-white/85 uppercase">
            Pay with Nova Bank
          </p>
          <h1 className="mt-2 text-2xl font-extrabold break-words sm:text-3xl">
            {link.payee_name}
          </h1>
          {link.description && (
            <p className="mx-auto mt-2 max-w-md break-words text-white/90">
              {link.description}
            </p>
          )}
          <p className="mt-4 text-4xl font-extrabold">
            {fixedAmount !== null ? formatUsd(fixedAmount) : "Any amount"}
          </p>
          {fixedAmount === null && (
            <p className="mt-1 text-sm text-white/85">
              You choose how much to send.
            </p>
          )}
        </div>

        <div className="p-6 sm:p-8">
          {success ? (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-14 w-14 text-teal-600 dark:text-teal-300" />
              <h2 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                Payment sent
              </h2>
              <p className="mx-auto mt-2 max-w-md break-words text-slate-600 dark:text-slate-300">
                You paid {formatUsd(success.amount)} to {link.payee_name}.
                {success.newBalance !== null &&
                  ` Your new balance is ${formatUsd(success.newBalance)}.`}
              </p>
              {success.reference && (
                <p className="mt-3 text-xs break-all text-slate-400 dark:text-slate-500">
                  Reference {success.reference}
                </p>
              )}
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Link to="/app" className={primaryButtonClass}>
                  Go to my dashboard
                </Link>
                <Link to="/app/transactions" className={secondaryButtonClass}>
                  View transactions
                </Link>
              </div>
            </div>
          ) : !user ? (
            <div className="text-center">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                Log in to pay {link.payee_name}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-slate-600 dark:text-slate-300">
                Payments are made from a Nova Bank account. Log in, or
                create a free account, and we will bring you back to this
                link.
              </p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row sm:flex-wrap">
                <Link
                  to={loginHref}
                  state={{ next: nextPath }}
                  className={primaryButtonClass}
                >
                  Log in to pay
                </Link>
                <Link
                  to={signupHref}
                  state={{ next: nextPath }}
                  className={secondaryButtonClass}
                >
                  Create account
                </Link>
              </div>
            </div>
          ) : accountsLoading ? (
            <LoadingCard label="Loading your accounts..." />
          ) : (
            <div>
              {accountsError && (
                <ErrorBanner
                  message={accountsError}
                  onRetry={() => void loadAccounts()}
                />
              )}
              {isOwnLink ? (
                <p
                  role="status"
                  className="rounded-2xl bg-amber-50 dark:bg-amber-950 px-4 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300"
                >
                  This is your own payment link, so you cannot pay it. Share
                  the link with someone else and they can pay you here.
                </p>
              ) : accounts.length === 0 && !accountsError ? (
                <p className="rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
                  No accounts found yet. Accounts are created automatically
                  at sign-up.
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void pay();
                  }}
                >
                  <label htmlFor="public-pay-account" className={labelClass}>
                    Pay from account
                  </label>
                  <select
                    id="public-pay-account"
                    value={fromId}
                    onChange={(e) => setFromId(e.target.value)}
                    className={inputClass}
                  >
                    {accounts.map((acct) => (
                      <option key={acct.id} value={acct.id}>
                        {accountLabel(acct)} ·{" "}
                        {formatUsd(Number(acct.balance))}
                        {acct.status !== "active" ? ` (${acct.status})` : ""}
                      </option>
                    ))}
                  </select>
                  {fromAccount && (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Available balance{" "}
                      {formatUsd(Number(fromAccount.balance))}
                    </p>
                  )}

                  {fixedAmount === null ? (
                    <div className="mt-5">
                      <label htmlFor="public-pay-amount" className={labelClass}>
                        Amount (USD)
                      </label>
                      <input
                        id="public-pay-amount"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.00"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  ) : (
                    <p className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
                      Amount to pay:{" "}
                      <strong className="text-slate-900 dark:text-slate-100">
                        {formatUsd(fixedAmount)}
                      </strong>
                    </p>
                  )}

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
                    className={`${primaryButtonClass} mt-6 w-full`}
                  >
                    {submitting && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    {submitting
                      ? "Sending..."
                      : parsed !== null
                        ? `Pay ${formatUsd(parsed)} to ${link.payee_name}`
                        : `Pay ${link.payee_name}`}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </section>
    </Shell>
  );
}
