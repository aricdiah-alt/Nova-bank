import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Link2,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  formatTxDate,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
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
    return "Payment links are not ready yet. A database update is needed before links can be created or loaded. Please try again later.";
  }
  return friendlyError(err);
}

function isUniqueViolation(err: unknown): boolean {
  const record =
    typeof err === "object" && err !== null
      ? (err as { message?: unknown; code?: unknown })
      : null;
  const message = String(record?.message ?? "").toLowerCase();
  return (
    String(record?.code ?? "") === "23505" ||
    message.includes("duplicate") ||
    message.includes("unique")
  );
}

function generateSlug(): string {
  const chars =
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let slug = "";
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const values = new Uint32Array(10);
    crypto.getRandomValues(values);
    for (const value of values) slug += chars[value % chars.length];
    return slug;
  }
  for (let i = 0; i < 10; i += 1) {
    slug += chars[Math.floor(Math.random() * chars.length)];
  }
  return slug;
}

export default function PaymentLinks() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [accountId, setAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const [accountsResult, linksResult] = await Promise.allSettled([
      fetchAccounts(),
      requireSupabase()
        .from("payment_links")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);
    if (accountsResult.status === "fulfilled") {
      const accts = accountsResult.value;
      setAccounts(accts);
      setAccountId((current) =>
        accts.some((a) => a.id === current)
          ? current
          : (accts.find((a) => a.account_type === "checking")?.id ??
            accts[0]?.id ??
            ""),
      );
    } else {
      setError(
        `Could not load your accounts. ${friendlyError(accountsResult.reason)}`,
      );
    }
    if (linksResult.status === "fulfilled") {
      if (linksResult.value.error) {
        setError(paymentLinkError(linksResult.value.error));
      } else {
        setLinks((linksResult.value.data as PaymentLink[] | null) ?? []);
      }
    } else {
      setError(paymentLinkError(linksResult.reason));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const account = accounts.find((a) => a.id === accountId) ?? null;
  const payeeName = useMemo(() => {
    const metadata = user?.user_metadata as
      | Record<string, unknown>
      | undefined;
    const fullName =
      typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
    if (fullName) return fullName;
    return user?.email?.split("@")[0] ?? "Nova Bank customer";
  }, [user]);

  function linkUrl(slug: string): string {
    return `${window.location.origin}/pay/${slug}`;
  }

  async function createLink() {
    if (!user) return;
    if (!account) {
      setFormError("Choose the account payments should land in.");
      return;
    }
    let parsedAmount: number | null = null;
    if (amount.trim()) {
      parsedAmount = parseAmount(amount);
      if (parsedAmount === null) {
        setFormError(
          "Enter a valid amount, for example 25 or 25.50, or leave it blank for any amount.",
        );
        return;
      }
      if (parsedAmount > 100000) {
        setFormError("Payment link amounts can be up to $100,000.");
        return;
      }
    }
    setCreating(true);
    setFormError(null);
    setNotice(null);
    try {
      let created: PaymentLink | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
        const { data, error: insertError } = await requireSupabase()
          .from("payment_links")
          .insert({
            user_id: user.id,
            slug: generateSlug(),
            account_id: account.id,
            account_number: account.account_number,
            payee_name: payeeName,
            amount: parsedAmount,
            description: description.trim() || null,
            is_active: true,
          })
          .select("*")
          .single();
        if (!insertError) {
          created = data as PaymentLink;
        } else if (isUniqueViolation(insertError)) {
          lastError = insertError;
        } else {
          throw insertError;
        }
      }
      if (!created) throw lastError ?? new Error("Could not create the link.");
      setLinks((current) => [created, ...current]);
      setAmount("");
      setDescription("");
      setNotice(`Payment link created: ${linkUrl(created.slug)}`);
    } catch (err) {
      setFormError(paymentLinkError(err));
    } finally {
      setCreating(false);
    }
  }

  async function copyLink(link: PaymentLink) {
    try {
      await navigator.clipboard.writeText(linkUrl(link.slug));
      setCopiedSlug(link.slug);
      window.setTimeout(() => {
        setCopiedSlug((current) => (current === link.slug ? null : current));
      }, 2000);
    } catch {
      setListError("Copy did not work in this browser. Select the link and copy it manually.");
    }
  }

  async function toggleLink(link: PaymentLink) {
    setBusyId(link.id);
    setListError(null);
    try {
      const { data, error: updateError } = await requireSupabase()
        .from("payment_links")
        .update({ is_active: !link.is_active })
        .eq("id", link.id)
        .eq("user_id", user?.id ?? "")
        .select("*")
        .single();
      if (updateError) throw updateError;
      const updated = data as PaymentLink;
      setLinks((current) =>
        current.map((item) => (item.id === link.id ? updated : item)),
      );
      setNotice(
        updated.is_active
          ? "Payment link switched on. Anyone with the link can pay you."
          : "Payment link switched off. The link will no longer accept payments.",
      );
    } catch (err) {
      setListError(paymentLinkError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function deleteLink(link: PaymentLink) {
    setBusyId(link.id);
    setListError(null);
    try {
      const { error: deleteError } = await requireSupabase()
        .from("payment_links")
        .delete()
        .eq("id", link.id)
        .eq("user_id", user?.id ?? "");
      if (deleteError) throw deleteError;
      setLinks((current) => current.filter((item) => item.id !== link.id));
      setConfirmDeleteId(null);
      setNotice("Payment link deleted.");
    } catch (err) {
      setListError(paymentLinkError(err));
    } finally {
      setBusyId(null);
    }
  }

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(links);

  return (
    <div>
      <PageHeader
        title="Payment links"
        subtitle="Create a link, share it, and get paid into your Nova Bank account."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : (
        <div className="mt-7 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <section className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Your links
            </h2>
            {listError && (
              <p
                role="alert"
                className="mt-3 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-700 dark:text-rose-300"
              >
                {listError}
              </p>
            )}
            {links.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-violet-300 dark:border-violet-700 p-6 text-center">
                <Link2 className="mx-auto h-8 w-8 text-violet-600 dark:text-violet-300" />
                <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">
                  No payment links yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
                  Create your first link with the form on this page, then
                  share it with anyone who needs to pay you.
                </p>
              </div>
            ) : (
              <div ref={listRef} className="scroll-mt-24">
              <ul className="mt-4 space-y-3">
                {pageItems.map((link) => {
                  const url = linkUrl(link.slug);
                  const busy = busyId === link.id;
                  return (
                    <li
                      key={link.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                            {link.amount !== null
                              ? formatUsd(Number(link.amount))
                              : "Any amount"}
                          </p>
                          {link.description && (
                            <p className="mt-0.5 break-words text-sm text-slate-600 dark:text-slate-300">
                              {link.description}
                            </p>
                          )}
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            To account {link.account_number} · Created{" "}
                            {formatTxDate(link.created_at)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                            link.is_active
                              ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                              : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {link.is_active ? "Active" : "Inactive"}
                        </span>
                      </div>

                      <p className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm break-all text-slate-700 dark:text-slate-300">
                        {url}
                      </p>

                      {confirmDeleteId === link.id ? (
                        <div className="mt-3 rounded-2xl bg-rose-50 dark:bg-rose-950 p-4">
                          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">
                            Delete this payment link? Anyone who has it will
                            no longer be able to pay you with it.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void deleteLink(link)}
                              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {busy && (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              )}
                              Yes, delete link
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex min-h-11 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-2.5 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Keep link
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void copyLink(link)}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-violet-50 dark:hover:bg-violet-950"
                          >
                            {copiedSlug === link.slug ? (
                              <Check className="h-4 w-4 shrink-0" />
                            ) : (
                              <Copy className="h-4 w-4 shrink-0" />
                            )}
                            {copiedSlug === link.slug ? "Copied" : "Copy link"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void toggleLink(link)}
                            aria-pressed={link.is_active}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-violet-50 dark:hover:bg-violet-950 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {busy && (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            )}
                            {link.is_active ? "Switch off" : "Switch on"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(link.id)}
                            aria-label={`Delete payment link ${url}`}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Trash2 className="h-4 w-4 shrink-0" /> Delete
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                label="Payment links"
              />
              </div>
            )}
          </section>

          <section className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Create a payment link
            </h2>
            {accounts.length === 0 && !error ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                No accounts found yet. Accounts are created automatically at
                sign-up, and payments need an account to land in.
              </p>
            ) : (
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void createLink();
                }}
              >
                <label htmlFor="link-amount" className={labelClass}>
                  Amount (USD, optional)
                </label>
                <input
                  id="link-amount"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Leave blank for any amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={inputClass}
                />
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Leave blank and the person paying chooses the amount.
                </p>

                <div className="mt-5">
                  <label htmlFor="link-description" className={labelClass}>
                    Description (optional)
                  </label>
                  <input
                    id="link-description"
                    type="text"
                    maxLength={120}
                    placeholder="For example, Invoice for design work"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="mt-5">
                  <label htmlFor="link-account" className={labelClass}>
                    Payments land in
                  </label>
                  <select
                    id="link-account"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className={inputClass}
                  >
                    {accounts.map((acct) => (
                      <option key={acct.id} value={acct.id}>
                        {accountLabel(acct)} · Account {acct.account_number}
                      </option>
                    ))}
                  </select>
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
                  disabled={creating}
                  className={`${primaryButtonClass} mt-6 w-full`}
                >
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4 shrink-0" />
                  )}
                  {creating ? "Creating link..." : "Create payment link"}
                </button>
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  The link shows your name, {payeeName}, so people know who
                  they are paying. You can switch a link off or delete it at
                  any time.
                </p>
              </form>
            )}
            <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
              Prefer a code people can scan?{" "}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Open Scan to pay
              </span>{" "}
              to find your personal QR code.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
