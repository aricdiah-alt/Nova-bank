import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./banking";
import { requireSupabase } from "../lib/supabase";
import { formatWalletAmount } from "../lib/format";
import { parseWalletAmount } from "../lib/banking";
import {
  WALLET_GRADIENTS,
  WALLET_ICONS,
  walletGradientClass,
  walletIcon,
  walletTxFormat,
} from "../lib/wallets";
import type { Wallet, WalletType } from "../lib/types";

/**
 * Admin control for customer wallets. Wallet types (Euro, Pounds,
 * Crypto, and anything added here) are data in public.wallet_types:
 * active types appear as cards on every customer's All wallet page,
 * deactivated types are hidden with balances kept, and deleting a type
 * removes that wallet and its balances from all dashboards. Individual
 * customer wallets can be adjusted or deleted through the
 * admin_adjust_wallet and admin_delete_wallet database functions.
 * The USD wallet is the checking and savings accounts and is managed
 * from the Accounts section, so USD cannot be added here.
 */

interface TypeForm {
  name: string;
  code: string;
  symbol: string;
  decimals: string;
  gradient: string;
  icon: string;
  sortOrder: string;
  maxAddAmount: string;
  isActive: boolean;
}

const EMPTY_FORM: TypeForm = {
  name: "",
  code: "",
  symbol: "",
  decimals: "2",
  gradient: "blue",
  icon: "wallet",
  sortOrder: "0",
  maxAddAmount: "",
  isActive: true,
};

interface CustomerWallet extends Wallet {
  customerName: string;
  customerEmail: string;
}

function formFromType(type: WalletType): TypeForm {
  return {
    name: type.name,
    code: type.code,
    symbol: type.symbol,
    decimals: String(type.decimals),
    gradient: type.gradient,
    icon: type.icon ?? "wallet",
    sortOrder: String(type.sort_order),
    maxAddAmount:
      type.max_add_amount === null ? "" : String(type.max_add_amount),
    isActive: type.is_active,
  };
}

function walletsAdminError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("wallet_types") ||
    lower.includes("admin_adjust_wallet") ||
    lower.includes("admin_delete_wallet") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst202") ||
    lower.includes("pgrst205") ||
    lower.includes("does not exist")
  ) {
    return "Admin wallet control is not switched on yet. Run db/phase13-admin-wallets.sql in the Supabase SQL Editor, then refresh this panel.";
  }
  if (lower.includes("only an admin")) {
    return "Only an admin can manage wallets.";
  }
  if (lower.includes("duplicate") || lower.includes("unique")) {
    return "A wallet with that code already exists. Choose a different code.";
  }
  if (lower.includes("permission denied") || lower.includes("row-level")) {
    return "Permission denied. Only an admin can manage wallets, and db/phase13-admin-wallets.sql must have been run.";
  }
  return message;
}

const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50";
const outlineButtonClass = `${smallButtonClass} border border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-orange-300`;
const dangerOutlineClass = `${smallButtonClass} border border-red-200 bg-white text-red-600 hover:bg-red-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50`;

export default function WalletsAdmin() {
  const [types, setTypes] = useState<WalletType[] | null>(null);
  const [customerWallets, setCustomerWallets] = useState<
    CustomerWallet[] | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<TypeForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteType, setConfirmDeleteType] =
    useState<WalletType | null>(null);

  const [search, setSearch] = useState("");
  const [adjustWallet, setAdjustWallet] = useState<CustomerWallet | null>(
    null,
  );
  const [adjustDirection, setAdjustDirection] = useState<
    "credit" | "debit"
  >("credit");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [confirmDeleteWallet, setConfirmDeleteWallet] =
    useState<CustomerWallet | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const supabase = requireSupabase();
    try {
      const { data, error } = await supabase
        .from("wallet_types")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("code", { ascending: true });
      if (error) throw error;
      setTypes((data as WalletType[] | null) ?? []);
    } catch (err) {
      setLoadError(walletsAdminError(err));
      setTypes(null);
    }
    try {
      const [walletsRes, profilesRes] = await Promise.all([
        supabase
          .from("wallets")
          .select("*")
          .order("currency", { ascending: true })
          .order("created_at", { ascending: true }),
        supabase.from("profiles").select("id, email, full_name"),
      ]);
      if (walletsRes.error) throw walletsRes.error;
      const profiles = new Map(
        (
          (profilesRes.data as
            | { id: string; email: string; full_name: string | null }[]
            | null) ?? []
        ).map((profile) => [profile.id, profile]),
      );
      setCustomerWallets(
        ((walletsRes.data as Wallet[] | null) ?? []).map((wallet) => ({
          ...wallet,
          customerName:
            profiles.get(wallet.user_id)?.full_name ?? "Nova Bank customer",
          customerEmail: profiles.get(wallet.user_id)?.email ?? "",
        })),
      );
    } catch (err) {
      setCustomerWallets(null);
      setLoadError((current) => current ?? walletsAdminError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredWallets = useMemo(() => {
    if (!customerWallets) return [];
    const query = search.trim().toLowerCase();
    if (!query) return customerWallets;
    return customerWallets.filter((wallet) =>
      [
        wallet.customerName,
        wallet.customerEmail,
        wallet.currency,
        wallet.wallet_ref,
        types?.find((type) => type.code === wallet.currency)?.name ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [customerWallets, search, types]);

  function openCreate() {
    const nextOrder =
      types && types.length > 0
        ? Math.max(...types.map((type) => type.sort_order)) + 1
        : 1;
    setEditingId(null);
    setForm({ ...EMPTY_FORM, sortOrder: String(nextOrder) });
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(type: WalletType) {
    setEditingId(type.id);
    setForm(formFromType(type));
    setFormError(null);
    setFormOpen(true);
  }

  function validateForm(): string | null {
    if (!form.name.trim()) return "Give the wallet a name, for example Euro Wallet.";
    const code = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      return "Code must be 2 to 10 letters or numbers, for example EUR, NGN or ETH.";
    }
    if (code === "USD") {
      return "USD is the default wallet from checking and savings accounts, so it cannot be added here.";
    }
    if (!form.symbol.trim() || form.symbol.trim().length > 4) {
      return "Enter a short symbol, for example €, £ or ₿.";
    }
    const decimals = Number(form.decimals);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 8) {
      return "Decimal places must be a whole number from 0 to 8.";
    }
    const sort = Number(form.sortOrder);
    if (!Number.isInteger(sort)) return "Display order must be a whole number.";
    if (form.maxAddAmount.trim()) {
      const max = Number(form.maxAddAmount);
      if (!Number.isFinite(max) || max <= 0) {
        return "Maximum add amount must be greater than zero, or left blank for the default.";
      }
    }
    return null;
  }

  async function handleSave() {
    const validation = validateForm();
    if (validation) {
      setFormError(validation);
      return;
    }
    setSaving(true);
    setFormError(null);
    setActionError(null);
    setSuccess(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      symbol: form.symbol.trim(),
      decimals: Number(form.decimals),
      gradient: form.gradient,
      icon: form.icon,
      sort_order: Number(form.sortOrder),
      max_add_amount: form.maxAddAmount.trim()
        ? Number(form.maxAddAmount)
        : null,
      is_active: form.isActive,
      updated_at: new Date().toISOString(),
    };
    try {
      const supabase = requireSupabase();
      const { error } = editingId
        ? await supabase
            .from("wallet_types")
            .update(payload)
            .eq("id", editingId)
        : await supabase.from("wallet_types").insert(payload);
      if (error) throw error;
      setSuccess(
        editingId
          ? `${payload.name} updated. Customer dashboards now show the new settings.`
          : payload.is_active
            ? `${payload.name} is now live on user dashboards. Customers see it on their All wallet page with a zero balance.`
            : `${payload.name} added as inactive. Activate it to show it on user dashboards.`,
      );
      setFormOpen(false);
      setEditingId(null);
      await load();
    } catch (err) {
      setFormError(walletsAdminError(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(type: WalletType) {
    setBusyKey(`toggle-${type.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("wallet_types")
        .update({
          is_active: !type.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", type.id);
      if (error) throw error;
      setSuccess(
        type.is_active
          ? `${type.name} deactivated. It is hidden from user dashboards and balances are kept.`
          : `${type.name} is now live on user dashboards.`,
      );
      await load();
    } catch (err) {
      setActionError(walletsAdminError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteType(type: WalletType) {
    setBusyKey(`delete-type-${type.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("wallet_types")
        .delete()
        .eq("id", type.id);
      if (error) throw error;
      setSuccess(
        `${type.name} deleted. It has been removed from all user dashboards.`,
      );
      setConfirmDeleteType(null);
      await load();
    } catch (err) {
      setActionError(walletsAdminError(err));
    } finally {
      setBusyKey(null);
    }
  }

  function walletFormat(wallet: CustomerWallet) {
    return walletTxFormat(wallet.currency, types ?? []);
  }

  function walletName(wallet: CustomerWallet): string {
    return (
      types?.find((type) => type.code === wallet.currency)?.name ??
      `${wallet.currency} Wallet`
    );
  }

  function openAdjust(wallet: CustomerWallet) {
    setAdjustWallet(wallet);
    setAdjustDirection("credit");
    setAdjustAmount("");
    setAdjustReason("");
    setAdjustError(null);
    setConfirmDeleteWallet(null);
  }

  async function handleAdjust() {
    if (!adjustWallet) return;
    const format = walletFormat(adjustWallet);
    const value = parseWalletAmount(adjustAmount, format.decimals);
    if (value === null) {
      setAdjustError("Enter a valid amount greater than zero.");
      return;
    }
    if (!adjustReason.trim()) {
      setAdjustError("Enter a reason. The customer sees it in their activity and notification.");
      return;
    }
    if (
      adjustDirection === "debit" &&
      value > Number(adjustWallet.balance)
    ) {
      setAdjustError(
        `This debit is more than the wallet balance of ${formatWalletAmount(format.symbol, format.decimals, Number(adjustWallet.balance))}.`,
      );
      return;
    }
    setBusyKey(`adjust-${adjustWallet.id}`);
    setAdjustError(null);
    setActionError(null);
    setSuccess(null);
    try {
      const { data, error } = await requireSupabase().rpc(
        "admin_adjust_wallet",
        {
          p_wallet_id: adjustWallet.id,
          p_amount: adjustDirection === "credit" ? value : -value,
          p_reason: adjustReason.trim(),
        },
      );
      if (error) throw error;
      const newBalance = (data as { new_balance?: number } | null)
        ?.new_balance;
      setSuccess(
        `${adjustWallet.customerName} ${walletName(adjustWallet)} ${
          adjustDirection === "credit" ? "credited with" : "debited by"
        } ${formatWalletAmount(format.symbol, format.decimals, value)}.${
          newBalance !== undefined
            ? ` New balance ${formatWalletAmount(format.symbol, format.decimals, Number(newBalance))}.`
            : ""
        }`,
      );
      setAdjustWallet(null);
      await load();
    } catch (err) {
      setAdjustError(walletsAdminError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteWallet(wallet: CustomerWallet) {
    setBusyKey(`delete-wallet-${wallet.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase().rpc("admin_delete_wallet", {
        p_wallet_id: wallet.id,
      });
      if (error) throw error;
      setSuccess(
        `${wallet.customerName} ${walletName(wallet)} deleted. Their activity history is kept.`,
      );
      setConfirmDeleteWallet(null);
      await load();
    } catch (err) {
      setActionError(walletsAdminError(err));
    } finally {
      setBusyKey(null);
    }
  }

  const previewIcon = walletIcon(form.icon);
  const PreviewIcon = previewIcon;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Wallets
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            Wallet types shown on every customer All wallet page, after the
            default USD wallet. Add a wallet here and it appears on user
            dashboards. Deactivate to hide it and keep balances, or delete
            to remove it and its balances everywhere.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className={`${smallButtonClass} bg-orange-500 text-white shadow-orange-500/25 hover:bg-orange-400`}
        >
          <Plus className="h-4 w-4" />
          Add wallet
        </button>
      </div>

      {success && (
        <div className="mt-4">
          <SuccessBanner>{success}</SuccessBanner>
        </div>
      )}
      {actionError && (
        <div className="mt-4">
          <ErrorBanner message={actionError} />
        </div>
      )}
      {loadError && (
        <div className="mt-4">
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        </div>
      )}

      {formOpen && (
        <form
          className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {editingId ? "Edit wallet" : "Add wallet"}
          </h3>
          {formError && (
            <div className="mt-4">
              <ErrorBanner message={formError} />
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="wallet-name" className={labelClass}>
                Wallet name
              </label>
              <input
                id="wallet-name"
                className={inputClass}
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                placeholder="Euro Wallet"
              />
            </div>
            <div>
              <label htmlFor="wallet-code" className={labelClass}>
                Code
              </label>
              <input
                id="wallet-code"
                className={`${inputClass} uppercase disabled:opacity-60`}
                value={form.code}
                disabled={editingId !== null}
                onChange={(event) =>
                  setForm({
                    ...form,
                    code: event.target.value.toUpperCase(),
                  })
                }
                placeholder="EUR"
                autoComplete="off"
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                {editingId
                  ? "Code cannot change after creation, so customer balances and history stay linked."
                  : "Short uppercase code, for example EUR, NGN or ETH. USD is reserved."}
              </p>
            </div>
            <div>
              <label htmlFor="wallet-symbol" className={labelClass}>
                Symbol
              </label>
              <input
                id="wallet-symbol"
                className={inputClass}
                value={form.symbol}
                onChange={(event) =>
                  setForm({ ...form, symbol: event.target.value })
                }
                placeholder="€"
                autoComplete="off"
              />
            </div>
            <div>
              <label htmlFor="wallet-decimals" className={labelClass}>
                Decimal places
              </label>
              <input
                id="wallet-decimals"
                className={inputClass}
                type="number"
                min="0"
                max="8"
                step="1"
                value={form.decimals}
                onChange={(event) =>
                  setForm({ ...form, decimals: event.target.value })
                }
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                2 for normal currencies, 8 for crypto-style wallets.
              </p>
            </div>
            <div>
              <label htmlFor="wallet-gradient" className={labelClass}>
                Card colour
              </label>
              <select
                id="wallet-gradient"
                className={inputClass}
                value={form.gradient}
                onChange={(event) =>
                  setForm({ ...form, gradient: event.target.value })
                }
              >
                {WALLET_GRADIENTS.map((preset) => (
                  <option key={preset.key} value={preset.key}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wallet-icon" className={labelClass}>
                Card icon
              </label>
              <select
                id="wallet-icon"
                className={inputClass}
                value={form.icon}
                onChange={(event) =>
                  setForm({ ...form, icon: event.target.value })
                }
              >
                {WALLET_ICONS.map((preset) => (
                  <option key={preset.key} value={preset.key}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wallet-sort" className={labelClass}>
                Display order
              </label>
              <input
                id="wallet-sort"
                className={inputClass}
                type="number"
                step="1"
                value={form.sortOrder}
                onChange={(event) =>
                  setForm({ ...form, sortOrder: event.target.value })
                }
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Lower numbers show first, after the USD wallet.
              </p>
            </div>
            <div>
              <label htmlFor="wallet-max" className={labelClass}>
                Maximum add or send amount (optional)
              </label>
              <input
                id="wallet-max"
                className={inputClass}
                inputMode="decimal"
                value={form.maxAddAmount}
                onChange={(event) =>
                  setForm({ ...form, maxAddAmount: event.target.value })
                }
                placeholder="Default"
                autoComplete="off"
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Leave blank for the default cap.
              </p>
            </div>
            <div
              className={`flex min-h-11 items-center gap-3 rounded-2xl px-4 py-3 text-white sm:col-span-2 ${walletGradientClass(form.gradient)}`}
              aria-hidden="true"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <PreviewIcon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-bold">
                  {form.name.trim() || "Wallet name"}
                </span>
                <span className="block text-sm text-white/80">
                  {formatWalletAmount(
                    form.symbol.trim() || "?",
                    Number.isInteger(Number(form.decimals))
                      ? Number(form.decimals)
                      : 2,
                    0,
                  )}
                </span>
              </span>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-slate-700 sm:col-span-2 dark:text-slate-200">
              <input
                type="checkbox"
                className="h-5 w-5 rounded accent-orange-500"
                checked={form.isActive}
                onChange={(event) =>
                  setForm({ ...form, isActive: event.target.checked })
                }
              />
              Active, show on user dashboards
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className={`${primaryButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId ? "Save changes" : "Add wallet"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="mt-5">
        {loading && !types ? (
          <SkeletonRows rows={3} />
        ) : types && types.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="font-bold text-slate-900 dark:text-slate-100">
              No extra wallets yet
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Customers only see the default USD wallet. Add a wallet with
              the Add wallet button and it appears on their All wallet page.
            </p>
          </div>
        ) : types ? (
          <ul className="space-y-3">
            {types.map((type) => {
              const Icon = walletIcon(type.icon);
              const holders =
                customerWallets?.filter(
                  (wallet) => wallet.currency === type.code,
                ).length ?? 0;
              return (
                <li
                  key={type.id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white ${walletGradientClass(type.gradient)}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-bold text-slate-900 dark:text-slate-100">
                          {type.name}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                          {type.code} · {type.symbol} · {type.decimals}{" "}
                          decimals · Order {type.sort_order}
                          {type.max_add_amount !== null
                            ? ` · Max ${formatWalletAmount(type.symbol, type.decimals, Number(type.max_add_amount))}`
                            : ""}
                          {customerWallets
                            ? ` · ${holders} customer ${holders === 1 ? "wallet" : "wallets"}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                        type.is_active
                          ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {type.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  {confirmDeleteType?.id === type.id ? (
                    <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/50">
                      <p className="text-sm font-bold text-red-800 dark:text-red-200">
                        Delete {type.name}? This removes the wallet from
                        every user dashboard and deletes every customer
                        balance in it. Activity history is kept. This
                        cannot be undone. To hide it and keep balances,
                        deactivate instead.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={busyKey === `delete-type-${type.id}`}
                          onClick={() => void handleDeleteType(type)}
                          className={`${smallButtonClass} bg-red-600 text-white hover:bg-red-500`}
                        >
                          {busyKey === `delete-type-${type.id}` && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Delete wallet everywhere
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteType(null)}
                          className={`${smallButtonClass} border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
                        >
                          Keep it
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(type)}
                        className={outlineButtonClass}
                      >
                        <Pencil className="h-4 w-4" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle-${type.id}`}
                        onClick={() => void toggleActive(type)}
                        className={outlineButtonClass}
                      >
                        {busyKey === `toggle-${type.id}` && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        {type.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteType(type)}
                        className={dangerOutlineClass}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      <h3 className="mt-10 text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
        Customer wallets
      </h3>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Adjust a customer wallet balance with a reason, or delete their
        wallet. The customer is notified either way.
      </p>
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400" />
        <label htmlFor="customer-wallet-search" className="sr-only">
          Search customer wallets
        </label>
        <input
          id="customer-wallet-search"
          className={`${inputClass} pl-12`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by customer, email, wallet or reference"
          autoComplete="off"
        />
      </div>

      <div className="mt-4">
        {loading && !customerWallets ? (
          <SkeletonRows rows={3} />
        ) : customerWallets && filteredWallets.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="font-bold text-slate-900 dark:text-slate-100">
              {customerWallets.length === 0
                ? "No customer wallets yet"
                : "No wallets match your search"}
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {customerWallets.length === 0
                ? "Customer wallets are created when they open their All wallet page."
                : "Try a different name, email, wallet code or reference."}
            </p>
          </div>
        ) : customerWallets ? (
          <ul className="space-y-3">
            {filteredWallets.map((wallet) => {
              const format = walletFormat(wallet);
              const isAdjusting = adjustWallet?.id === wallet.id;
              return (
                <li
                  key={wallet.id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 dark:text-slate-100">
                        {wallet.customerName}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {wallet.customerEmail}
                      </p>
                      <p className="mt-1 truncate font-mono text-xs text-slate-400 dark:text-slate-500">
                        {wallet.wallet_ref}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                        {walletName(wallet)} ({wallet.currency})
                      </p>
                      <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                        {formatWalletAmount(
                          format.symbol,
                          format.decimals,
                          Number(wallet.balance),
                        )}
                      </p>
                    </div>
                  </div>

                  {isAdjusting ? (
                    <form
                      className="mt-4 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleAdjust();
                      }}
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Adjust {wallet.customerName} {walletName(wallet)}
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {(["credit", "debit"] as const).map((direction) => (
                          <button
                            key={direction}
                            type="button"
                            aria-pressed={adjustDirection === direction}
                            onClick={() => setAdjustDirection(direction)}
                            className={`min-h-11 rounded-full px-4 py-2 text-sm font-bold capitalize transition ${
                              adjustDirection === direction
                                ? "bg-orange-500 text-white shadow-sm"
                                : "border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            }`}
                          >
                            {direction}
                          </button>
                        ))}
                      </div>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor={`adjust-amount-${wallet.id}`}
                            className={labelClass}
                          >
                            Amount ({wallet.currency})
                          </label>
                          <input
                            id={`adjust-amount-${wallet.id}`}
                            className={inputClass}
                            inputMode="decimal"
                            value={adjustAmount}
                            onChange={(event) =>
                              setAdjustAmount(event.target.value)
                            }
                            placeholder={
                              format.decimals === 0
                                ? "0"
                                : `0.${"0".repeat(format.decimals)}`
                            }
                            autoComplete="off"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`adjust-reason-${wallet.id}`}
                            className={labelClass}
                          >
                            Reason
                          </label>
                          <input
                            id={`adjust-reason-${wallet.id}`}
                            className={inputClass}
                            value={adjustReason}
                            onChange={(event) =>
                              setAdjustReason(event.target.value)
                            }
                            placeholder="Customer sees this reason"
                            autoComplete="off"
                          />
                        </div>
                      </div>
                      {adjustError && (
                        <div className="mt-4">
                          <ErrorBanner message={adjustError} />
                        </div>
                      )}
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button
                          type="submit"
                          disabled={busyKey === `adjust-${wallet.id}`}
                          className={`${primaryButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}
                        >
                          {busyKey === `adjust-${wallet.id}` && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Confirm {adjustDirection}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `adjust-${wallet.id}`}
                          onClick={() => setAdjustWallet(null)}
                          className={secondaryButtonClass}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : confirmDeleteWallet?.id === wallet.id ? (
                    <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/50">
                      <p className="text-sm font-bold text-red-800 dark:text-red-200">
                        Delete {wallet.customerName} {walletName(wallet)}{" "}
                        with balance{" "}
                        {formatWalletAmount(
                          format.symbol,
                          format.decimals,
                          Number(wallet.balance),
                        )}
                        ? The balance is removed and the customer is
                        notified. Their activity history is kept, and a new
                        zero-balance wallet appears next time they open All
                        wallet while this wallet type is active.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={busyKey === `delete-wallet-${wallet.id}`}
                          onClick={() => void handleDeleteWallet(wallet)}
                          className={`${smallButtonClass} bg-red-600 text-white hover:bg-red-500`}
                        >
                          {busyKey === `delete-wallet-${wallet.id}` && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Delete this wallet
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteWallet(null)}
                          className={`${smallButtonClass} border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
                        >
                          Keep it
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openAdjust(wallet)}
                        className={outlineButtonClass}
                      >
                        <Pencil className="h-4 w-4" />
                        Adjust balance
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteWallet(wallet);
                          setAdjustWallet(null);
                        }}
                        className={dangerOutlineClass}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete wallet
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
