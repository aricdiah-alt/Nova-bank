import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import {
  ErrorBanner,
  LoadingCard,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../components/banking";
import { SettingsPageHeader, dbErrorMessage } from "./SettingsIndex";

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  preferences: Record<string, unknown> | null;
}

const AVATAR_COLOURS: { id: string; label: string; className: string }[] = [
  {
    id: "violet-teal",
    label: "Violet to teal",
    className: "bg-gradient-to-br from-violet-600 to-teal-500",
  },
  {
    id: "navy-gold",
    label: "Navy to gold",
    className: "bg-gradient-to-br from-slate-900 to-amber-500",
  },
  {
    id: "violet-pink",
    label: "Violet to pink",
    className: "bg-gradient-to-br from-violet-600 to-pink-500",
  },
  {
    id: "teal-emerald",
    label: "Teal to emerald",
    className: "bg-gradient-to-br from-teal-600 to-emerald-400",
  },
  {
    id: "indigo-sky",
    label: "Indigo to sky",
    className: "bg-gradient-to-br from-indigo-600 to-sky-400",
  },
  {
    id: "amber-rose",
    label: "Amber to rose",
    className: "bg-gradient-to-br from-amber-500 to-rose-500",
  },
];

function initialsFor(name: string, email: string): string {
  const source = name.trim() || email;
  const initials = source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return initials || "N";
}

export default function ProfileSettings() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarColour, setAvatarColour] = useState(AVATAR_COLOURS[0].id);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("profiles")
        .select("id, email, full_name, phone, preferences")
        .eq("id", user.id)
        .maybeSingle();
      if (err) throw err;
      const row = (data as ProfileRow | null) ?? null;
      setProfile(row);
      setFullName(
        row?.full_name ??
          (user.user_metadata?.full_name as string | undefined) ??
          "",
      );
      setPhone(row?.phone ?? "");
      const savedColour = row?.preferences?.avatar_color;
      if (
        typeof savedColour === "string" &&
        AVATAR_COLOURS.some((colour) => colour.id === savedColour)
      ) {
        setAvatarColour(savedColour);
      } else {
        try {
          const local = localStorage.getItem("nova-bank-avatar-color");
          if (local && AVATAR_COLOURS.some((colour) => colour.id === local)) {
            setAvatarColour(local);
          }
        } catch {
          // Storage unavailable; the default colour applies.
        }
      }
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const email = profile?.email ?? user?.email ?? "";
  const selectedColour =
    AVATAR_COLOURS.find((colour) => colour.id === avatarColour) ??
    AVATAR_COLOURS[0];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || saving) return;
    const name = fullName.trim();
    if (name.length < 2) {
      setError("Enter your full name.");
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !/^[+\d][\d\s()-]{5,19}$/.test(trimmedPhone)) {
      setError("Enter a valid phone number, or leave it blank.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const preferences = {
        ...(profile?.preferences ?? {}),
        avatar_color: avatarColour,
      };
      const { error: err } = await requireSupabase()
        .from("profiles")
        .update({
          full_name: name,
          phone: trimmedPhone || null,
          preferences,
        })
        .eq("id", user.id);
      if (err) throw err;
      setProfile((prev) =>
        prev
          ? { ...prev, full_name: name, phone: trimmedPhone || null, preferences }
          : prev,
      );
      try {
        localStorage.setItem("nova-bank-avatar-color", avatarColour);
      } catch {
        // Storage unavailable; the saved preference still applies.
      }
      setSuccess("Your profile has been updated.");
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <SettingsPageHeader
        title="Profile settings"
        subtitle="Your name, phone number and avatar colour."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your profile…" />
      ) : (
        <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center gap-4">
            <span
              aria-hidden="true"
              className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xl font-extrabold text-white shadow-lg ${selectedColour.className}`}
            >
              {initialsFor(fullName, email)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-bold text-slate-900 dark:text-slate-100">
                {fullName.trim() || "Your name"}
              </p>
              <p className="flex items-center gap-1.5 truncate text-sm text-slate-500 dark:text-slate-400">
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{email}</span>
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label htmlFor="profile-name" className={labelClass}>
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                autoComplete="name"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. John Adeyemi"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="profile-email" className={labelClass}>
                Email address
              </label>
              <input
                id="profile-email"
                type="email"
                readOnly
                aria-readonly="true"
                value={email}
                className={`${inputClass} bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400`}
              />
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Your email is used to sign in and cannot be changed here.
                Contact support if you need to update it.
              </p>
            </div>
            <div>
              <label htmlFor="profile-phone" className={labelClass}>
                Phone number{" "}
                <span className="font-semibold text-slate-400 dark:text-slate-500">
                  (optional)
                </span>
              </label>
              <input
                id="profile-phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +234 801 234 5678"
                className={inputClass}
              />
            </div>

            <fieldset>
              <legend className={labelClass}>Avatar colour</legend>
              <div className="flex flex-wrap gap-3">
                {AVATAR_COLOURS.map((colour) => {
                  const selected = colour.id === avatarColour;
                  return (
                    <button
                      key={colour.id}
                      type="button"
                      aria-pressed={selected}
                      aria-label={colour.label}
                      title={colour.label}
                      onClick={() => setAvatarColour(colour.id)}
                      className={`flex h-11 w-11 items-center justify-center rounded-full text-white shadow transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 ${colour.className} ${
                        selected
                          ? "ring-2 ring-violet-600 ring-offset-2 dark:ring-offset-slate-900"
                          : "hover:opacity-90"
                      }`}
                    >
                      {selected && (
                        <Check className="h-5 w-5" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Your avatar colour applies where your initials are shown.
              </p>
            </fieldset>

            <button
              type="submit"
              disabled={saving}
              className={`${primaryButtonClass} w-full sm:w-auto`}
            >
              {saving && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {saving ? "Saving…" : "Save changes"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
