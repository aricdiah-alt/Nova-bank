import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { Gift, Loader2, Users } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatTxDateTime } from "../../lib/banking";
import { formatUsd } from "../../lib/format";
import type { Profile, RewardEntry } from "../../lib/types";
import {
  AdminSectionHeader,
  ConfirmInline,
  SearchBox,
  cardClass,
  customerLabel,
  setupErrorMessage,
} from "./shared";

type RewardProfile = Pick<
  Profile,
  "id" | "email" | "full_name" | "referral_code" | "referred_by"
>;

const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50";

function adminError(err: unknown, fallback: string): string {
  const message = setupErrorMessage(err, fallback);
  if (message.toLowerCase().includes("phase15")) return message;
  const lower = message.toLowerCase();
  if (
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("permission denied") ||
    lower.includes("row-level") ||
    lower.includes("could not find") ||
    lower.includes("function")
  ) {
    return `${fallback} If db/phase15-admin-controls.sql has not been run in Supabase yet, run it, then refresh this panel. (${message})`;
  }
  return message;
}

function formatPoints(points: number): string {
  return points.toLocaleString("en-US");
}

function signedPoints(points: number): string {
  return `${points > 0 ? "+" : ""}${formatPoints(points)}`;
}

/**
 * Admin view of the rewards ledger and referral codes. Balances are
 * summed from the full ledger; the list below shows the latest 1000
 * entries. Point adjustments go through the admin_adjust_rewards
 * database function so the ledger stays the single source of truth.
 */
export default function RewardsAdmin() {
  const [profiles, setProfiles] = useState<RewardProfile[]>([]);
  const [balances, setBalances] = useState<Map<string, number>>(new Map());
  const [ledger, setLedger] = useState<RewardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [userSearch, setUserSearch] = useState("");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pointsInput, setPointsInput] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [confirmAdjust, setConfirmAdjust] = useState(false);
  const [adjusting, setAdjusting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      const [profilesResult, balanceResult, ledgerResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, full_name, referral_code, referred_by")
          .order("created_at", { ascending: false }),
        supabase.from("rewards").select("user_id, points"),
        supabase
          .from("rewards")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);
      if (profilesResult.error) throw profilesResult.error;
      if (balanceResult.error) throw balanceResult.error;
      if (ledgerResult.error) throw ledgerResult.error;

      const nextBalances = new Map<string, number>();
      for (const row of (balanceResult.data ?? []) as Array<{
        user_id: string;
        points: number;
      }>) {
        nextBalances.set(
          row.user_id,
          (nextBalances.get(row.user_id) ?? 0) + Number(row.points || 0),
        );
      }
      setProfiles((profilesResult.data as RewardProfile[] | null) ?? []);
      setBalances(nextBalances);
      setLedger((ledgerResult.data as RewardEntry[] | null) ?? []);
    } catch (err) {
      setLoadError(adminError(err, "Could not load rewards."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const profilesById = useMemo(
    () => new Map(profiles.map((profile) => [profile.id, profile])),
    [profiles],
  );

  const referredCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const profile of profiles) {
      const code = profile.referred_by?.trim().toUpperCase();
      if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return counts;
  }, [profiles]);

  const totalOutstanding = useMemo(
    () => [...balances.values()].reduce((sum, value) => sum + value, 0),
    [balances],
  );
  const usersWithBalance = useMemo(
    () => [...balances.values()].filter((value) => value > 0).length,
    [balances],
  );

  const visibleUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    return profiles
      .filter((profile) => {
        if (!query) return true;
        return [profile.full_name, profile.email, profile.referral_code]
          .filter(Boolean)
          .some((value) => value!.toLowerCase().includes(query));
      })
      .sort((a, b) => {
        const balanceDiff =
          (balances.get(b.id) ?? 0) - (balances.get(a.id) ?? 0);
        if (balanceDiff !== 0) return balanceDiff;
        return customerLabel(a).localeCompare(customerLabel(b));
      });
  }, [profiles, balances, userSearch]);

  const {
    pageItems: pagedUsers,
    page: usersPage,
    totalPages: usersTotalPages,
    setPage: setUsersPage,
    listRef: usersListRef,
  } = usePagination(visibleUsers, 10, userSearch);

  const visibleLedger = useMemo(() => {
    const query = ledgerSearch.trim().toLowerCase();
    if (!query) return ledger;
    return ledger.filter((entry) => {
      const profile = profilesById.get(entry.user_id);
      return [
        profile?.full_name,
        profile?.email,
        entry.reason,
        entry.reference,
        String(entry.points),
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [ledger, ledgerSearch, profilesById]);

  const {
    pageItems: pagedLedger,
    page: ledgerPage,
    totalPages: ledgerTotalPages,
    setPage: setLedgerPage,
    listRef: ledgerListRef,
  } = usePagination(visibleLedger, 10, ledgerSearch);

  const selected = selectedId ? profilesById.get(selectedId) : undefined;
  const parsedPoints = Number(pointsInput);
  const pointsValid =
    pointsInput.trim() !== "" &&
    Number.isInteger(parsedPoints) &&
    parsedPoints !== 0;

  function selectUser(profile: RewardProfile) {
    setSelectedId(profile.id);
    setPointsInput("");
    setReasonInput("");
    setConfirmAdjust(false);
    setActionError(null);
  }

  function requestAdjust() {
    setActionError(null);
    setSuccess(null);
    if (!selected) {
      setActionError("Choose a customer first.");
      return;
    }
    if (!pointsValid) {
      setActionError(
        "Enter a whole number of points to add or remove, for example 100 or -50.",
      );
      return;
    }
    if (!reasonInput.trim()) {
      setActionError("Enter a reason so the customer can see why points changed.");
      return;
    }
    setConfirmAdjust(true);
  }

  async function handleAdjust() {
    if (!selected || !pointsValid) return;
    setAdjusting(true);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase().rpc("admin_adjust_rewards", {
        p_user_id: selected.id,
        p_points: parsedPoints,
        p_reason: reasonInput.trim(),
      });
      if (error) throw error;
      setConfirmAdjust(false);
      setPointsInput("");
      setReasonInput("");
      setSuccess(
        `${signedPoints(parsedPoints)} points applied to ${customerLabel(selected)}.`,
      );
      await load();
    } catch (err) {
      setActionError(adminError(err, "Could not adjust points."));
    } finally {
      setAdjusting(false);
    }
  }

  return (
    <div>
      <AdminSectionHeader
        title="Rewards and referrals"
        subtitle="See every customer's points balance and referral code, adjust points, and review the latest ledger entries."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {actionError && <ErrorBanner message={actionError} />}
        {loadError && (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className={cardClass}>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Gift className="h-4 w-4" aria-hidden /> Points outstanding
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {formatPoints(totalOutstanding)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Worth {formatUsd(totalOutstanding / 100)} at 100 points = $1
          </p>
        </div>
        <div className={cardClass}>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4" aria-hidden /> Users with a balance
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {formatPoints(usersWithBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Out of {formatPoints(profiles.length)} customers
          </p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Ledger entries shown
          </p>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
            {formatPoints(ledger.length)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Latest 1000 entries, newest first
          </p>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          <div className="mt-6">
            <SearchBox
              value={userSearch}
              onChange={setUserSearch}
              placeholder="Search customers by name, email or referral code"
              label="rewards-user-search"
            />
          </div>

          {visibleUsers.length === 0 ? (
            <div className={`${cardClass} mt-4 text-center`}>
              <p className="font-bold text-slate-900 dark:text-white">
                No customers match
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Try a different name, email or referral code.
              </p>
            </div>
          ) : (
            <div ref={usersListRef} className="scroll-mt-24">
              <ul className="mt-4 space-y-3">
                {pagedUsers.map((profile) => {
                  const balance = balances.get(profile.id) ?? 0;
                  const referred = profile.referral_code
                    ? (referredCounts.get(
                        profile.referral_code.trim().toUpperCase(),
                      ) ?? 0)
                    : 0;
                  const isSelected = selectedId === profile.id;
                  return (
                    <li key={profile.id} className={cardClass}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900 dark:text-white">
                            {profile.full_name?.trim() || profile.email}
                          </p>
                          {profile.full_name?.trim() && (
                            <p className="mt-0.5 break-all text-xs text-slate-500 dark:text-slate-400">
                              {profile.email}
                            </p>
                          )}
                          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            Referral code:{" "}
                            <span className="font-bold">
                              {profile.referral_code || "None yet"}
                            </span>{" "}
                            · Referred {formatPoints(referred)}{" "}
                            {referred === 1 ? "person" : "people"}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xl font-extrabold text-slate-900 dark:text-white">
                            {formatPoints(balance)} pts
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatUsd(balance / 100)} value
                          </p>
                          <button
                            type="button"
                            onClick={() => selectUser(profile)}
                            aria-expanded={isSelected}
                            className={`${smallButtonClass} mt-2 border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
                          >
                            {isSelected ? "Selected" : "Adjust points"}
                          </button>
                        </div>
                      </div>

                      {isSelected && (
                        <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                          <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
                            <div>
                              <label
                                htmlFor="reward-points"
                                className={labelClass}
                              >
                                Points (use minus to remove)
                              </label>
                              <input
                                id="reward-points"
                                type="number"
                                inputMode="numeric"
                                step="1"
                                value={pointsInput}
                                onChange={(event) => {
                                  setPointsInput(event.target.value);
                                  setConfirmAdjust(false);
                                }}
                                placeholder="100 or -50"
                                className={inputClass}
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="reward-reason"
                                className={labelClass}
                              >
                                Reason shown to the customer
                              </label>
                              <input
                                id="reward-reason"
                                type="text"
                                value={reasonInput}
                                onChange={(event) => {
                                  setReasonInput(event.target.value);
                                  setConfirmAdjust(false);
                                }}
                                placeholder="For example: Referral bonus correction"
                                className={inputClass}
                              />
                            </div>
                          </div>
                          {pointsValid && (
                            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
                              New balance would be{" "}
                              <span className="font-bold">
                                {formatPoints(balance + parsedPoints)} pts
                              </span>
                              .
                            </p>
                          )}
                          {confirmAdjust ? (
                            <div className="mt-3">
                              <ConfirmInline
                                message={`Apply ${signedPoints(parsedPoints)} points to ${customerLabel(profile)}?`}
                                confirmLabel="Apply adjustment"
                                busy={adjusting}
                                onConfirm={() => void handleAdjust()}
                                onCancel={() => setConfirmAdjust(false)}
                              />
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={requestAdjust}
                                className={primaryButtonClass}
                              >
                                Review adjustment
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedId(null)}
                                className={secondaryButtonClass}
                              >
                                Close
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <Pagination
                page={usersPage}
                totalPages={usersTotalPages}
                onPageChange={setUsersPage}
                label="Reward customers"
              />
            </div>
          )}

          <h3 className="mt-8 text-lg font-extrabold text-slate-900 dark:text-white">
            Rewards ledger
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            The latest 1000 point movements across all customers.
          </p>
          <div className="mt-3">
            <SearchBox
              value={ledgerSearch}
              onChange={setLedgerSearch}
              placeholder="Search the ledger by customer or reason"
              label="rewards-ledger-search"
            />
          </div>
          {visibleLedger.length === 0 ? (
            <div className={`${cardClass} mt-4 text-center`}>
              <p className="font-bold text-slate-900 dark:text-white">
                No ledger entries match
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Point movements will appear here as customers earn and redeem
                points.
              </p>
            </div>
          ) : (
            <div ref={ledgerListRef} className="scroll-mt-24">
              <ul className="mt-4 space-y-3">
                {pagedLedger.map((entry) => {
                  const profile = profilesById.get(entry.user_id);
                  return (
                    <li
                      key={entry.id}
                      className={`${cardClass} flex flex-wrap items-start justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {profile ? customerLabel(profile) : "Unknown customer"}
                        </p>
                        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                          {entry.reason}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {formatTxDateTime(entry.created_at)}
                          {entry.reference ? ` · Ref ${entry.reference}` : ""}
                        </p>
                      </div>
                      <p
                        className={`shrink-0 text-lg font-extrabold ${
                          entry.points >= 0
                            ? "text-teal-700 dark:text-teal-300"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {signedPoints(entry.points)} pts
                      </p>
                    </li>
                  );
                })}
              </ul>
              <Pagination
                page={ledgerPage}
                totalPages={ledgerTotalPages}
                onPageChange={setLedgerPage}
                label="Rewards ledger"
              />
            </div>
          )}
          {adjusting && (
            <p className="mt-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Applying adjustment...
            </p>
          )}
        </>
      )}
    </div>
  );
}
