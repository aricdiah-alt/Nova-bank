import { useEffect, useState } from "react";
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
} from "lucide-react";
import {
  ErrorBanner,
  SuccessBanner,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import UserAvatar from "../UserAvatar";
import { Pagination, usePagination } from "../Pagination";
import { accountLabel, formatTxDate, parseAmount } from "../../lib/banking";
import { formatUsd, formatWalletAmount } from "../../lib/format";
import { requireSupabase } from "../../lib/supabase";
import type {
  Account,
  BankCard,
  Beneficiary,
  Loan,
  Profile,
  Transaction,
  UserAccountStatus,
  Wallet,
  WalletType,
} from "../../lib/types";
import {
  smallButtonClass,
  smallDangerButtonClass,
  smallDangerFilledButtonClass,
  smallPrimaryButtonClass,
} from "./shared";

export interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the admin must type this exact text to enable confirm. */
  typeToConfirm?: string;
  action: () => Promise<void>;
}

export function userErrorMessage(err: unknown): string {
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

export function statusOf(profile: Profile): UserAccountStatus {
  return profile.account_status === "frozen" ||
    profile.account_status === "suspended"
    ? profile.account_status
    : "active";
}

export function StatusPill({ status }: { status: UserAccountStatus }) {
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

export function avatarColour(profile: Profile): string | null {
  const colour = profile.preferences?.avatar_color;
  return typeof colour === "string" ? colour : null;
}

export interface UserDetailPanelProps {
  profile: Profile;
  accounts: Account[];
  cards: BankCard[];
  loans: Loan[];
  wallets: Wallet[];
  walletTypes: WalletType[];
  beneficiaries: Beneficiary[];
  recentTx: Transaction[];
  isAdminRole: boolean;
  isSelf: boolean;
  onChanged: () => Promise<void> | void;
  onDeleted?: () => void;
}

/**
 * Everything an admin can see and do on one user account. Used by the
 * dedicated /admin/users/:userId page. Mobile first: sections stack,
 * buttons go full width and long emails or account numbers wrap.
 */
export default function UserDetailPanel({
  profile,
  accounts,
  cards,
  loans,
  wallets,
  walletTypes,
  beneficiaries: initialBeneficiaries,
  recentTx,
  isAdminRole,
  isSelf,
  onChanged,
  onDeleted,
}: UserDetailPanelProps) {
  const selected = profile;
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>(
    initialBeneficiaries,
  );
  const [editName, setEditName] = useState(profile.full_name ?? "");
  const [editPhone, setEditPhone] = useState(profile.phone ?? "");
  const [adjustAccountId, setAdjustAccountId] = useState<string | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<"credit" | "debit">(
    "credit",
  );
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");

  useEffect(() => {
    setBeneficiaries(initialBeneficiaries);
  }, [initialBeneficiaries]);

  useEffect(() => {
    setEditName(profile.full_name ?? "");
    setEditPhone(profile.phone ?? "");
  }, [profile.id, profile.full_name, profile.phone]);

  const beneficiariesPagination = usePagination(beneficiaries, 10, profile.id);
  const recentTxPagination = usePagination(recentTx, 10, profile.id);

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
      await onChanged();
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
          onDeleted?.();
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

  const selectedAccounts = accounts;
  const selectedCards = cards;
  const selectedLoans = loans;
  const walletTypeByCode = new Map(
    walletTypes.map((type) => [type.code, type]),
  );

  return (
    <div className="min-w-0 space-y-5">
      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}
      <section className="min-w-0 overflow-hidden rounded-3xl border border-violet-200 bg-white p-4 shadow-sm sm:p-6 dark:border-violet-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                url={selected.avatar_url}
                name={selected.full_name}
                email={selected.email}
                colourId={avatarColour(selected)}
                className="h-12 w-12 shrink-0"
                textClassName="text-base"
              />
              <div className="min-w-0">
                <h2 className="text-xl font-extrabold break-words text-slate-900 dark:text-slate-100">
                  {selected.full_name?.trim() || selected.email}
                </h2>
                <p className="text-sm break-all text-slate-500 dark:text-slate-400">
                  {selected.email}
                  {selected.phone ? `, ${selected.phone}` : ""}, joined{" "}
                  {formatTxDate(selected.created_at)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <StatusPill status={statusOf(selected)} />
                  {isAdminRole && (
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
          </div>

          <dl className="mt-6 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            {[
              ["Full name", selected.full_name?.trim() || "Not set"],
              ["Email", selected.email],
              ["Phone", selected.phone || "Not set"],
              ["Joined", formatTxDate(selected.created_at)],
              ["Account status", statusOf(selected)],
              [
                "Transfers",
                selected.transfers_enabled === false ? "Off" : "On",
              ],
              ["Role", isAdminRole ? "Admin" : "Customer"],
              ["User ID", selected.id],
            ].map(([label, value]) => (
              <div
                key={label}
                className="min-w-0 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800"
              >
                <dt className="text-xs font-extrabold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                  {label}
                </dt>
                <dd className="mt-1 text-sm font-bold break-all text-slate-900 dark:text-slate-100">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          {/* Account controls */}
          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Account controls
          </h3>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap [&>button]:w-full sm:[&>button]:w-auto">
            {statusOf(selected) !== "frozen" && (
              <button
                type="button"
                disabled={
                  busyKey === `status-${selected.id}` ||
                  isSelf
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
                  isSelf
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
            {isAdminRole ? (
              <button
                type="button"
                disabled={
                  busyKey === `role-${selected.id}` ||
                  isSelf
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
          {isSelf && (
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              This is your own account, so freeze, suspend, remove admin
              and delete are disabled for it.
            </p>
          )}

          {/* Transfer switch */}
          <div className="mt-5 flex flex-col gap-3 rounded-2xl bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:bg-slate-800">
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
            className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-3"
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
            <div className="flex items-end [&>button]:w-full sm:[&>button]:w-auto">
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
          <div className="mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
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
                      <p className="mt-1 text-sm break-all text-slate-500 dark:text-slate-400">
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
                        className={`${smallButtonClass} mt-3 w-full sm:w-auto`}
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
                          <button type="submit" className={`${primaryButtonClass} w-full sm:w-auto`}>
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
            Wallets
          </h3>
          {wallets.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No wallets yet.
            </p>
          ) : (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {wallets.map((wallet) => {
                const type = walletTypeByCode.get(wallet.currency);
                return (
                  <li
                    key={wallet.id}
                    className="min-w-0 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                  >
                    <p className="font-bold break-words text-slate-900 dark:text-slate-100">
                      {type?.name ?? wallet.currency}{" "}
                      <span className="text-xs font-extrabold tracking-wide uppercase">
                        ({wallet.currency}
                        {type?.network ? `, ${type.network}` : ""})
                      </span>
                    </p>
                    <p className="mt-1 text-sm break-all text-slate-500 dark:text-slate-400">
                      {wallet.wallet_ref}
                    </p>
                    <p className="mt-1 font-extrabold break-all text-slate-900 dark:text-slate-100">
                      {formatWalletAmount(
                        type?.symbol ?? wallet.currency,
                        type?.decimals ?? 2,
                        Number(wallet.balance),
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Beneficiaries
          </h3>
          {beneficiaries.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No saved beneficiaries.
            </p>
          ) : (
            <div ref={beneficiariesPagination.listRef} className="scroll-mt-24">
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {beneficiariesPagination.pageItems.map((beneficiary) => (
                <li
                  key={beneficiary.id}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                      {beneficiary.nickname}
                    </span>
                    <span className="block text-sm break-all text-slate-500 dark:text-slate-400">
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
                    className={`${smallDangerButtonClass} shrink-0`}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
            <Pagination page={beneficiariesPagination.page} totalPages={beneficiariesPagination.totalPages} onPageChange={beneficiariesPagination.setPage} label="Beneficiaries" />
            </div>
          )}

          <h3 className="mt-7 font-extrabold text-slate-900 dark:text-slate-100">
            Recent transactions
          </h3>
          {recentTx.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No transactions for this user yet.
            </p>
          ) : (
            <div ref={recentTxPagination.listRef} className="scroll-mt-24">
            <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {recentTxPagination.pageItems.map((tx) => {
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
            <Pagination page={recentTxPagination.page} totalPages={recentTxPagination.totalPages} onPageChange={recentTxPagination.setPage} label="Recent transactions" />
            </div>
          )}

          {/* Danger zone */}
          <div className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
            <h3 className="flex items-center gap-2 font-extrabold text-rose-800 dark:text-rose-200">
              <Lock className="h-4 w-4" /> Delete this user
            </h3>
            <p className="mt-1 text-sm text-rose-700 dark:text-rose-300">
              Permanently deletes this user and all of their Nova Bank
              data. The login record remains in Supabase Auth.
              {isAdminRole
                ? " Remove their admin access first."
                : ""}
            </p>
            <button
              type="button"
              disabled={
                busyKey === `delete-${selected.id}` ||
                isSelf ||
                isAdminRole
              }
              onClick={() => askDelete(selected)}
              className={`${smallDangerFilledButtonClass} mt-3 w-full sm:w-auto`}
            >
              <Trash2 className="h-4 w-4" /> Delete user
            </button>
          </div>
        </section>
      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-slate-900/50 p-3 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={confirm.title}
        >
          <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl sm:p-6 dark:bg-slate-900">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {confirm.title}
            </h2>
            <p className="mt-2 text-sm break-words text-slate-600 dark:text-slate-300">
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
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end [&>button]:w-full sm:[&>button]:w-auto">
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
