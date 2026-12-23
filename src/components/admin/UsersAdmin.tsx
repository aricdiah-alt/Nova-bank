import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { createClient } from "@supabase/supabase-js";
import { ChevronRight, Loader2, UserPlus } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import UserAvatar from "../UserAvatar";
import { Pagination, usePagination } from "../Pagination";
import { useAuth } from "../../lib/auth";
import { formatTxDate } from "../../lib/banking";
import { formatUsd } from "../../lib/format";
import {
  requireSupabase,
  supabasePublishableKey,
  supabaseUrl,
} from "../../lib/supabase";
import type { Account, Profile, UserRole } from "../../lib/types";
import {
  AdminSectionHeader,
  CountBadge,
  SearchBox,
  cardClass,
  smallPrimaryButtonClass,
} from "./shared";
import {
  StatusPill,
  avatarColour,
  statusOf,
  userErrorMessage,
} from "./UserDetailPanel";

type StatusFilter =
  | "all"
  | "active"
  | "frozen"
  | "suspended"
  | "transfers-off"
  | "admins";

/**
 * Admin users list: create a user, search and filter. Tapping a user
 * opens their dedicated page at /admin/users/:userId with every detail
 * and action for that account. Mobile first: cards stack in one column,
 * name and email wrap, balance and badges sit below, tap target is the
 * whole card.
 */
export default function UsersAdmin() {
  const { user: adminUser } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      const [profilesRes, rolesRes, accountsRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("*").order("created_at"),
        supabase.from("accounts").select("*").order("created_at"),
      ]);
      const firstError = [
        profilesRes.error,
        rolesRes.error,
        accountsRes.error,
      ].find(Boolean);
      if (firstError) throw firstError;
      setProfiles((profilesRes.data as Profile[] | null) ?? []);
      setRoles((rolesRes.data as UserRole[] | null) ?? []);
      setAccounts((accountsRes.data as Account[] | null) ?? []);
    } catch (err) {
      setLoadError(userErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const adminIds = useMemo(
    () =>
      new Set(
        roles.filter((role) => role.role === "admin").map((role) => role.user_id),
      ),
    [roles],
  );

  const filtered = profiles.filter((profile) => {
    const term = search.trim().toLowerCase();
    const matchesSearch =
      !term ||
      (profile.full_name ?? "").toLowerCase().includes(term) ||
      profile.email.toLowerCase().includes(term) ||
      (profile.phone ?? "").toLowerCase().includes(term);
    if (!matchesSearch) return false;
    switch (filter) {
      case "active":
      case "frozen":
      case "suspended":
        return statusOf(profile) === filter;
      case "transfers-off":
        return profile.transfers_enabled === false;
      case "admins":
        return adminIds.has(profile.id);
      default:
        return true;
    }
  });

  const usersPagination = usePagination(filtered, 10, `${search}|${filter}`);

  async function createUser() {
    const name = createName.trim();
    const email = createEmail.trim().toLowerCase();
    if (!name) return setCreateError("Enter the user full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return setCreateError("Enter a valid email address.");
    }
    if (createPassword.length < 8) {
      return setCreateError(
        "Set a temporary password of at least 8 characters.",
      );
    }
    if (!supabaseUrl || !supabasePublishableKey) {
      return setCreateError("Supabase is not configured yet.");
    }
    setCreateBusy(true);
    setCreateError(null);
    setSuccess(null);
    try {
      // A separate client with no saved session, so creating the user
      // never signs the admin out or replaces the admin session. The
      // sign-up trigger creates the profile, accounts and welcome bonus.
      const secondary = createClient(supabaseUrl, supabasePublishableKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const { data, error: signUpError } = await secondary.auth.signUp({
        email,
        password: createPassword,
        options: {
          data: { full_name: name },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (signUpError) throw signUpError;
      // Supabase returns a user with no identities when the email is
      // already registered and confirmation is enabled.
      if (data.user && (data.user.identities?.length ?? 0) === 0) {
        throw new Error("A user with this email already exists.");
      }
      if (data.user && createPhone.trim()) {
        // Best effort: the profile row may need the admin update policy.
        await requireSupabase()
          .from("profiles")
          .update({ phone: createPhone.trim() })
          .eq("id", data.user.id);
      }
      await secondary.auth.signOut().catch(() => undefined);
      setCreateName("");
      setCreateEmail("");
      setCreatePhone("");
      setCreatePassword("");
      setShowCreate(false);
      setSuccess(
        data.session
          ? `User ${name} created. They can sign in with ${email} and the temporary password.`
          : `User ${name} created. A confirmation email was sent to ${email}; they must confirm it before signing in with the temporary password.`,
      );
      await load();
    } catch (err) {
      setCreateError(userErrorMessage(err));
    } finally {
      setCreateBusy(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      <AdminSectionHeader
        title="Users"
        subtitle="Create users, then tap any user to open their page with every detail and control for that account: freeze or suspend, transfer switch, balances, wallets, cards, loans and delete."
      >
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <CountBadge>{profiles.length} users</CountBadge>
          <button
            type="button"
            onClick={() => setShowCreate((current) => !current)}
            aria-expanded={showCreate}
            className={`${smallPrimaryButtonClass} flex-1 sm:flex-none`}
          >
            <UserPlus className="h-4 w-4 shrink-0" /> Create user
          </button>
        </div>
      </AdminSectionHeader>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {loadError && (
        <ErrorBanner message={loadError} onRetry={() => void load()} />
      )}

      {showCreate && (
        <form
          className={`${cardClass} min-w-0`}
          onSubmit={(event) => {
            event.preventDefault();
            void createUser();
          }}
        >
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Create a new user
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Their profile, checking and savings accounts and welcome bonus
            are created automatically. If email confirmation is on in
            Supabase, they must confirm the email we send before signing
            in with the temporary password.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor="create-user-name" className={labelClass}>
                Full name
              </label>
              <input
                id="create-user-name"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                placeholder="Jane Customer"
                autoComplete="off"
                className={inputClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="create-user-email" className={labelClass}>
                Email address
              </label>
              <input
                id="create-user-email"
                type="email"
                value={createEmail}
                onChange={(event) => setCreateEmail(event.target.value)}
                placeholder="customer@example.com"
                autoComplete="off"
                className={inputClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="create-user-phone" className={labelClass}>
                Phone (optional)
              </label>
              <input
                id="create-user-phone"
                type="tel"
                value={createPhone}
                onChange={(event) => setCreatePhone(event.target.value)}
                placeholder="+234 ..."
                autoComplete="off"
                className={inputClass}
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="create-user-password" className={labelClass}>
                Temporary password
              </label>
              <input
                id="create-user-password"
                type="text"
                value={createPassword}
                onChange={(event) => setCreatePassword(event.target.value)}
                placeholder="At least 8 characters"
                autoComplete="off"
                className={inputClass}
              />
            </div>
          </div>
          {createError && (
            <p
              role="alert"
              className="mt-4 text-sm font-semibold break-words text-rose-700 dark:text-rose-300"
            >
              {createError}
            </p>
          )}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap [&>button]:w-full sm:[&>button]:w-auto">
            <button
              type="submit"
              disabled={createBusy}
              className={primaryButtonClass}
            >
              {createBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              Create user
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="flex min-w-0 flex-col gap-3 sm:flex-row">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search by name, email or phone"
          label="Search users"
        />
        <label className="sr-only" htmlFor="admin-user-filter">
          Filter users
        </label>
        <select
          id="admin-user-filter"
          value={filter}
          onChange={(event) => setFilter(event.target.value as StatusFilter)}
          className="min-h-12 w-full min-w-0 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-700 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <option value="all">All users</option>
          <option value="active">Active</option>
          <option value="frozen">Frozen</option>
          <option value="suspended">Suspended</option>
          <option value="transfers-off">Transfers off</option>
          <option value="admins">Admins</option>
        </select>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-8 dark:border-slate-700 dark:bg-slate-900">
          <p className="font-extrabold text-slate-900 dark:text-slate-100">
            No users found
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Try a different search or filter, or create a new user above.
          </p>
        </div>
      ) : (
        <div ref={usersPagination.listRef} className="scroll-mt-24">
        <ul className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          {usersPagination.pageItems.map((profile) => {
            const balance = accounts
              .filter((account) => account.user_id === profile.id)
              .reduce((sum, account) => sum + Number(account.balance), 0);
            const transfersOn = profile.transfers_enabled !== false;
            const displayName = profile.full_name?.trim() || profile.email;
            return (
              <li key={profile.id} className="min-w-0">
                <Link
                  to={`/admin/users/${profile.id}`}
                  aria-label={`Open ${displayName} account page`}
                  className="block min-h-11 w-full min-w-0 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-violet-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
                >
                  <span className="flex min-w-0 items-start gap-3">
                    <UserAvatar
                      url={profile.avatar_url}
                      name={profile.full_name}
                      email={profile.email}
                      colourId={avatarColour(profile)}
                      className="h-11 w-11 shrink-0"
                      textClassName="text-sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-extrabold break-words text-slate-900 dark:text-slate-100">
                        {displayName}
                      </span>
                      <span className="block text-sm break-all text-slate-500 dark:text-slate-400">
                        {profile.email}
                      </span>
                      {profile.phone && (
                        <span className="block text-sm break-all text-slate-500 dark:text-slate-400">
                          {profile.phone}
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      className="mt-1 h-5 w-5 shrink-0 text-slate-400 dark:text-slate-500"
                      aria-hidden
                    />
                  </span>
                  <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <span className="font-extrabold break-all text-slate-900 dark:text-slate-100">
                      {formatUsd(balance)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Joined {formatTxDate(profile.created_at)}
                    </span>
                  </span>
                  <span className="mt-3 flex flex-wrap gap-2">
                    <StatusPill status={statusOf(profile)} />
                    {adminIds.has(profile.id) && (
                      <span className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-violet-700 uppercase dark:bg-violet-900 dark:text-violet-300">
                        Admin
                      </span>
                    )}
                    {!transfersOn && (
                      <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-amber-700 uppercase dark:bg-amber-950 dark:text-amber-300">
                        Transfers off
                      </span>
                    )}
                    {profile.id === adminUser?.id && (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-slate-600 uppercase dark:bg-slate-800 dark:text-slate-300">
                        You
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <Pagination page={usersPagination.page} totalPages={usersPagination.totalPages} onPageChange={usersPagination.setPage} label="Users" />
        </div>
      )}
    </div>
  );
}
