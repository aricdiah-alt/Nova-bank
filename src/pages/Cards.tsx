import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useState } from "react";
import { CreditCard, Eye, EyeOff, Landmark, Loader2, Snowflake, Sun } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import { accountLabel, fetchAccounts, friendlyError, parseAmount } from "../lib/banking";
import type { Account, BankCard } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

function groupNumber(num: string): string {
  return num.replace(/(.{4})/g, "$1 ").trim();
}

export default function Cards() {
  const { user } = useAuth();
  const [cards, setCards] = useState<BankCard[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [holderName, setHolderName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const [accts, cardsRes, profileRes] = await Promise.all([
        fetchAccounts(),
        supabase.from("cards").select("*").eq("user_id", user?.id ?? "").order("created_at"),
        supabase.from("profiles").select("full_name").eq("id", user?.id ?? "").maybeSingle(),
      ]);
      if (cardsRes.error) throw cardsRes.error;
      setAccounts(accts);
      setCards((cardsRes.data as BankCard[] | null) ?? []);
      setHolderName(
        profileRes.data?.full_name ||
          (user?.user_metadata?.full_name as string | undefined) ||
          "Nova Bank Customer",
      );
    } catch (err) {
      setError(`Could not load your cards. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function toggleFreeze(card: BankCard) {
    if (card.status === "cancelled") return;
    setBusyId(card.id);
    setFormError(null);
    setNotice(null);
    const next = card.status === "frozen" ? "active" : "frozen";
    try {
      const { error: updateError } = await requireSupabase()
        .from("cards")
        .update({ status: next })
        .eq("id", card.id)
        .eq("user_id", user?.id ?? "");
      if (updateError) throw updateError;
      setCards((prev) =>
        prev.map((c) => (c.id === card.id ? { ...c, status: next } : c)),
      );
      setNotice(
        next === "frozen"
          ? "Card frozen. It cannot be used until you unfreeze it."
          : "Card unfrozen and ready to use.",
      );
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function saveLimit(card: BankCard) {
    const raw = limitDraft[card.id] ?? "";
    const value = raw.trim() === "0" ? 0 : parseAmount(raw);
    if (value === null || value > 100000) {
      setFormError("Enter a spending limit between $0 and $100,000.");
      return;
    }
    setBusyId(card.id);
    setFormError(null);
    setNotice(null);
    try {
      const { error: updateError } = await requireSupabase()
        .from("cards")
        .update({ spending_limit: value })
        .eq("id", card.id)
        .eq("user_id", user?.id ?? "");
      if (updateError) throw updateError;
      setCards((prev) =>
        prev.map((c) =>
          c.id === card.id ? { ...c, spending_limit: value } : c,
        ),
      );
      setNotice(`Spending limit updated to ${formatUsd(value)}.`);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(cards);

  return (
    <div>
      <PageHeader
        title="Cards"
        subtitle="Your Nova Bank cards, with freeze controls and spending limits."
      />
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {formError && <ErrorBanner message={formError} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : cards.length === 0 && !error ? (
        <div className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm">
          <CreditCard className="mx-auto h-10 w-10 text-violet-600 dark:text-violet-300" />
          <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">No cards yet</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            A virtual card is created automatically when your account opens. If
            yours is missing, please contact support.
          </p>
        </div>
      ) : (
        <>
        <div ref={listRef} className="mt-7 grid scroll-mt-24 gap-6 lg:grid-cols-2">
          {pageItems.map((card) => {
            const linked = accounts.find((a) => a.id === card.account_id);
            const show = Boolean(revealed[card.id]);
            const frozen = card.status === "frozen";
            const busy = busyId === card.id;
            return (
              <section
                key={card.id}
                className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6"
              >
                <div
                  className={`relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-6 ${
                    frozen
                      ? "bg-gradient-to-br from-slate-500 via-slate-600 to-slate-800"
                      : "bg-gradient-to-br from-[#13294b] via-violet-800 to-teal-600"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Landmark className="h-6 w-6 shrink-0 text-amber-300" />
                      <span className="truncate text-lg font-extrabold tracking-wide">
                        NOVA BANK
                      </span>
                    </div>
                    <span className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                      {card.card_type}
                    </span>
                  </div>
                  <p className="mt-8 break-all font-mono text-lg font-bold tracking-widest sm:text-xl">
                    {show
                      ? groupNumber(card.card_number)
                      : `•••• •••• •••• ${card.card_number.slice(-4)}`}
                  </p>
                  <div className="mt-6 flex flex-wrap items-end justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-widest text-white/70">
                        Card holder
                      </p>
                      <p className="truncate font-bold uppercase">{holderName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-white/70">
                        Expires
                      </p>
                      <p className="font-bold">
                        {String(card.expiry_month).padStart(2, "0")}/
                        {String(card.expiry_year).slice(-2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-white/70">
                        CVV
                      </p>
                      <p className="font-bold">{show ? card.cvv : "•••"}</p>
                    </div>
                  </div>
                  {frozen && (
                    <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold">
                      <Snowflake className="h-3.5 w-3.5" /> Frozen
                    </p>
                  )}
                </div>

                <dl className="mt-5 space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                    <dd className="font-bold capitalize text-slate-900 dark:text-slate-100">
                      {card.status}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Linked account</dt>
                    <dd className="min-w-0 truncate font-bold text-slate-900 dark:text-slate-100">
                      {linked ? accountLabel(linked) : "Account"}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Spending limit</dt>
                    <dd className="font-bold text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(card.spending_limit))}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setRevealed((prev) => ({
                        ...prev,
                        [card.id]: !prev[card.id],
                      }))
                    }
                    className={secondaryButtonClass}
                  >
                    {show ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                    {show ? "Hide details" : "Show details"}
                  </button>
                  {card.status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void toggleFreeze(card)}
                      className={primaryButtonClass}
                    >
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : frozen ? (
                        <Sun className="h-4 w-4" />
                      ) : (
                        <Snowflake className="h-4 w-4" />
                      )}
                      {frozen ? "Unfreeze card" : "Freeze card"}
                    </button>
                  )}
                </div>

                <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5">
                  <label
                    htmlFor={`limit-${card.id}`}
                    className={labelClass}
                  >
                    New spending limit (USD)
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <input
                      id={`limit-${card.id}`}
                      inputMode="decimal"
                      placeholder={String(Number(card.spending_limit))}
                      value={limitDraft[card.id] ?? ""}
                      onChange={(e) =>
                        setLimitDraft((prev) => ({
                          ...prev,
                          [card.id]: e.target.value,
                        }))
                      }
                      className={`${inputClass} min-w-0 flex-1`}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveLimit(card)}
                      className={secondaryButtonClass}
                    >
                      Save limit
                    </button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label="Cards"
        />
        </>
      )}
    </div>
  );
}
