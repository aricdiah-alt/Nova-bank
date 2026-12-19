import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  KeyRound,
  Loader2,
  LogOut,
  MonitorSmartphone,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatTxDateTime } from "../lib/banking";
import {
  ErrorBanner,
  LoadingCard,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import { SettingsPageHeader, dbErrorMessage } from "./SettingsIndex";

interface ProfilePinRow {
  transaction_pin_hash: string | null;
}

const TRIVIAL_PINS = new Set([
  "0000",
  "1111",
  "2222",
  "3333",
  "4444",
  "5555",
  "6666",
  "7777",
  "8888",
  "9999",
  "1234",
  "4321",
  "0123",
  "3210",
]);

const SECURITY_TIPS = [
  "Never share your password, transaction PIN or one time codes. Nova Bank staff will never ask for them.",
  "Use a password you do not use anywhere else, and change it straight away if you suspect it has been exposed.",
  "Check your transaction history regularly and report anything you do not recognise to Support.",
  "Freeze your card from the Cards page the moment you think your card details may have been shared.",
  "Sign out on shared or public devices, and use the button above to end sessions on other devices.",
];

async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function pinInputValue(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 4);
}

export default function SecuritySettings() {
  const { user } = useAuth();
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const [signingOutOthers, setSigningOutOthers] = useState(false);

  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("profiles")
        .select("transaction_pin_hash")
        .eq("id", user.id)
        .maybeSingle();
      if (err) throw err;
      const row = (data as ProfilePinRow | null) ?? null;
      setHasPin(Boolean(row?.transaction_pin_hash));
    } catch (err) {
      setError(dbErrorMessage(err));
      setHasPin(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handlePinSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || savingPin) return;
    setError(null);
    setSuccess(null);
    if (!/^\d{4}$/.test(pin)) {
      setError("Your PIN must be exactly 4 digits.");
      return;
    }
    if (TRIVIAL_PINS.has(pin)) {
      setError(
        "That PIN is too easy to guess. Choose a less obvious 4 digit PIN.",
      );
      return;
    }
    if (pin !== confirmPin) {
      setError("The two PINs do not match. Check them and try again.");
      return;
    }
    setSavingPin(true);
    try {
      const transactionPinHash = await hashPin(pin);
      const { error: err } = await requireSupabase()
        .from("profiles")
        .update({ transaction_pin_hash: transactionPinHash })
        .eq("id", user.id);
      if (err) throw err;
      setHasPin(true);
      setPin("");
      setConfirmPin("");
      setSuccess(
        "Your transaction PIN has been saved. Keep it private and do not reuse your card PIN if you can avoid it.",
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSavingPin(false);
    }
  }

  async function handleSignOutOthers() {
    if (signingOutOthers) return;
    setSigningOutOthers(true);
    setError(null);
    setSuccess(null);
    try {
      const { error: err } = await requireSupabase().auth.signOut({
        scope: "others",
      } as { scope: "others" });
      if (err) throw err;
      setSuccess(
        "Other sessions have been signed out. This device stays signed in.",
      );
    } catch (err) {
      setError(
        `Could not sign out other sessions. ${dbErrorMessage(err)}`,
      );
    } finally {
      setSigningOutOthers(false);
    }
  }

  const lastSignIn = user?.last_sign_in_at;

  return (
    <div>
      <SettingsPageHeader
        title="Security settings"
        subtitle="Your transaction PIN, active sessions and safety tips."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your security settings…" />
      ) : (
        <>
          <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                  <KeyRound
                    className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300"
                    aria-hidden="true"
                  />
                  Transaction PIN
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  A 4 digit PIN used to confirm sensitive actions on your
                  account.
                </p>
              </div>
              {hasPin !== null && (
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                    hasPin
                      ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                      : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {hasPin ? "PIN set" : "No PIN yet"}
                </span>
              )}
            </div>

            <form onSubmit={handlePinSubmit} className="mt-6 space-y-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-pin" className={labelClass}>
                    {hasPin ? "New PIN" : "Choose a PIN"}
                  </label>
                  <input
                    id="new-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    required
                    value={pin}
                    onChange={(e) => setPin(pinInputValue(e.target.value))}
                    placeholder="4 digits"
                    className={`${inputClass} tracking-[0.4em]`}
                  />
                </div>
                <div>
                  <label htmlFor="confirm-pin" className={labelClass}>
                    Confirm PIN
                  </label>
                  <input
                    id="confirm-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    required
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(pinInputValue(e.target.value))
                    }
                    placeholder="Type it again"
                    className={`${inputClass} tracking-[0.4em]`}
                  />
                </div>
              </div>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Avoid obvious PINs like 0000 or 1234. Your PIN is stored
                securely and is never shown back to you.
              </p>
              <button
                type="submit"
                disabled={savingPin}
                className={`${primaryButtonClass} w-full sm:w-auto`}
              >
                {savingPin && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {savingPin
                  ? "Saving…"
                  : hasPin
                    ? "Change PIN"
                    : "Set PIN"}
              </button>
            </form>
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
              <MonitorSmartphone
                className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300"
                aria-hidden="true"
              />
              Sessions
            </h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Signed in as
                </dt>
                <dd className="mt-0.5 break-all font-semibold text-slate-900 dark:text-slate-100">
                  {user?.email ?? "Unknown"}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Last sign in
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {lastSignIn
                    ? formatTxDateTime(lastSignIn)
                    : "Not available"}
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              If you signed in on a device you no longer use, sign out
              everywhere else. This device will stay signed in.
            </p>
            <button
              type="button"
              onClick={() => void handleSignOutOthers()}
              disabled={signingOutOthers}
              className={`${secondaryButtonClass} mt-4 w-full sm:w-auto`}
            >
              {signingOutOthers ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="h-4 w-4" aria-hidden="true" />
              )}
              {signingOutOthers
                ? "Signing out…"
                : "Sign out other sessions"}
            </button>
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
              <ShieldCheck
                className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-300"
                aria-hidden="true"
              />
              Security tips
            </h2>
            <ul className="mt-4 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {SECURITY_TIPS.map((tip) => (
                <li key={tip} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-500"
                  />
                  <span className="min-w-0">{tip}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
