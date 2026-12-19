import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { requireSupabase } from "../lib/supabase";
import {
  ErrorBanner,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../components/banking";
import { SettingsPageHeader, dbErrorMessage } from "./SettingsIndex";

export default function ChangePassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setSuccess(null);
    if (password.length < 8) {
      setError("Your new password must be at least 8 characters long.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match. Check them and try again.");
      return;
    }
    setSaving(true);
    try {
      const supabase = requireSupabase();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setError(
          "Your session has expired. Sign in again, then come back here to change your password.",
        );
        return;
      }
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      setPassword("");
      setConfirm("");
      setSuccess(
        "Your password has been changed. You stay signed in on this device, and your new password applies the next time you sign in.",
      );
    } catch (err) {
      const message = dbErrorMessage(err);
      const lower = message.toLowerCase();
      if (
        lower.includes("session") ||
        lower.includes("not authenticated") ||
        lower.includes("auth session missing")
      ) {
        setError(
          "Your session has expired. Sign in again, then come back here to change your password.",
        );
      } else if (lower.includes("same") && lower.includes("password")) {
        setError("Your new password must be different from your current one.");
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <SettingsPageHeader
        title="Change password"
        subtitle="Update the password you use to sign in to Nova Bank."
      />

      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="new-password" className={labelClass}>
              New password
            </label>
            <div className="relative">
              <input
                id="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className={`${inputClass} pr-14`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide passwords" : "Show passwords"}
                aria-pressed={showPassword}
                className="absolute top-1/2 right-1.5 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Use at least 8 characters. A mix of letters, numbers and symbols
              is strongest, and avoid reusing a password from another site.
            </p>
          </div>
          <div>
            <label htmlFor="confirm-password" className={labelClass}>
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="Type it again"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            {saving ? "Updating…" : "Change password"}
          </button>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            You will stay signed in on this device after changing your
            password. To sign out everywhere else, use Security settings.
          </p>
        </form>
      </section>
    </div>
  );
}
