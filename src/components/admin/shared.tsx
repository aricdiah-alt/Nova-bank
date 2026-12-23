import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Loader2, Search } from "lucide-react";
import { inputClass, labelClass } from "../banking";
import { requireSupabase } from "../../lib/supabase";

/**
 * Shared building blocks for the admin sections under
 * src/components/admin/. Each section loads its own data and profiles,
 * so these helpers stay small: a header, search box, status filter and
 * pill, an inline confirmation for money or destructive actions, and
 * the profiles lookup used to show customer names.
 */

export interface ProfileLite {
  id: string;
  email: string;
  full_name: string | null;
}

export const cardClass =
  "rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900";

export const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800";

export const smallPrimaryButtonClass =
  "nova-gradient inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50";

export const smallDangerButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:border-red-200 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900 dark:hover:text-red-400";

export const smallDangerFilledButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-red-600 px-4 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Load every profile (id, email, full_name) once so admin sections can
 * show a customer name instead of a raw user id. Failures are silent:
 * sections still render with a short id fallback, and their own query
 * error banner explains any real problem.
 */
export function useProfiles(): {
  profileMap: Map<string, ProfileLite>;
  profileList: ProfileLite[];
  /** Alias of profileList. */
  profiles: ProfileLite[];
  loading: boolean;
  error: string | null;
} {
  const [profileList, setProfileList] = useState<ProfileLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const supabase = requireSupabase();
        const { data, error: queryError } = await supabase
          .from("profiles")
          .select("id, email, full_name");
        if (queryError) throw queryError;
        if (!cancelled) {
          setProfileList((data as ProfileLite[] | null) ?? []);
        }
      } catch (err) {
        // Sections still render with a short fallback name; expose the
        // error for sections that want to show it.
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load customer profiles.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const profileMap = useMemo(
    () => new Map(profileList.map((profile) => [profile.id, profile])),
    [profileList],
  );

  return { profileMap, profileList, profiles: profileList, loading, error };
}

export type CustomerLike =
  | { email: string; full_name?: string | null }
  | null
  | undefined;

/** "Full Name (email)", or just the email, or a placeholder. */
export function customerLabel(profile: CustomerLike): string {
  if (!profile) return "Unknown customer";
  const name = profile.full_name?.trim();
  return name ? `${name} (${profile.email})` : profile.email;
}

/** Name first, email second, for card headings. */
export function customerName(profile: CustomerLike): string {
  if (!profile) return "Unknown customer";
  return profile.full_name?.trim() || profile.email;
}

const SETUP_HINTS = [
  "does not exist",
  "schema cache",
  "could not find the function",
  "could not find the table",
  "relation",
  "pgrst202",
  "pgrst205",
  "42p01",
  "42883",
];

/**
 * Turn a query or RPC error into a banner message. When the table or
 * function behind a section is missing, point at the phase 15 SQL file
 * instead of showing a raw Postgres error.
 */
export function setupErrorMessage(err: unknown, fallback = ""): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  const lower = message.toLowerCase();
  if (SETUP_HINTS.some((hint) => lower.includes(hint))) {
    return "This section is not set up yet. Run db/phase15-admin-controls.sql in Supabase, then refresh this page.";
  }
  return message || fallback;
}

export function AdminSectionHeader({
  title,
  subtitle,
  description,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Alias of subtitle. */
  description?: string;
  children?: ReactNode;
}) {
  const text = subtitle ?? description;
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
          {title}
        </h2>
        {text && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {text}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

export function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
      {children}
    </span>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
}) {
  const generatedId = useId();
  const id = label ?? generatedId;
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">
        {label ?? placeholder}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className={`${inputClass} min-h-11 pl-11`}
        />
      </div>
    </div>
  );
}

export interface FilterOption {
  value: string;
  label: string;
}

export function StatusFilter({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  label?: string;
}) {
  const generatedId = useId();
  const id = label ?? generatedId;
  return (
    <div className="shrink-0">
      <label htmlFor={id} className="sr-only">
        {label ?? "Filter by status"}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 rounded-full border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  active:
    "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  inactive:
    "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  completed:
    "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  cancelled:
    "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  closed:
    "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  refunded:
    "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  pending:
    "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  pending_payment:
    "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  open: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
  in_progress:
    "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
  resolved:
    "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  approved:
    "bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300",
  rejected:
    "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
};

export function StatusPill({ status }: { status: string }) {
  const key = status.toLowerCase();
  const style =
    STATUS_STYLES[key] ??
    "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300";
  const label = key.replace(/_/g, " ");
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold capitalize ${style}`}
    >
      {label}
    </span>
  );
}

/**
 * Inline confirmation shown in place of the action buttons before any
 * money movement or destructive change. The message must say exactly
 * what will happen.
 */
export function ConfirmInline({
  message,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="w-full rounded-2xl bg-amber-50 p-4 dark:bg-amber-500/10">
      <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
        {message}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={danger ? smallDangerFilledButtonClass : smallPrimaryButtonClass}
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={smallButtonClass}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <div className={`${cardClass} mt-4 text-center`}>
      <p className="font-bold text-slate-900 dark:text-white">{title}</p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {body}
      </p>
    </div>
  );
}

/** One label and value pair inside an admin card. */
export function DetailField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        {label}
      </p>
      <div className="mt-0.5 break-words text-sm font-semibold text-slate-800 dark:text-slate-200">
        {children}
      </div>
    </div>
  );
}

export { inputClass, labelClass };
