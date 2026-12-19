import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2, Moon, Sun } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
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

interface ProfilePreferencesRow {
  preferences: Record<string, unknown> | null;
}

interface ActionPreferences {
  email_notifications: boolean;
  push_notifications: boolean;
  transaction_alerts: boolean;
  marketing: boolean;
}

const DEFAULT_PREFERENCES: ActionPreferences = {
  email_notifications: true,
  push_notifications: true,
  transaction_alerts: true,
  marketing: false,
};

const TOGGLES: {
  key: keyof ActionPreferences;
  title: string;
  description: string;
}[] = [
  {
    key: "email_notifications",
    title: "Email notifications",
    description: "Account updates and important notices by email.",
  },
  {
    key: "push_notifications",
    title: "Push notifications",
    description: "Alerts on this device when something needs your attention.",
  },
  {
    key: "transaction_alerts",
    title: "Transaction alerts",
    description: "A heads up whenever money moves in or out of your accounts.",
  },
  {
    key: "marketing",
    title: "Offers and tips",
    description: "Occasional product news, offers and money tips.",
  },
];

function readBoolean(
  preferences: Record<string, unknown>,
  key: keyof ActionPreferences,
): boolean {
  const value = preferences[key];
  return typeof value === "boolean" ? value : DEFAULT_PREFERENCES[key];
}

export default function ActionSettings() {
  const { user } = useAuth();
  const [storedPreferences, setStoredPreferences] = useState<
    Record<string, unknown>
  >({});
  const [preferences, setPreferences] =
    useState<ActionPreferences>(DEFAULT_PREFERENCES);
  const [dailyLimit, setDailyLimit] = useState("");
  const [dark, setDark] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("profiles")
        .select("preferences")
        .eq("id", user.id)
        .maybeSingle();
      if (err) throw err;
      const row = (data as ProfilePreferencesRow | null) ?? null;
      const stored = row?.preferences ?? {};
      setStoredPreferences(stored);
      setPreferences({
        email_notifications: readBoolean(stored, "email_notifications"),
        push_notifications: readBoolean(stored, "push_notifications"),
        transaction_alerts: readBoolean(stored, "transaction_alerts"),
        marketing: readBoolean(stored, "marketing"),
      });
      const limit = stored.daily_transfer_limit;
      setDailyLimit(
        typeof limit === "number" && Number.isFinite(limit)
          ? String(limit)
          : "",
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("nova-bank-theme", next ? "dark" : "light");
    } catch {
      // Storage unavailable; theme still applies for this session.
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || saving) return;
    setError(null);
    setSuccess(null);
    let limitValue: number | null = null;
    if (dailyLimit.trim() !== "") {
      const parsed = Number(dailyLimit.replace(/[$,\s]/g, ""));
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError(
          "Enter a daily transfer limit greater than zero, or leave it blank for no personal limit.",
        );
        return;
      }
      limitValue = Math.round(parsed * 100) / 100;
    }
    setSaving(true);
    try {
      const merged: Record<string, unknown> = {
        ...storedPreferences,
        ...preferences,
      };
      if (limitValue === null) {
        delete merged.daily_transfer_limit;
      } else {
        merged.daily_transfer_limit = limitValue;
      }
      const { error: err } = await requireSupabase()
        .from("profiles")
        .update({ preferences: merged })
        .eq("id", user.id);
      if (err) throw err;
      setStoredPreferences(merged);
      setDailyLimit(limitValue === null ? "" : String(limitValue));
      setSuccess("Your preferences have been saved.");
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <SettingsPageHeader
        title="Action settings"
        subtitle="Notifications, your daily transfer limit and appearance."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your preferences…" />
      ) : (
        <form onSubmit={handleSubmit}>
          <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Notifications
            </h2>
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {TOGGLES.map((toggle) => {
                const checked = preferences[toggle.key];
                return (
                  <li
                    key={toggle.key}
                    className="flex items-center justify-between gap-4 py-4"
                  >
                    <div className="min-w-0">
                      <p
                        id={`toggle-label-${toggle.key}`}
                        className="font-bold text-slate-900 dark:text-slate-100"
                      >
                        {toggle.title}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                        {toggle.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={checked}
                      aria-labelledby={`toggle-label-${toggle.key}`}
                      onClick={() =>
                        setPreferences((prev) => ({
                          ...prev,
                          [toggle.key]: !prev[toggle.key],
                        }))
                      }
                      className={`relative h-8 w-14 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 ${
                        checked
                          ? "nova-gradient"
                          : "bg-slate-200 dark:bg-slate-700"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                          checked ? "left-7" : "left-1"
                        }`}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Daily transfer limit
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Set a personal cap on how much you can send in one day. Leave
              it blank if you do not want a personal limit.
            </p>
            <div className="mt-5 max-w-sm">
              <label htmlFor="daily-limit" className={labelClass}>
                Limit in USD
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 font-bold text-slate-400 dark:text-slate-500"
                >
                  $
                </span>
                <input
                  id="daily-limit"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                  placeholder="e.g. 5000"
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              You are using {dark ? "dark" : "light"} mode. Your choice is
              saved on this device and applies straight away.
            </p>
            <button
              type="button"
              onClick={toggleTheme}
              aria-pressed={dark}
              className={`${secondaryButtonClass} mt-4 w-full sm:w-auto`}
            >
              {dark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
              Switch to {dark ? "light" : "dark"} mode
            </button>
          </section>

          <button
            type="submit"
            disabled={saving}
            className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
          >
            {saving && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            {saving ? "Saving…" : "Save preferences"}
          </button>
        </form>
      )}
    </div>
  );
}
