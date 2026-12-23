import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import {
  Ban,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Snowflake,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import UserAvatar from "../UserAvatar";
import { useAuth } from "../../lib/auth";
import { accountLabel, formatTxDate, parseAmount } from "../../lib/banking";
import { formatUsd } from "../../lib/format";
import {
  requireSupabase,
  supabasePublishableKey,
  supabaseUrl,
} from "../../lib/supabase";
import type {
  Account,
  BankCard,
  Beneficiary,
  Loan,
  Profile,
  Transaction,
  UserAccountStatus,
  UserRole,
} from "../../lib/types";
import {
  AdminSectionHeader,
  CountBadge,
  SearchBox,
  cardClass,
  smallButtonClass,
  smallDangerButtonClass,
  smallDangerFilledButtonClass,
  smallPrimaryButtonClass,
} from "./shared";

type StatusFilter =
  | "all"
  | "active"
  | "frozen"
  | "suspended"
  | "transfers-off"
  | "admins";

interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the admin must type this exact text to enable confirm. */
  typeToConfirm?: string;
  action: () => Promise<void>;
}

function userErrorMessage(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("could not find the function") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst202") ||
    lower.includes("account_status") ||
    lower.includes("transfers_enabled")
  ) {
    return "User management is not switched on yet. Run db/phase16-user-management.sql in the Supabase SQL Editor, then refresh this page.";
  }
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return "A user with this email already exists.";
  }
  if (lower.includes("password")) {
    return "The temporary password is too weak. Use at least 8 characters with letters and numbers.";
  }
  return message;
}

function statusOf(profile: Profile): UserAccountStatus {
  return profile.account_status === "frozen" ||
    profile.account_status === "suspended"
    ? profile.account_status
    : "active";
}

function StatusPill({ status }: { status: UserAccountStatus }) {
  const classes =
    status === "active"
      ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
      : status === "frozen"
        ? "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
        : "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${classes}`}
    >
      {status}
    </span>
  );
}

function avatarColour(profile: Profile): string | null {
  const colour = profile.preferences?.avatar_color;
  return typeof colour === "string" ? colour : null;
}

/**
 * Full admin user management: create, edit, freeze, suspend, activate,
 * transfer on/off switch, admin role, password reset, balance adjust
 * and delete. Actions run through Phase 16 RPCs; before that SQL runs
 * the list still loads and actions show a setup message.
 */
export default function UsersAdmin() {
  const { user: adminUser } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [roles, setRoles] = useState<UserRole[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cards, setCards] = useState<BankCard[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [recentTx, setRecentTx] = useState<Transaction[]>([]);

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createPhone, setCreatePhone] = useState("");
  const [createPassword, setCreatePassword] = useState("");
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [adjustAccountId, setAdjustAccountId] = useState<string | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<"credit" | "debit">(
    "credit",
  );
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      const [profilesRes, rolesRes, accountsRes, cardsRes, loansRes] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("*")
            .order("created_at", { ascending: false }),
          supabase.from("user_roles").select("*").order("created_at"),
          supabase.from("accounts").select("*").order("created_at"),
          supabase.from("cards").select("*").order("created_at"),
          supabase
            .from("loans")
            .select("*")
            .order("created_at", { ascending: false }),
        ]);
      const firstError = [
        profilesRes.error,
        rolesRes.error,
        accountsRes.error,
        cardsRes.error,
        loansRes.error,
      ].find(Boolean);
      if (firstError) throw firstError;
      setProfiles((profilesRes.data as Profile[] | null) ?? []);
      setRoles((rolesRes.data as UserRole[] | null) ?? []);
      setAccounts((accountsRes.data as Account[] | null) ?? []);
      setCards((cardsRes.data as BankCard[] | null) ?? []);
      setLoans((loansRes.data as Loan[] | null) ?? []);
    } catch (err) {
      setLoadError(userErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rolesByUser = useMemo(() => {
    const map = new Map<string, string[]>();
    roles.forEach((role) => {
      const existing = map.get(role.user_id) ?? [];
      existing.push(role.role);
      map.set(role.user_id, existing);
    });
    return map;
  }, [roles]);

  const isAdminUser = useCallback(
    (id: string) => (rolesByUser.get(id) ?? []).includes("admin"),
    [rolesByUser],
  );

  const selected = profiles.find((profile) => profile.id === selectedId);

  useEffect(() => {
    if (!selected) return;
    setEditName(selected.full_name ?? "");
    setEditPhone(selected.phone ?? "");
    setAdjustAccountId(null);
    const supabase = requireSupabase();
    void supabase
      .from("beneficiaries")
      .select("*")
      .eq("user_id", selected.id)
      .order("created_at", { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!queryError) {
          setBeneficiaries((data as Beneficiary[] | null) ?? []);
        }
      });
    void supabase
      .from("transactions")
      .select("*")
      .eq("user_id", selected.id)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data, error: queryError }) => {
        if (!queryError) setRecentTx((data as Transaction[] | null) ?? []);
      });
    // Reload detail lists when a different user is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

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
        return isAdminUser(profile.id);
      default:
        return true;
    }
  });

  async function runAction(
    key: string,
    successMessage: string,
    action: () => Promise<void>,
  ) {
    setBusyKey(key);
    setError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(successMessage);
      await load();
    } catch (err) {
      setError(userErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function callRpc(name: string, args: Record<string, unknown>) {
    const { error: rpcError } = await requireSupabase().rpc(name, args);
    if (rpcError) throw rpcError;
  }

  function ask(next: ConfirmState) {
    setConfirmText("");
    setConfirm(next);
  }

  async function handleConfirm() {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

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
    setError(null);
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

  function askStatus(profile: Profile, next: UserAccountStatus) {
    const name = profile.full_name?.trim() || profile.email;
    const run = () =>
      runAction(
        `status-${profile.id}`,
        next === "active"
          ? `${name} is active again.`
          : `${name} account is now ${next}.`,
        () =>
          callRpc("admin_set_user_status", {
            p_user_id: profile.id,
            p_status: next,
          }),
      );
    if (next === "active") {
      void run();
      return;
    }
    ask({
      title:
        next === "frozen" ? "Freeze this user account?" : "Suspend this user?",
      body:
        next === "frozen"
          ? `${name} will see an account frozen page and cannot use dashboard features until you activate them again.`
          : `${name} will see an account suspended page and cannot use dashboard features until you activate them again.`,
      confirmLabel: next === "frozen" ? "Freeze account" : "Suspend account",
      danger: true,
      action: run,
    });
  }

  function askTransfers(profile: Profile, enabled: boolean) {
    const name = profile.full_name?.trim() || profile.email;
    ask({
      title: enabled ? "Turn transfers on?" : "Turn transfers off?",
      body: enabled
        ? `${name} will be able to make transfers again.`
        : `When ${name} tries a transfer it will fail and they will be told to contact customer support. No money will move.`,
      confirmLabel: enabled ? "Turn transfers on" : "Turn transfers off",
      danger: !enabled,
      action: () =>
        runAction(
          `transfers-${profile.id}`,
          enabled
            ? `Transfers are on for ${name}.`
            : `Transfers are off for ${name}.`,
          () =>
            callRpc("admin_set_transfers_enabled", {
              p_user_id: profile.id,
              p_enabled: enabled,
            }),
        ),
    });
  }

  function askRole(profile: Profile, makeAdmin: boolean) {
    const name = profile.full_name?.trim() || profile.email;
    ask({
      title: makeAdmin ? "Make this user an admin?" : "Remove admin access?",
      body: makeAdmin
        ? `${name} will get full admin access to Nova Bank, including user management.`
        : `${name} will lose admin access and become a normal customer.`,
      confirmLabel: makeAdmin ? "Make admin" : "Remove admin",
      danger: !makeAdmin,
      action: () =>
        runAction(
          `role-${profile.id}`,
          makeAdmin
            ? `${name} is now an admin.`
            : `Admin access removed for ${name}.`,
          () =>
            callRpc("admin_set_user_role", {
              p_user_id: profile.id,
              p_make_admin: makeAdmin,
            }),
        ),
    });
  }

  function askDelete(profile: Profile) {
    const name = profile.full_name?.trim() || profile.email;
    ask({
      title: "Delete this user?",
      body: `This permanently deletes ${name} (${profile.email}) and all of their Nova Bank data: accounts, balances, wallets, cards, loans, transactions and everything else. This cannot be undone. The login record remains in Supabase Auth; delete it there too if it must go completely. Type the user email to confirm.`,
      confirmLabel: "Delete user permanently",
      danger: true,
      typeToConfirm: profile.email,
      action: () =>
        runAction(`delete-${profile.id}`, `${name} has been deleted.`, async () => {
          await callRpc("admin_delete_user", { p_user_id: profile.id });
          setSelectedId(null);
        }),
    });
  }

  async function sendReset(profile: Profile) {
    await runAction(
      `reset-${profile.id}`,
      `Password reset email sent to ${profile.email}.`,
      async () => {
        const { error: resetError } =
          await requireSupabase().auth.resetPasswordForEmail(profile.email, {
            redirectTo: `${window.location.origin}/login`,
          });
        if (resetError) throw resetError;
      },
    );
  }

  async function saveProfile(profile: Profile) {
    if (!editName.trim()) {
      setError("Enter the user full name.");
      return;
    }
    await runAction(
      `edit-${profile.id}`,
      "User profile updated.",
      () =>
        callRpc("admin_update_user_profile", {
          p_user_id: profile.id,
          p_full_name: editName.trim(),
          p_phone: editPhone.trim() || null,
        }),
    );
  }

  function submitAdjust(profile: Profile, account: Account) {
    const amount = parseAmount(adjustAmount);
    const reason = adjustReason.trim();
    if (!amount) {
      setError("Enter a valid amount greater than zero.");
      return;
    }
    if (!reason) {
      setError("Enter a reason. The customer will see it.");
      return;
    }
    const signed = adjustDirection === "credit" ? amount : -amount;
    if (adjustDirection === "debit" && amount > Number(account.balance)) {
      setError("That debit is more than the account balance.");
      return;
    }
    const name = profile.full_name?.trim() || profile.email;
    ask({
      title:
        adjustDirection === "credit"
          ? "Credit this account?"
          : "Debit this account?",
      body: `${adjustDirection === "credit" ? "Add" : "Remove"} ${formatUsd(amount)} ${adjustDirection === "credit" ? "to" : "from"} the ${account.account_type} account of ${name}. Reason: ${reason}`,
      confirmLabel:
        adjustDirection === "credit" ? "Credit account" : "Debit account",
      danger: adjustDirection === "debit",
      action: () =>
        runAction(
          `adjust-${account.id}`,
          "Balance adjusted.",
          async () => {
            await callRpc("admin_adjust_balance", {
              p_account_id: account.id,
              p_amount: signed,
              p_reason: reason,
            });
            setAdjustAccountId(null);
            setAdjustAmount("");
            setAdjustReason("");
          },
        ),
    });
  }

  const selectedAccounts = selected
    ? accounts.filter((account) => account.user_id === selected.id)
    : [];
  const selectedCards = selected
    ? cards.filter((card) => card.user_id === selected.id)
    : [];
  const selectedLoans = selected
    ? loans.filter((loan) => loan.user_id === selected.id)
    : [];

  return (
    <div className="space-y-5">
      <AdminSectionHeader
        title="Users"
        subtitle="Create and manage every Nova Bank user: freeze or suspend accounts, turn transfers on or off, edit details, manage admin access and delete users."
      >
        <div className="flex items-center gap-3">
          <CountBadge>{profiles.length} users</CountBadge>
          <button
            type="button"
            onClick={() => setShowCreate((current) => !current)}
            aria-expanded={showCreate}
            className={smallPrimaryButtonClass}
          >
            <UserPlus className="h-4 w-4" /> Create user
          </button>
        </div>
      </AdminSectionHeader>

      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}
      {loadError && <ErrorBanner message={loadError} onRetry={() => void load()} />}

      {showCreate && (
        <form
          className={cardClass}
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
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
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
            <div>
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
            <div>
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
            <div>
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
            <p role="alert" className="mt-4 text-sm font-semibold text-rose-700 dark:text-rose-300">
              {createError}
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="submit" disabled={createBusy} className={primaryButtonClass}>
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

      <div className="flex flex-col gap-3 sm:flex-row">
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
          className="min-h-12 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-base font-semibold text-slate-700 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 sm:w-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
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
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="font-extrabold text-slate-900 dark:text-slate-100">
            No users found
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Try a different search or filter, or create a new user above.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {filtered.map((profile) => {
            const balance = accounts
              .filter((account) => account.user_id === profile.id)
              .reduce((sum, account) => sum + Number(account.balance), 0);
            const isSelected = selectedId === profile.id;
            const transfersOn = profile.transfers_enabled !== false;
            return (
              <li key={profile.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(isSelected ? null : profile.id)}
                  aria-expanded={isSelected}
                  className={`min-h-11 w-full rounded-3xl border bg-white p-5 text-left shadow-sm transition hover:border-violet-300 dark:bg-slate-900 dark:hover:border-violet-700 ${
                    isSelected
                      ? "border-violet-500 ring-2 ring-violet-200 dark:ring-violet-800"
                      : "border-slate-200 dark:border-slate-800"
                  }`}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        url={profile.avatar_url}
                        name={profile.full_name}
                        email={profile.email}
                        colourId={avatarColour(profile)}
                        className="h-11 w-11"
                        textClassName="text-sm"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-extrabold text-slate-900 dark:text-slate-100">
                          {profile.full_name?.trim() || profile.email}
                        </span>
                        <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
                          {profile.email}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(balance)}
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">
                        Joined {formatTxDate(profile.created_at)}
                      </span>
                    </span>
                  </span>
                  <span className="mt-3 flex flex-wrap gap-2">
                    <StatusPill status={statusOf(profile)} />
                    {isAdminUser(profile.id) && (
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
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {selected && (
        <section className="rounded-3xl border border-violet-200 bg-white p-5 shadow-sm sm:p-6 dark:border-violet-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                url={selected.avatar_url}
                name={selected.full_name}
                email={selected.email}
                colourId={avatarColour(selected)}
                className="h-12 w-12"
                textClassName="text-base"
              />
              <div className="min-w-0">
                <h2 className="truncate text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  {selected.full_name?.trim() || selected.email}
                </h2>
                <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                  {selected.email}
                  {selected.phone ? `, ${selected.phone}` : ""}, joined{" "}
                  {formatTxDate(selected.created_at)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <StatusPill status={statusOf(selected)} />
                  {isAdminUser(selected.id) && (
                    <span className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-violet-700 uppercase dark:bg-violet-900 dark:text-violet-300">
                      Admin
                    </span>
                  )}
                  {selected.transfers_enabled === false && (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-amber-700 uppercase dark:bg-amber-950 dark:text-amber-300">
                      Transfers off
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className={smallButtonClass}
            >
              <X className="h-4 w-4" /> Close
            </button>
          </div>

          {/* Account controls */}
          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Account controls
          </h3>
          <div className="mt-3 flex flex-wrap gap-2">
            {statusOf(selected) !== "frozen" && (
              <button
                type="button"
                disabled={
                  busyKey === `status-${selected.id}` ||
                  selected.id === adminUser?.id
                }
                onClick={() => askStatus(selected, "frozen")}
                className={`${smallButtonClass} border-sky-200 text-sky-700 hover:bg-sky-50 dark:border-sky-800 dark:text-sky-300 dark:hover:bg-sky-950`}
              >
                <Snowflake className="h-4 w-4" /> Freeze account
              </button>
            )}
            {statusOf(selected) !== "suspended" && (
              <button
                type="button"
                disabled={
                  busyKey === `status-${selected.id}` ||
                  selected.id === adminUser?.id
                }
                onClick={() => askStatus(selected, "suspended")}
                className={`${smallButtonClass} border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950`}
              >
                <Ban className="h-4 w-4" /> Suspend account
              </button>
            )}
            {statusOf(selected) !== "active" && (
              <button
                type="button"
                disabled={busyKey === `status-${selected.id}`}
                onClick={() => askStatus(selected, "active")}
                className={`${smallButtonClass} border-teal-200 text-teal-700 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950`}
              >
                <CheckCircle2 className="h-4 w-4" /> Activate account
              </button>
            )}
            <button
              type="button"
              disabled={busyKey === `reset-${selected.id}`}
              onClick={() => void sendReset(selected)}
              className={smallButtonClass}
            >
              <Mail className="h-4 w-4" /> Send password reset
            </button>
            {isAdminUser(selected.id) ? (
              <button
                type="button"
                disabled={
                  busyKey === `role-${selected.id}` ||
                  selected.id === adminUser?.id
                }
                onClick={() => askRole(selected, false)}
                className={smallButtonClass}
              >
                <ShieldOff className="h-4 w-4" /> Remove admin
              </button>
            ) : (
              <button
                type="button"
                disabled={busyKey === `role-${selected.id}`}
                onClick={() => askRole(selected, true)}
                className={smallButtonClass}
              >
                <ShieldCheck className="h-4 w-4" /> Make admin
              </button>
            )}
          </div>
          {selected.id === adminUser?.id && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              This is your own account, so freeze, suspend, remove admin
              and delete are disabled for it.
            </p>
          )}

          {/* Transfer switch */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800">
            <div className="min-w-0">
              <p className="font-extrabold text-slate-900 dark:text-slate-100">
                Transfers {selected.transfers_enabled === false ? "off" : "on"}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {selected.transfers_enabled === false
                  ? "This user transfers will fail with a contact support message."
                  : "This user can make transfers normally. Turn off to block them."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={selected.transfers_enabled !== false}
              aria-label="Transfers on or off for this user"
              disabled={busyKey === `transfers-${selected.id}`}
              onClick={() =>
                askTransfers(selected, selected.transfers_enabled === false)
              }
              className={`relative h-11 w-20 shrink-0 rounded-full transition disabled:opacity-50 ${
                selected.transfers_enabled === false
                  ? "bg-slate-300 dark:bg-slate-600"
                  : "bg-teal-500"
              }`}
            >
              <span
                className={`absolute top-1 h-9 w-9 rounded-full bg-white shadow transition-all ${
                  selected.transfers_enabled === false ? "left-1" : "left-10"
                }`}
              />
              <span
                className={`absolute inset-y-0 flex items-center text-xs font-extrabold ${
                  selected.transfers_enabled === false
                    ? "right-3 text-slate-600 dark:text-slate-200"
                    : "left-3 text-white"
                }`}
              >
                {selected.transfers_enabled === false ? "OFF" : "ON"}
              </span>
            </button>
          </div>

          {/* Edit profile */}
          <h3 className="mt-7 flex items-center gap-2 font-extrabold text-slate-900 dark:text-slate-100">
            <Pencil className="h-4 w-4" /> Edit user details
          </h3>
          <form
            className="mt-3 grid gap-4 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveProfile(selected);
            }}
          >
            <div>
              <label htmlFor="edit-user-name" className={labelClass}>
                Full name
              </label>
              <input
                id="edit-user-name"
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="edit-user-phone" className={labelClass}>
                Phone
              </label>
              <input
                id="edit-user-phone"
                type="tel"
                value={editPhone}
                onChange={(event) => setEditPhone(event.target.value)}
                placeholder="No phone saved"
                className={inputClass}
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={busyKey === `edit-${selected.id}`}
                className={primaryButtonClass}
              >
                {busyKey === `edit-${selected.id}` && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Save details
              </button>
            </div>
          </form>

          {/* Accounts, cards, loans */}
          <div className="mt-7 grid gap-6 lg:grid-cols-3">
            <div className="min-w-0">
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100">
                Accounts
              </h3>
              {selectedAccounts.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  No accounts.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {selectedAccounts.map((account) => (
                    <li
                      key={account.id}
                      className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                    >
                      <p className="font-bold text-slate-900 capitalize dark:text-slate-100">
                        {account.account_type}{" "}
                        <span className="text-xs font-extrabold tracking-wide uppercase">
                          ({account.status})
                        </span>
                      </p>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {account.account_number}
                      </p>
                      <p className="mt-1 font-extrabold text-slate-900 dark:text-slate-100">
                        {formatUsd(Number(account.balance))}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustAccountId(
                            adjustAccountId === account.id ? null : account.id,
                          )
                        }
                        aria-expanded={adjustAccountId === account.id}
                        className={`${smallButtonClass} mt-3`}
                      >
                        <KeyRound className="h-4 w-4" /> Adjust balance
                      </button>
                      {adjustAccountId === account.id && (
                        <form
                          className="mt-4 space-y-3"
                          onSubmit={(event) => {
                            event.preventDefault();
                            submitAdjust(selected, account);
                          }}
                        >
                          <div
                            className="grid grid-cols-2 gap-2"
                            role="group"
                            aria-label="Adjustment type"
                          >
                            {(["credit", "debit"] as const).map((direction) => (
                              <button
                                key={direction}
                                type="button"
                                onClick={() => setAdjustDirection(direction)}
                                aria-pressed={adjustDirection === direction}
                                className={`min-h-11 rounded-full px-4 py-2 text-sm font-extrabold capitalize transition ${
                                  adjustDirection === direction
                                    ? "nova-gradient text-white shadow"
                                    : "bg-white text-slate-600 shadow-sm dark:bg-slate-900 dark:text-slate-300"
                                }`}
                              >
                                {direction}
                              </button>
                            ))}
                          </div>
                          <div>
                            <label
                              htmlFor={`user-adjust-amount-${account.id}`}
                              className={labelClass}
                            >
                              Amount in USD
                            </label>
                            <input
                              id={`user-adjust-amount-${account.id}`}
                              inputMode="decimal"
                              value={adjustAmount}
                              onChange={(event) =>
                                setAdjustAmount(event.target.value)
                              }
                              placeholder="100.00"
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`user-adjust-reason-${account.id}`}
                              className={labelClass}
                            >
                              Reason
                            </label>
                            <input
                              id={`user-adjust-reason-${account.id}`}
                              value={adjustReason}
                              onChange={(event) =>
                                setAdjustReason(event.target.value)
                              }
                              placeholder="Customer will see this reason"
                              className={inputClass}
                            />
                          </div>
                          <button type="submit" className={primaryButtonClass}>
                            Review adjustment
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100">
                Cards
              </h3>
              {selectedCards.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  No cards.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {selectedCards.map((card) => (
                    <li
                      key={card.id}
                      className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                    >
                      <p className="font-bold text-slate-900 capitalize dark:text-slate-100">
                        {card.card_type} card ({card.status})
                      </p>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        Ending {card.card_number.slice(-4)}, limit{" "}
                        {formatUsd(Number(card.spending_limit))}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-slate-900 dark:text-slate-100">
                Loans
              </h3>
              {selectedLoans.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  No loans.
                </p>
              ) : (
                <ul className="mt-3 space-y-3">
                  {selectedLoans.map((loan) => (
                    <li
                      key={loan.id}
                      className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                    >
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        {formatUsd(Number(loan.principal))} ({loan.status})
                      </p>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                        {loan.term_months} months, outstanding{" "}
                        {formatUsd(Number(loan.outstanding_balance))}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Beneficiaries
          </h3>
          {beneficiaries.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No saved beneficiaries.
            </p>
          ) : (
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {beneficiaries.map((beneficiary) => (
                <li
                  key={beneficiary.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                      {beneficiary.nickname}
                    </span>
                    <span className="block text-sm text-slate-500 dark:text-slate-400">
                      {beneficiary.account_number}
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busyKey === `beneficiary-${beneficiary.id}`}
                    onClick={() =>
                      ask({
                        title: "Delete beneficiary?",
                        body: `${beneficiary.nickname} (${beneficiary.account_number}) will be removed from this user saved beneficiaries.`,
                        confirmLabel: "Delete beneficiary",
                        danger: true,
                        action: () =>
                          runAction(
                            `beneficiary-${beneficiary.id}`,
                            "Beneficiary deleted.",
                            async () => {
                              const { error: deleteError } =
                                await requireSupabase()
                                  .from("beneficiaries")
                                  .delete()
                                  .eq("id", beneficiary.id);
                              if (deleteError) throw deleteError;
                              setBeneficiaries((current) =>
                                current.filter(
                                  (item) => item.id !== beneficiary.id,
                                ),
                              );
                            },
                          ),
                      })
                    }
                    className={smallDangerButtonClass}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}

          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Recent transactions
          </h3>
          {recentTx.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No transactions for this user yet.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {recentTx.map((tx) => {
                const account = selectedAccounts.find(
                  (item) => item.id === tx.account_id,
                );
                return (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    accountName={
                      account ? accountLabel(account) : undefined
                    }
                  />
                );
              })}
            </ul>
          )}

          {/* Danger zone */}
          <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
            <h3 className="flex items-center gap-2 font-extrabold text-rose-800 dark:text-rose-200">
              <Lock className="h-4 w-4" /> Delete this user
            </h3>
            <p className="mt-1 text-sm text-rose-700 dark:text-rose-300">
              Permanently deletes this user and all of their Nova Bank
              data. The login record remains in Supabase Auth.
              {isAdminUser(selected.id)
                ? " Remove their admin access first."
                : ""}
            </p>
            <button
              type="button"
              disabled={
                busyKey === `delete-${selected.id}` ||
                selected.id === adminUser?.id ||
                isAdminUser(selected.id)
              }
              onClick={() => askDelete(selected)}
              className={`${smallDangerFilledButtonClass} mt-3`}
            >
              <Trash2 className="h-4 w-4" /> Delete user
            </button>
          </div>
        </section>
      )}

      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={confirm.title}
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {confirm.title}
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {confirm.body}
            </p>
            {confirm.typeToConfirm && (
              <div className="mt-4">
                <label htmlFor="confirm-type" className={labelClass}>
                  Type {confirm.typeToConfirm} to confirm
                </label>
                <input
                  id="confirm-type"
                  value={confirmText}
                  onChange={(event) => setConfirmText(event.target.value)}
                  autoComplete="off"
                  className={inputClass}
                />
              </div>
            )}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirm(null)}
                className={secondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  confirmBusy ||
                  (confirm.typeToConfirm !== undefined &&
                    confirmText.trim().toLowerCase() !==
                      confirm.typeToConfirm.toLowerCase())
                }
                onClick={() => void handleConfirm()}
                className={
                  confirm.danger
                    ? smallDangerFilledButtonClass
                    : smallPrimaryButtonClass
                }
              >
                {confirmBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
