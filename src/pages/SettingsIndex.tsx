import { Link } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  ChevronRight,
  KeyRound,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "../components/banking";

/**
 * Shared header for settings subpages: a back link to the settings
 * index above the standard page header.
 */
export function SettingsPageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <Link
        to="/app/settings"
        className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to settings
      </Link>
      <PageHeader title={title} subtitle={subtitle} />
    </div>
  );
}

/**
 * Turn a Supabase error into a friendly message. Missing tables or
 * columns (a database update that has not run yet) get a calm,
 * non-technical explanation instead of the raw Postgres message.
 */
export function dbErrorMessage(err: unknown): string {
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
  const code = record && typeof record.code === "string" ? record.code : "";
  const lower = message.toLowerCase();
  const missingSchema =
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("could not find the table") ||
    lower.includes("could not find the") ||
    (lower.includes("relation") && lower.includes("not exist"));
  if (missingSchema) {
    return "This feature needs a database update before it can be used. Please try again later or contact support if it keeps happening.";
  }
  if (lower.includes("permission denied") || code === "42501") {
    return "You do not have permission to do that. Sign in again and try once more.";
  }
  return message || "Something went wrong. Please try again.";
}

interface SettingsLink {
  to: string;
  title: string;
  description: string;
  icon: LucideIcon;
  iconClass: string;
}

const SETTINGS_LINKS: SettingsLink[] = [
  {
    to: "/app/settings/profile",
    title: "Profile settings",
    description: "Your profile picture, name, phone number and avatar colour.",
    icon: UserRound,
    iconClass: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300",
  },
  {
    to: "/app/settings/password",
    title: "Change password",
    description: "Update the password you use to sign in.",
    icon: KeyRound,
    iconClass: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  },
  {
    to: "/app/settings/security",
    title: "Security settings",
    description: "Transaction PIN, active sessions and safety tips.",
    icon: ShieldCheck,
    iconClass: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300",
  },
  {
    to: "/app/settings/id-verification",
    title: "ID Verification",
    description: "Verify your identity with a government ID.",
    icon: BadgeCheck,
    iconClass: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  },
  {
    to: "/app/settings/actions",
    title: "Action settings",
    description: "Notifications, transfer limit and appearance.",
    icon: SlidersHorizontal,
    iconClass: "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300",
  },
  {
    to: "/app/settings/notifications",
    title: "Notifications",
    description: "Updates about your accounts, transfers and loans.",
    icon: Bell,
    iconClass: "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300",
  },
];

export default function SettingsIndex() {
  return (
    <div>
      <PageHeader
        title="Settings"
        subtitle="Manage your profile, security and preferences."
      />

      <section className="mt-7 overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {SETTINGS_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="flex min-h-11 items-center gap-3 px-4 py-4 transition hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet-600 sm:px-6"
                >
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${item.iconClass}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">
                      {item.description}
                    </span>
                  </span>
                  <ChevronRight
                    className="h-5 w-5 shrink-0 text-slate-400 dark:text-slate-500"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
        Need a hand with anything here?{" "}
        <Link
          to="/app/support"
          className="font-bold text-violet-700 dark:text-violet-300 hover:underline"
        >
          Visit Support
        </Link>
        .
      </p>
    </div>
  );
}
