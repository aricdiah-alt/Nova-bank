import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Gift,
  Loader2,
  Receipt,
  UserPlus,
  Wallet,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  formatTxDateTime,
  friendlyError,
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
  secondaryButtonClass,
} from "../components/banking";

interface RewardEntry {
  id: string;
  user_id: string;
  points: number;
  reason: string;
  reference: string | null;
  created_at: string;
}

interface RedeemResult {
  points_redeemed?: number;
  amount?: number;
  new_balance?: number;
  points_balance?: number;
}

const POINTS_PER_DOLLAR = 100;
const MIN_REDEEM = 100;

function isMissingSchema(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find") ||
    lower.includes("schema cache") ||
    lower.includes("rewards") ||
    lower.includes("redeem_rewards")
  );
}

function friendlyRewardError(err: unknown): string {
  const message = friendlyError(err);
  if (isMissingSchema(message)) {
    return "Rewards are almost ready. A database update is still needed, so please check back soon.";
  }
  const lower = message.toLowerCase();
  if (lower.includes("insufficient") && lower.includes("point")) {
    return "You do not have enough points for that amount yet.";
  }
  if (lower.includes("multiple of 100") || lower.includes("minimum")) {
    return "Redeem at least 100 points, in multiples of 100.";
  }
  return message;
}

const EARN_RULES = [
  {
    icon: Receipt,
    title: "Spend and deposit",
    text: "Earn 1 point for every $10 you spend or deposit.",
    badge: "1 pt per $10",
  },
  {
    icon: UserPlus,
    title: "Refer a friend",
    text: "Earn 500 points when a friend joins with your referral link.",
    badge: "500 pts",
  },
  {
    icon: Gift,
    title: "Join with a referral",
    text: "New members who join with a referral link earn a 100 point welcome bonus.",
    badge: "100 pts",
  },
];

export default function Reward() {
  const { user } = useAuth();
  const [entries, setEntries] = useState<RewardEntry[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pointsInput, setPointsInput] = useState("");
  const [accountId, setAccountId] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);

    const [rewardsRes, accountsResult] = await Promise.all([
      supabase
        .from("rewards")
        .select("id, user_id, points, reason, reference, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
      fetchAccounts().then(
        (data) => ({ data, error: null as unknown }),
        (err: unknown) => ({ data: [] as Account[], error: err }),
      ),
    ]);

    if (rewardsRes.error) {
      setError(friendlyRewardError(rewardsRes.error));
      setEntries([]);
    } else {
      setEntries((rewardsRes.data as RewardEntry[] | null) ?? []);
    }

    if (accountsResult.error) {
      setAccounts([]);
      if (!rewardsRes.error) {
        setError(
          "Your points loaded, but your accounts could not be loaded for redemption. Please try again.",
        );
      }
    } else {
      const active = accountsResult.data.filter(
        (account) => account.status === "active",
      );
      setAccounts(active.length > 0 ? active : accountsResult.data);
    }

    setLoading(false);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    load().catch(() => {
      if (!cancelled) {
        setError("We could not load your rewards. Please try again.");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, reloadKey]);

  useEffect(() => {
    if (!accountId && accounts.length > 0) {
      setAccountId(accounts[0].id);
    }
  }, [accounts, accountId]);

  const pointsBalance = useMemo(
    () => entries.reduce((sum, entry) => sum + Number(entry.points || 0), 0),
    [entries],
  );
  const maxRedeemable =
    Math.floor(Math.max(pointsBalance, 0) / POINTS_PER_DOLLAR) *
    POINTS_PER_DOLLAR;
  const parsedPoints = Number(pointsInput);
  const pointsValid =
    Number.isInteger(parsedPoints) &&
    parsedPoints >= MIN_REDEEM &&
    parsedPoints % POINTS_PER_DOLLAR === 0 &&
    parsedPoints <= maxRedeemable;
  const redeemValue = pointsValid ? parsedPoints / POINTS_PER_DOLLAR : 0;
  const selectedAccount = accounts.find((account) => account.id === accountId);

  function validate(): string | null {
    if (!pointsInput.trim()) return "Enter how many points you want to redeem.";
    if (!Number.isInteger(parsedPoints) || parsedPoints <= 0) {
      return "Enter a whole number of points.";
    }
    if (parsedPoints < MIN_REDEEM) {
      return "Redeem at least 100 points at a time.";
    }
    if (parsedPoints % POINTS_PER_DOLLAR !== 0) {
      return "Points can only be redeemed in multiples of 100.";
    }
    if (parsedPoints > maxRedeemable) {
      return maxRedeemable > 0
        ? `You can redeem up to ${maxRedeemable.toLocaleString("en-US")} points right now.`
        : "You need at least 100 points before you can redeem.";
    }
    if (!accountId || !selectedAccount) {
      return "Choose the account your dollars should go into.";
    }
    return null;
  }

  function handleReview(event: FormEvent) {
    event.preventDefault();
    setSuccess(null);
    const problem = validate();
    setFormError(problem);
    setReviewing(!problem);
  }

  async function handleRedeem() {
    if (!supabase || redeeming) return;
    const problem = validate();
    if (problem) {
      setFormError(problem);
      setReviewing(false);
      return;
    }
    setRedeeming(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await supabase.rpc("redeem_rewards", {
        p_points: parsedPoints,
        p_account_id: accountId,
      });
      if (rpcError) throw rpcError;

      const result = (
        Array.isArray(data) ? data[0] : data
      ) as RedeemResult | null;
      const redeemed = Number(result?.points_redeemed ?? parsedPoints);
      const amount = Number(
        result?.amount ?? redeemed / POINTS_PER_DOLLAR,
      );
      const parts = [
        `Redeemed ${redeemed.toLocaleString("en-US")} points for ${formatUsd(amount)}.`,
      ];
      if (result?.new_balance != null) {
        parts.push(
          `Your ${selectedAccount ? accountLabel(selectedAccount) : "account"} balance is now ${formatUsd(Number(result.new_balance))}.`,
        );
      }
      if (result?.points_balance != null) {
        parts.push(
          `You have ${Number(result.points_balance).toLocaleString("en-US")} points left.`,
        );
      }
      setSuccess(parts.join(" "));
      setPointsInput("");
      setReviewing(false);
      await load();
    } catch (err) {
      setFormError(friendlyRewardError(err));
      setReviewing(false);
    } finally {
      setRedeeming(false);
    }
  }

  const quickAmounts = [100, 500, 1000].filter(
    (amount) => amount <= maxRedeemable,
  );

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(entries);

  return (
    <div>
      <PageHeader
        title="Rewards"
        subtitle="Earn points as you bank, then turn them into dollars."
      />

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          <section className="nova-gradient relative mt-7 overflow-hidden rounded-[2rem] p-6 text-white shadow-xl shadow-violet-600/25 sm:p-9">
            <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex flex-wrap items-end justify-between gap-5">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-white/80">
                  <Gift className="h-4 w-4 shrink-0" />
                  Points balance
                </p>
                <p className="mt-2 text-5xl font-extrabold tracking-tight break-all">
                  {pointsBalance.toLocaleString("en-US")}
                  <span className="ml-2 text-xl font-bold text-white/80">
                    pts
                  </span>
                </p>
                <p className="mt-2 text-sm font-semibold text-white/85">
                  Worth {formatUsd(Math.max(pointsBalance, 0) / POINTS_PER_DOLLAR)}{" "}
                  when redeemed. 100 points = $1.
                </p>
              </div>
              <Link
                to="/app/referral"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-violet-700 shadow transition hover:bg-violet-50 dark:bg-slate-900 dark:text-violet-300"
              >
                <UserPlus className="h-4 w-4" />
                Earn 500 pts per friend
              </Link>
            </div>
          </section>

          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            {EARN_RULES.map((rule) => {
              const Icon = rule.icon;
              return (
                <article
                  key={rule.title}
                  className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                      {rule.badge}
                    </span>
                  </div>
                  <h2 className="mt-4 font-bold text-slate-900 dark:text-slate-100">
                    {rule.title}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {rule.text}
                  </p>
                </article>
              );
            })}
          </section>

          <section className="mt-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
              <Wallet className="h-5 w-5 text-violet-600 dark:text-violet-300" />
              Redeem points for dollars
            </h2>

            {maxRedeemable < MIN_REDEEM ? (
              <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-4 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  You need {MIN_REDEEM - Math.max(pointsBalance, 0)} more points
                  to redeem your first $1.
                </p>
                <p className="mt-1">
                  Earn 1 point per $10 spent or deposited, or refer a friend
                  for 500 points.
                </p>
                <Link
                  to="/app/referral"
                  className="mt-3 inline-flex min-h-11 items-center gap-2 font-bold text-violet-700 hover:underline dark:text-violet-300"
                >
                  <UserPlus className="h-4 w-4" />
                  Refer a friend
                </Link>
              </div>
            ) : reviewing ? (
              <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 px-5 py-5 dark:border-violet-800 dark:bg-violet-950">
                <p className="font-bold text-slate-900 dark:text-slate-100">
                  Confirm your redemption
                </p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-300">Points</dt>
                    <dd className="font-bold text-slate-900 dark:text-slate-100">
                      {parsedPoints.toLocaleString("en-US")} pts
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-300">
                      You receive
                    </dt>
                    <dd className="font-bold text-teal-700 dark:text-teal-300">
                      {formatUsd(redeemValue)}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-300">
                      Paid into
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-slate-100">
                      {selectedAccount
                        ? accountLabel(selectedAccount)
                        : "Your account"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-300">
                      Points left after
                    </dt>
                    <dd className="font-bold text-slate-900 dark:text-slate-100">
                      {(pointsBalance - parsedPoints).toLocaleString("en-US")}{" "}
                      pts
                    </dd>
                  </div>
                </dl>
                {formError && (
                  <p
                    role="alert"
                    className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                  >
                    {formError}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleRedeem}
                    disabled={redeeming}
                    className={primaryButtonClass}
                  >
                    {redeeming && <Loader2 className="h-4 w-4 animate-spin" />}
                    {redeeming
                      ? "Redeeming"
                      : `Confirm and receive ${formatUsd(redeemValue)}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewing(false)}
                    disabled={redeeming}
                    className={secondaryButtonClass}
                  >
                    Back
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleReview} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="redeem-points" className={labelClass}>
                    Points to redeem
                  </label>
                  <input
                    id="redeem-points"
                    type="number"
                    inputMode="numeric"
                    min={MIN_REDEEM}
                    max={maxRedeemable}
                    step={POINTS_PER_DOLLAR}
                    value={pointsInput}
                    onChange={(event) => {
                      setPointsInput(event.target.value);
                      setFormError(null);
                    }}
                    placeholder="100"
                    className={inputClass}
                  />
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Minimum 100 points, in multiples of 100. You can redeem up
                    to {maxRedeemable.toLocaleString("en-US")} points (
                    {formatUsd(maxRedeemable / POINTS_PER_DOLLAR)}) right now.
                  </p>
                  {(quickAmounts.length > 0 || maxRedeemable >= MIN_REDEEM) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {quickAmounts.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          onClick={() => setPointsInput(String(amount))}
                          className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold transition ${
                            parsedPoints === amount
                              ? "border-violet-600 bg-violet-600 text-white"
                              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                          }`}
                        >
                          {amount.toLocaleString("en-US")} pts
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setPointsInput(String(maxRedeemable))}
                        className={`min-h-11 rounded-full border px-4 py-2 text-sm font-bold transition ${
                          parsedPoints === maxRedeemable
                            ? "border-violet-600 bg-violet-600 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                        }`}
                      >
                        Max ({maxRedeemable.toLocaleString("en-US")} pts)
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="redeem-account" className={labelClass}>
                    Pay into
                  </label>
                  <select
                    id="redeem-account"
                    value={accountId}
                    onChange={(event) => {
                      setAccountId(event.target.value);
                      setFormError(null);
                    }}
                    className={inputClass}
                  >
                    {accounts.length === 0 && (
                      <option value="">No accounts available</option>
                    )}
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {accountLabel(account)} ·{" "}
                        {formatUsd(Number(account.balance))}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    You will receive
                  </span>
                  <span className="text-lg font-extrabold text-teal-700 dark:text-teal-300">
                    {formatUsd(redeemValue)}
                  </span>
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                  >
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={accounts.length === 0}
                  className={primaryButtonClass}
                >
                  <Gift className="h-4 w-4" />
                  Review redemption
                </button>
              </form>
            )}
          </section>

          <section className="mt-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Points history
            </h2>
            {entries.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-violet-300 px-5 py-6 text-center dark:border-violet-700">
                <Gift className="mx-auto h-8 w-8 text-violet-500 dark:text-violet-300" />
                <p className="mt-3 font-bold text-slate-900 dark:text-slate-100">
                  No points yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600 dark:text-slate-300">
                  Earn 1 point for every $10 you spend or deposit, 500 points
                  for each friend you refer, and 100 points when you join with
                  a referral link.
                </p>
                <Link
                  to="/app/referral"
                  className={`${primaryButtonClass} mt-4`}
                >
                  <UserPlus className="h-4 w-4" />
                  Refer a friend
                </Link>
              </div>
            ) : (
              <div ref={listRef} className="scroll-mt-24">
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {pageItems.map((entry) => {
                    const earned = Number(entry.points) >= 0;
                    return (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-3 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                              earned
                                ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
                                : "bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                            }`}
                          >
                            {earned ? (
                              <ArrowDownLeft className="h-5 w-5" />
                            ) : (
                              <ArrowUpRight className="h-5 w-5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {entry.reason || "Rewards points"}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {formatTxDateTime(entry.created_at)}
                              {entry.reference
                                ? ` · Ref ${entry.reference}`
                                : ""}
                            </p>
                          </div>
                        </div>
                        <p
                          className={`shrink-0 font-extrabold ${
                            earned
                              ? "text-teal-700 dark:text-teal-300"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {earned ? "+" : "−"}
                          {Math.abs(Number(entry.points)).toLocaleString(
                            "en-US",
                          )}{" "}
                          pts
                        </p>
                      </li>
                    );
                  })}
                </ul>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                label="Points history"
              />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
