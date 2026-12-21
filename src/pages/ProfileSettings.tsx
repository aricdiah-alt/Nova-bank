import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { Camera, Check, Loader2, Mail, Trash2, Upload } from "lucide-react";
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
import UserAvatar from "../components/UserAvatar";
import { AVATAR_COLOURS, isAvatarColourId } from "../lib/avatar";

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url?: string | null;
  phone: string | null;
  preferences: Record<string, unknown> | null;
}

const MAX_ORIGINAL_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE = 256;

/**
 * Centre-crop the chosen image to a square and shrink it to 256x256 so
 * uploads are small and display crisply in every circular avatar.
 */
async function resizeToAvatar(file: File): Promise<{ blob: Blob; ext: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("That image could not be read."));
      img.src = objectUrl;
    });
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error("That image could not be read.");
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is not available here.");
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      AVATAR_SIZE,
      AVATAR_SIZE,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.85),
    );
    if (blob && blob.type === "image/webp") return { blob, ext: "webp" };
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!jpeg) throw new Error("That image could not be processed.");
    return { blob: jpeg, ext: "jpg" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function isSetupError(err: unknown): boolean {
  const record =
    typeof err === "object" && err !== null
      ? (err as { message?: unknown; code?: unknown })
      : null;
  const message =
    err instanceof Error
      ? err.message
      : record && typeof record.message === "string"
        ? record.message
        : "";
  const lower = message.toLowerCase();
  return (
    lower.includes("bucket not found") ||
    lower.includes("avatar_url") ||
    lower.includes("schema cache") ||
    lower.includes("does not exist")
  );
}

const SETUP_MESSAGE =
  "Profile pictures are being set up on Nova Bank. Please try again soon.";

export default function ProfileSettings() {
  const { user, setAvatarState } = useAuth();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [avatarColour, setAvatarColour] = useState(AVATAR_COLOURS[0].id);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      let { data, error: err } = await requireSupabase()
        .from("profiles")
        .select("id, email, full_name, avatar_url, phone, preferences")
        .eq("id", user.id)
        .maybeSingle();
      if (err && isSetupError(err)) {
        // Phase 11 SQL has not run yet; load without the picture column.
        const fallback = await requireSupabase()
          .from("profiles")
          .select("id, email, full_name, phone, preferences")
          .eq("id", user.id)
          .maybeSingle();
        data = fallback.data as typeof data;
        err = fallback.error;
      }
      if (err) throw err;
      const row = (data as ProfileRow | null) ?? null;
      setAvatarUrl(row?.avatar_url ?? null);
      setProfile(row);
      setFullName(
        row?.full_name ??
          (user.user_metadata?.full_name as string | undefined) ??
          "",
      );
      setPhone(row?.phone ?? "");
      const savedColour = row?.preferences?.avatar_color;
      if (isAvatarColourId(savedColour)) {
        setAvatarColour(savedColour);
      } else {
        try {
          const local = localStorage.getItem("nova-bank-avatar-color");
          if (isAvatarColourId(local)) {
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
      setAvatarState(avatarUrl, avatarColour);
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

  async function handlePictureChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user || uploading) return;
    setError(null);
    setSuccess(null);
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file, for example a JPG or PNG photo.");
      return;
    }
    if (file.size > MAX_ORIGINAL_BYTES) {
      setError("That image is larger than 5 MB. Choose a smaller photo.");
      return;
    }
    setUploading(true);
    try {
      const { blob, ext } = await resizeToAvatar(file);
      const supabase = requireSupabase();
      const path = `${user.id}/avatar.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, blob, {
          upsert: true,
          contentType: blob.type,
          cacheControl: "3600",
        });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage
        .from("avatars")
        .getPublicUrl(path);
      // Cache-busting version so the new picture shows immediately
      // everywhere, even though the storage path stays the same.
      const publicUrl = `${publicData.publicUrl}?v=${Date.now()}`;
      const { error: saveError } = await supabase
        .from("profiles")
        .update({ avatar_url: publicUrl })
        .eq("id", user.id);
      if (saveError) throw saveError;
      setAvatarUrl(publicUrl);
      setProfile((prev) =>
        prev ? { ...prev, avatar_url: publicUrl } : prev,
      );
      setAvatarState(publicUrl, avatarColour);
      setSuccess(
        "Your profile picture has been updated. It now shows on your dashboard.",
      );
    } catch (err) {
      setError(isSetupError(err) ? SETUP_MESSAGE : dbErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function handleRemovePicture() {
    if (!user || removing || !avatarUrl) return;
    setRemoving(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      // Best effort file cleanup; clearing the profile URL is what
      // removes the picture from the app.
      await supabase.storage
        .from("avatars")
        .remove([`${user.id}/avatar.webp`, `${user.id}/avatar.jpg`]);
      const { error: saveError } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", user.id);
      if (saveError) throw saveError;
      setAvatarUrl(null);
      setProfile((prev) => (prev ? { ...prev, avatar_url: null } : prev));
      setAvatarState(null, avatarColour);
      setSuccess("Your profile picture has been removed.");
    } catch (err) {
      setError(isSetupError(err) ? SETUP_MESSAGE : dbErrorMessage(err));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div>
      <SettingsPageHeader
        title="Profile settings"
        subtitle="Your profile picture, name, phone number and avatar colour."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your profile…" />
      ) : (
        <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || removing}
              aria-label={
                avatarUrl
                  ? "Change your profile picture"
                  : "Upload your profile picture"
              }
              className="group relative shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:opacity-70"
            >
              <UserAvatar
                url={avatarUrl}
                name={fullName}
                email={email}
                colourId={avatarColour}
                className="h-20 w-20 ring-2 ring-white dark:ring-slate-900"
                textClassName="text-2xl"
              />
              <span
                aria-hidden="true"
                className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-orange-500 text-white shadow dark:border-slate-900"
              >
                {uploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Choose a profile picture"
              className="sr-only"
              onChange={handlePictureChange}
            />
            <div className="min-w-0">
              <p className="truncate font-bold text-slate-900 dark:text-slate-100">
                {fullName.trim() || "Your name"}
              </p>
              <p className="flex items-center gap-1.5 truncate text-sm text-slate-500 dark:text-slate-400">
                <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{email}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || removing}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-orange-500 px-4 py-2 text-sm font-bold text-white shadow transition hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:opacity-60"
                >
                  {uploading ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  )}
                  {uploading
                    ? "Uploading…"
                    : avatarUrl
                      ? "Change picture"
                      : "Upload profile picture"}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={() => void handleRemovePicture()}
                    disabled={uploading || removing}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:opacity-60 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {removing ? (
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    {removing ? "Removing…" : "Remove"}
                  </button>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Tap the circle or the button to add a photo. It will show
                on your dashboard. Square images work best, up to 5 MB.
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
                Your avatar colour is the background behind your initials until you upload a picture.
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
