import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  Copy,
  Gift,
  Link2,
  Share2,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

interface ReferralProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  referral_code: string | null;
  referred_by: string | null;
}

interface ReferralReward {
  points: number;
  reason: string;
  created_at: string;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomChars(count: number): string {
  let out = "";
  const values = new Uint32Array(count);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(values);
  } else {
    for (let i = 0; i < count; i += 1) {
      values[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }
  for (let i = 0; i < count; i += 1) {
    out += CODE_ALPHABET[values[i] % CODE_ALPHABET.length];
  }
  return out;
}

/** 8 character uppercase code seeded from the member name or email. */
function generateReferralCode(profile: ReferralProfile): string {
  const seedSource = profile.full_name || profile.email || "NOVA";
  const seed = seedSource
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4);
  const prefix = seed.length >= 2 ? seed : "NOVA";
  return (prefix + randomChars(8 - prefix.length)).slice(0, 8);
}

function isMissingSchema(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not exist") ||
    lower.includes("could not find") ||
    lower.includes("schema cache") ||
    lower.includes("referral_code") ||
    lower.includes("referred_by") ||
    lower.includes("rewards")
  );
}

function friendlyLoadError(message: string): string {
  if (isMissingSchema(message)) {
    return "Referrals are almost ready. A database update is still needed before your code can be created, so please check back soon.";
  }
  return "We could not load your referral details. Please try again.";
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

const HOW_IT_WORKS = [
  {
    title: "Share your link",
    text: "Send your personal referral link to friends and family.",
  },
  {
    title: "Your friend signs up",
    text: "They open a Nova Bank account using your link.",
  },
  {
    title: "You earn 500 points",
    text: "Your referral bonus lands in your rewards balance.",
  },
  {
    title: "Your friend earns 100 points",
    text: "They get a welcome bonus for joining with your link.",
  },
  {
    title: "Redeem points for dollars",
    text: "Every 100 points can be redeemed for $1 into your account.",
  },
];

export default function Referral() {
  const { user } = useAuth();
  const [code, setCode] = useState<string | null>(null);
  const [friendsJoined, setFriendsJoined] = useState(0);
  const [pointsEarned, setPointsEarned] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statsNote, setStatsNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);
    setStatsNote(null);

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("id, email, full_name, referral_code, referred_by")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      setError(friendlyLoadError(profileError.message));
      setLoading(false);
      return;
    }

    const profile = (profileData as ReferralProfile | null) ?? {
      id: user.id,
      email: user.email ?? null,
      full_name:
        (user.user_metadata?.full_name as string | undefined) ?? null,
      referral_code: null,
      referred_by: null,
    };

    let referralCode = profile.referral_code;

    if (!referralCode) {
      // Create a code on first visit, retrying once if another member
      // already holds the generated code.
      for (let attempt = 0; attempt < 2 && !referralCode; attempt += 1) {
        const candidate =
          attempt === 0
            ? generateReferralCode(profile)
            : randomChars(8);
        const { data: updated, error: updateError } = await supabase
          .from("profiles")
          .update({ referral_code: candidate })
          .eq("id", user.id)
          .select("referral_code")
          .maybeSingle();
        if (!updateError && updated?.referral_code) {
          referralCode = updated.referral_code as string;
        } else if (
          updateError &&
          (updateError.message.toLowerCase().includes("duplicate") ||
            updateError.message.toLowerCase().includes("unique") ||
            updateError.code === "23505")
        ) {
          continue;
        } else {
          setError(
            updateError
              ? friendlyLoadError(updateError.message)
              : "Your profile is not ready yet, so your referral code could not be saved. Please try again in a moment.",
          );
          setLoading(false);
          return;
        }
      }
      if (!referralCode) {
        setError(
          "We could not create your referral code just now. Please try again.",
        );
        setLoading(false);
        return;
      }
    }

    setCode(referralCode);

    // Referral stats come from the rewards ledger: profile rows for other
    // members are private, but every joined friend adds a bonus entry here.
    const { data: rewardData, error: rewardError } = await supabase
      .from("rewards")
      .select("points, reason, created_at")
      .eq("user_id", user.id)
      .ilike("reason", "Referral bonus%");

    if (rewardError) {
      setStatsNote(
        isMissingSchema(rewardError.message)
          ? "Your referral stats will appear here once a database update is complete."
          : "Your referral stats could not be loaded right now.",
      );
      setFriendsJoined(0);
      setPointsEarned(0);
    } else {
      const rows = (rewardData as ReferralReward[] | null) ?? [];
      setFriendsJoined(rows.length);
      setPointsEarned(
        rows.reduce((sum, row) => sum + Number(row.points || 0), 0),
      );
    }

    setLoading(false);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    load().catch(() => {
      if (!cancelled) {
        setError("We could not load your referral details. Please try again.");
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load, reloadKey]);

  const referralLink = code
    ? `${window.location.origin}/signup?ref=${code}`
    : "";

  async function handleCopy(kind: "code" | "link", text: string) {
    const ok = await copyText(text);
    if (ok) {
      setCopied(kind);
      setShareNote(null);
      window.setTimeout(() => setCopied(null), 2500);
    } else {
      setShareNote("Copy did not work on this device. Long press to copy it manually.");
    }
  }

  async function handleShare() {
    if (!code) return;
    const shareData = {
      title: "Join me on Nova Bank",
      text: `Open a Nova Bank account with my link and earn 100 welcome points. My referral code is ${code}.`,
      url: referralLink,
    };
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        // Fall through to copying the link instead.
      }
    }
    const ok = await copyText(referralLink);
    setShareNote(
      ok
        ? "Referral link copied. Paste it anywhere to share."
        : "Sharing is not available on this device. Copy your link above instead.",
    );
    if (ok) {
      setCopied("link");
      window.setTimeout(() => setCopied(null), 2500);
    }
  }

  return (
    <div>
      <PageHeader
        title="Refer a friend"
        subtitle="Earn 500 points for every friend who joins Nova Bank with your link."
      />

      {error && (
        <ErrorBanner
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : code ? (
        <>
          <section className="nova-gradient relative mt-7 overflow-hidden rounded-[2rem] p-6 text-white shadow-xl shadow-violet-600/25 sm:p-9">
            <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
            <div className="relative">
              <p className="flex items-center gap-2 text-sm font-semibold text-white/80">
                <UserPlus className="h-4 w-4 shrink-0" />
                Your referral code
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="text-4xl font-extrabold tracking-[0.18em] break-all sm:text-5xl">
                  {code}
                </p>
                <button
                  type="button"
                  onClick={() => handleCopy("code", code)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-violet-700 shadow transition hover:bg-violet-50 dark:bg-slate-900 dark:text-violet-300"
                >
                  {copied === "code" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  {copied === "code" ? "Copied" : "Copy code"}
                </button>
              </div>

              <label
                htmlFor="referral-link"
                className="mt-7 block text-sm font-semibold text-white/80"
              >
                Your referral link
              </label>
              <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Link2 className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="referral-link"
                    readOnly
                    value={referralLink}
                    onFocus={(event) => event.target.select()}
                    className="min-h-12 w-full truncate rounded-2xl border border-white/30 bg-white/95 pr-4 pl-11 text-sm font-medium text-slate-800 outline-none dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => handleCopy("link", referralLink)}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full border border-white/50 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10 sm:flex-none"
                  >
                    {copied === "link" ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copied === "link" ? "Copied" : "Copy link"}
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-amber-400 px-5 py-3 text-sm font-bold text-slate-900 shadow transition hover:bg-amber-300 sm:flex-none"
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                </div>
              </div>
              {shareNote && (
                <p role="status" className="mt-3 text-sm font-semibold text-white">
                  {shareNote}
                </p>
              )}
            </div>
          </section>

          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                <Users className="h-5 w-5" />
              </span>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {friendsJoined.toLocaleString("en-US")}
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Friends joined
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Counted from your referral bonuses.
              </p>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                <Gift className="h-5 w-5" />
              </span>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {pointsEarned.toLocaleString("en-US")}
                <span className="ml-1 text-base font-bold text-slate-500 dark:text-slate-400">
                  pts
                </span>
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Points earned from referrals
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Worth {formatUsd(pointsEarned / 100)} when redeemed.
              </p>
            </article>

            <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                <Gift className="h-5 w-5" />
              </span>
              <p className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                100
                <span className="ml-1 text-base font-bold text-slate-500 dark:text-slate-400">
                  pts
                </span>
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">
                Welcome bonus for your friend
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                They earn it when they join with your link.
              </p>
            </article>
          </section>

          {statsNote && (
            <p
              role="status"
              className="mt-5 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            >
              {statsNote}
            </p>
          )}

          <section className="mt-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              How it works
            </h2>
            <ol className="mt-5 space-y-5">
              {HOW_IT_WORKS.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-sm font-extrabold text-white">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                      {step.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/app/reward" className={primaryButtonClass}>
                <Gift className="h-4 w-4" />
                View your rewards
              </Link>
              <button
                type="button"
                onClick={handleShare}
                className={secondaryButtonClass}
              >
                <Share2 className="h-4 w-4" />
                Share your link
              </button>
            </div>
          </section>
        </>
      ) : (
        !error && (
          <div className="mt-7 rounded-3xl border border-dashed border-violet-300 bg-white p-7 text-slate-600 shadow-sm dark:border-violet-700 dark:bg-slate-900 dark:text-slate-300">
            <p className="font-bold text-slate-900 dark:text-slate-100">
              No referral code yet
            </p>
            <p className="mt-1 text-sm">
              Your personal code will appear here once it is ready.
            </p>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              className={`${secondaryButtonClass} mt-4`}
            >
              Try again
            </button>
          </div>
        )
      )}
    </div>
  );
}
