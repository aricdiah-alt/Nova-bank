import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import Logo from "../components/Logo";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatWalletAmount } from "../lib/format";
import {
  WALLET_ACCOUNT_FORMATS,
  WALLET_GRADIENTS,
  WALLET_ICONS,
  walletGradientClass,
  walletIcon,
  walletKind,
} from "../lib/wallets";
import type { WalletAccountFormat, WalletKind, WalletType } from "../lib/types";
import {
  ErrorBanner,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

/**
 * Dedicated wallet setup page for admins. Adding a wallet and editing
 * one both happen here: name, code, symbol, kind (fiat or crypto),
 * network and deposit address for crypto, the account number format
 * customer wallets of this type will use, colour, icon, decimals,
 * order, cap, active switch and instructions. Saving returns to the
 * Admin Wallets section, and active wallets appear on every customer
 * All wallet page.
 */

interface SetupForm {
  name: string;
  code: string;
  symbol: string;
  kind: WalletKind;
  network: string;
  depositAddress: string;
  accountFormat: WalletAccountFormat;
  decimals: string;
  gradient: string;
  icon: string;
  sortOrder: string;
  maxAddAmount: string;
  instructions: string;
  isActive: boolean;
}

const EMPTY_FORM: SetupForm = {
  name: "",
  code: "",
  symbol: "",
  kind: "fiat",
  network: "",
  depositAddress: "",
  accountFormat: "standard",
  decimals: "2",
  gradient: "blue",
  icon: "wallet",
  sortOrder: "0",
  maxAddAmount: "",
  instructions: "",
  isActive: true,
};

function formFromType(type: WalletType): SetupForm {
  const kind = walletKind(type);
  return {
    name: type.name,
    code: type.code,
    symbol: type.symbol,
    kind,
    network: type.network ?? "",
    depositAddress: type.deposit_address ?? "",
    accountFormat:
      type.account_format ?? (kind === "crypto" ? "crypto" : "standard"),
    decimals: String(type.decimals),
    gradient: type.gradient,
    icon: type.icon ?? "wallet",
    sortOrder: String(type.sort_order),
    maxAddAmount:
      type.max_add_amount === null ? "" : String(type.max_add_amount),
    instructions: type.instructions ?? "",
    isActive: type.is_active,
  };
}

function setupError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("kind") ||
    lower.includes("network") ||
    lower.includes("deposit_address") ||
    lower.includes("account_format") ||
    lower.includes("instructions") ||
    lower.includes("schema cache")
  ) {
    return "Wallet setup needs the latest database update. Run db/phase14-wallet-upgrade.sql in the Supabase SQL Editor, then save again.";
  }
  if (lower.includes("wallet_types") || lower.includes("does not exist")) {
    return "Admin wallet control is not switched on yet. Run db/phase13-admin-wallets.sql and db/phase14-wallet-upgrade.sql in the Supabase SQL Editor, then refresh.";
  }
  if (lower.includes("duplicate") || lower.includes("unique")) {
    return "A wallet with that code already exists. Choose a different code, for example USDT-TRC20 and USDT-BEP20 are separate wallets.";
  }
  if (lower.includes("permission denied") || lower.includes("row-level")) {
    return "Permission denied. Only an admin can set up wallets.";
  }
  return message;
}

export default function AdminWalletSetup() {
  const { code } = useParams();
  const editing = Boolean(code);
  const navigate = useNavigate();
  const { isAdmin, loading: authLoading } = useAuth();

  const [form, setForm] = useState<SetupForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      if (editing && code) {
        const { data, error } = await supabase
          .from("wallet_types")
          .select("*")
          .eq("code", code.toUpperCase())
          .maybeSingle();
        if (error) throw error;
        if (!data) {
          setLoadError(
            `No wallet with code ${code.toUpperCase()} was found. It may have been deleted.`,
          );
          return;
        }
        const type = data as WalletType;
        setEditingId(type.id);
        setForm(formFromType(type));
      } else {
        const { data, error } = await supabase
          .from("wallet_types")
          .select("sort_order")
          .order("sort_order", { ascending: false })
          .limit(1);
        if (!error && data && data.length > 0) {
          const top = (data[0] as { sort_order: number }).sort_order;
          setForm((current) => ({
            ...current,
            sortOrder: String(top + 1),
          }));
        }
      }
    } catch (err) {
      setLoadError(setupError(err));
    } finally {
      setLoading(false);
    }
  }, [code, editing]);

  useEffect(() => {
    if (isAdmin) void load();
    else if (!authLoading) setLoading(false);
  }, [isAdmin, authLoading, load]);

  function update(patch: Partial<SetupForm>) {
    setForm((current) => ({ ...current, ...patch }));
  }

  function chooseKind(kind: WalletKind) {
    setForm((current) => ({
      ...current,
      kind,
      decimals:
        kind === "crypto" && current.decimals === "2"
          ? "8"
          : kind === "fiat" && current.decimals === "8"
            ? "2"
            : current.decimals,
      accountFormat:
        kind === "crypto" && current.accountFormat === "standard"
          ? "crypto"
          : current.accountFormat,
      icon:
        kind === "crypto" && current.icon === "wallet"
          ? "bitcoin"
          : current.icon,
    }));
  }

  function validate(): string | null {
    if (!form.name.trim()) {
      return "Give the wallet a name, for example USDT TRC20 Wallet.";
    }
    const cleanCode = form.code.trim().toUpperCase();
    if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(cleanCode) || cleanCode.length < 2 || cleanCode.length > 16) {
      return "Code must be 2 to 16 letters, numbers or hyphens, for example EUR, BTC, USDT-TRC20 or USDT-BEP20.";
    }
    if (cleanCode === "USD") {
      return "USD is the default wallet from checking and savings accounts, so it cannot be added here.";
    }
    if (!form.symbol.trim() || form.symbol.trim().length > 4) {
      return "Enter a short symbol, for example €, £, ₿ or ₮.";
    }
    const decimals = Number(form.decimals);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 8) {
      return "Decimal places must be a whole number from 0 to 8.";
    }
    if (form.kind === "crypto" && !form.network.trim()) {
      return "Enter the crypto network, for example TRC20, BEP20 or Bitcoin. Customers see it before they send.";
    }
    if (form.depositAddress.trim().length > 200) {
      return "Deposit address is too long. Check it and paste it again.";
    }
    const sort = Number(form.sortOrder);
    if (!Number.isInteger(sort)) return "Display order must be a whole number.";
    if (form.maxAddAmount.trim()) {
      const max = Number(form.maxAddAmount);
      if (!Number.isFinite(max) || max <= 0) {
        return "Maximum amount must be greater than zero, or left blank for the default.";
      }
    }
    return null;
  }

  async function handleSave() {
    const validation = validate();
    if (validation) {
      setFormError(validation);
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      symbol: form.symbol.trim(),
      kind: form.kind,
      network: form.kind === "crypto" ? form.network.trim() : null,
      deposit_address:
        form.kind === "crypto" && form.depositAddress.trim()
          ? form.depositAddress.trim()
          : null,
      account_format: form.accountFormat,
      decimals: Number(form.decimals),
      gradient: form.gradient,
      icon: form.icon,
      sort_order: Number(form.sortOrder),
      max_add_amount: form.maxAddAmount.trim()
        ? Number(form.maxAddAmount)
        : null,
      instructions: form.instructions.trim() || null,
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
      navigate("/admin?tab=wallets");
    } catch (err) {
      // Before the Phase 14 SQL runs, the new columns do not exist.
      // Fall back to the Phase 13 fields so basic wallet setup keeps
      // working; kind, network and address need the SQL update.
      const message =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message: unknown }).message)
            : "";
      const lower = message.toLowerCase();
      const missingColumns =
        lower.includes("kind") ||
        lower.includes("network") ||
        lower.includes("deposit_address") ||
        lower.includes("account_format") ||
        lower.includes("instructions") ||
        lower.includes("schema cache");
      if (missingColumns && /^[A-Z0-9]{2,10}$/.test(payload.code)) {
        try {
          const legacy = {
            name: payload.name,
            code: payload.code,
            symbol: payload.symbol,
            decimals: payload.decimals,
            gradient: payload.gradient,
            icon: payload.icon,
            sort_order: payload.sort_order,
            max_add_amount: payload.max_add_amount,
            is_active: payload.is_active,
            updated_at: payload.updated_at,
          };
          const supabase = requireSupabase();
          const { error: legacyError } = editingId
            ? await supabase
                .from("wallet_types")
                .update(legacy)
                .eq("id", editingId)
            : await supabase.from("wallet_types").insert(legacy);
          if (legacyError) throw legacyError;
          navigate("/admin?tab=wallets");
          return;
        } catch {
          // Fall through to the setup message below.
        }
      }
      setFormError(setupError(err));
    } finally {
      setSaving(false);
    }
  }

  const PreviewIcon = walletIcon(form.icon);
  const formatExample =
    WALLET_ACCOUNT_FORMATS.find((item) => item.key === form.accountFormat)
      ?.example ?? "";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <Link
            to="/admin?tab=wallets"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet-700 hover:underline dark:text-violet-300"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Wallets
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-8 pb-16 sm:px-6">
        {!authLoading && !isAdmin ? (
          <div className="rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center sm:p-10 dark:border-rose-800 dark:bg-rose-950">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-300" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-slate-100">
              Admins only
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300">
              Wallet setup needs the admin role in the database. It is
              enforced by row-level security, not just hidden in the UI.
            </p>
          </div>
        ) : loading ? (
          <SkeletonRows rows={3} />
        ) : loadError ? (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        ) : (
          <>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {editing ? `Edit ${form.name || "wallet"}` : "Add a wallet"}
            </h1>
            <p className="mt-1 max-w-2xl text-slate-600 dark:text-slate-300">
              Set the wallet up here and save. Active wallets appear on
              every customer All wallet page with a zero balance, ready for
              Add money and Send money. Add as many crypto wallets as you
              need, for example USDT on TRC20 and USDT on BEP20, each with
              its own deposit address.
            </p>

            {formError && <ErrorBanner message={formError} />}

            <form
              className="mt-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSave();
              }}
            >
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Wallet type
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Wallet kind">
                {(
                  [
                    { key: "fiat", label: "Fiat wallet", hint: "Euro, Pounds, Naira. Add money credits instantly." },
                    { key: "crypto", label: "Crypto wallet", hint: "BTC, USDT. Deposits wait for your approval." },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    role="radio"
                    aria-checked={form.kind === option.key}
                    onClick={() => chooseKind(option.key)}
                    className={`min-h-12 rounded-2xl px-4 py-3 text-left transition ${
                      form.kind === option.key
                        ? "bg-orange-500 text-white shadow-lg shadow-orange-500/25"
                        : "border border-slate-200 bg-white text-slate-700 hover:border-orange-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    <span className="block text-sm font-extrabold">{option.label}</span>
                    <span
                      className={`mt-0.5 block text-xs ${
                        form.kind === option.key ? "text-white/85" : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      {option.hint}
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="setup-name" className={labelClass}>
                    Wallet name
                  </label>
                  <input
                    id="setup-name"
                    className={inputClass}
                    value={form.name}
                    onChange={(event) => update({ name: event.target.value })}
                    placeholder={
                      form.kind === "crypto"
                        ? "USDT TRC20 Wallet"
                        : "Euro Wallet"
                    }
                  />
                </div>
                <div>
                  <label htmlFor="setup-code" className={labelClass}>
                    Code
                  </label>
                  <input
                    id="setup-code"
                    className={`${inputClass} uppercase disabled:opacity-60`}
                    value={form.code}
                    disabled={editing}
                    onChange={(event) =>
                      update({ code: event.target.value.toUpperCase() })
                    }
                    placeholder={
                      form.kind === "crypto" ? "USDT-TRC20" : "EUR"
                    }
                    autoComplete="off"
                  />
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    {editing
                      ? "Code cannot change after creation, so customer balances and history stay linked."
                      : "Letters, numbers and hyphens. USDT-TRC20 and USDT-BEP20 are separate wallets. USD is reserved."}
                  </p>
                </div>
                <div>
                  <label htmlFor="setup-symbol" className={labelClass}>
                    Symbol
                  </label>
                  <input
                    id="setup-symbol"
                    className={inputClass}
                    value={form.symbol}
                    onChange={(event) => update({ symbol: event.target.value })}
                    placeholder={form.kind === "crypto" ? "₮" : "€"}
                    autoComplete="off"
                  />
                </div>
                <div>
                  <label htmlFor="setup-decimals" className={labelClass}>
                    Decimal places
                  </label>
                  <input
                    id="setup-decimals"
                    className={inputClass}
                    type="number"
                    min="0"
                    max="8"
                    step="1"
                    value={form.decimals}
                    onChange={(event) =>
                      update({ decimals: event.target.value })
                    }
                  />
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    2 for normal currencies and USDT, 8 for BTC-style wallets.
                  </p>
                </div>

                {form.kind === "crypto" && (
                  <>
                    <div>
                      <label htmlFor="setup-network" className={labelClass}>
                        Network
                      </label>
                      <input
                        id="setup-network"
                        className={inputClass}
                        value={form.network}
                        onChange={(event) =>
                          update({ network: event.target.value })
                        }
                        placeholder="TRC20, BEP20 or Bitcoin"
                        autoComplete="off"
                        list="wallet-networks"
                      />
                      <datalist id="wallet-networks">
                        <option value="TRC20" />
                        <option value="BEP20" />
                        <option value="ERC20" />
                        <option value="Bitcoin" />
                        <option value="Ethereum" />
                        <option value="Solana" />
                      </datalist>
                      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                        Customers see this network before they send, so they
                        use the right one.
                      </p>
                    </div>
                    <div>
                      <label htmlFor="setup-address" className={labelClass}>
                        Deposit wallet address
                      </label>
                      <input
                        id="setup-address"
                        className={`${inputClass} font-mono text-sm`}
                        value={form.depositAddress}
                        onChange={(event) =>
                          update({ depositAddress: event.target.value })
                        }
                        placeholder="Paste the address customers will send to"
                        autoComplete="off"
                      />
                      <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                        Shown to customers with a copy button and QR code on
                        the Add money page. Leave blank while setting up and
                        customers see a setup message instead.
                      </p>
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="setup-format" className={labelClass}>
                    Account number type
                  </label>
                  <select
                    id="setup-format"
                    className={inputClass}
                    value={form.accountFormat}
                    onChange={(event) =>
                      update({
                        accountFormat: event.target
                          .value as WalletAccountFormat,
                      })
                    }
                  >
                    {WALLET_ACCOUNT_FORMATS.map((format) => (
                      <option key={format.key} value={format.key}>
                        {format.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    Customer wallet references look like {formatExample}.
                    Existing references never change.
                  </p>
                </div>
                <div>
                  <label htmlFor="setup-gradient" className={labelClass}>
                    Card colour
                  </label>
                  <select
                    id="setup-gradient"
                    className={inputClass}
                    value={form.gradient}
                    onChange={(event) =>
                      update({ gradient: event.target.value })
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
                  <label htmlFor="setup-icon" className={labelClass}>
                    Card icon
                  </label>
                  <select
                    id="setup-icon"
                    className={inputClass}
                    value={form.icon}
                    onChange={(event) => update({ icon: event.target.value })}
                  >
                    {WALLET_ICONS.map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="setup-sort" className={labelClass}>
                    Display order
                  </label>
                  <input
                    id="setup-sort"
                    className={inputClass}
                    type="number"
                    step="1"
                    value={form.sortOrder}
                    onChange={(event) =>
                      update({ sortOrder: event.target.value })
                    }
                  />
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    Lower numbers show first, after the USD wallet.
                  </p>
                </div>
                <div>
                  <label htmlFor="setup-max" className={labelClass}>
                    Maximum add or send amount (optional)
                  </label>
                  <input
                    id="setup-max"
                    className={inputClass}
                    inputMode="decimal"
                    value={form.maxAddAmount}
                    onChange={(event) =>
                      update({ maxAddAmount: event.target.value })
                    }
                    placeholder="Default"
                    autoComplete="off"
                  />
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    Leave blank for the default cap.
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="setup-instructions" className={labelClass}>
                    Instructions for customers (optional)
                  </label>
                  <textarea
                    id="setup-instructions"
                    className={`${inputClass} min-h-24`}
                    value={form.instructions}
                    onChange={(event) =>
                      update({ instructions: event.target.value })
                    }
                    placeholder={
                      form.kind === "crypto"
                        ? "For example: Send only USDT on TRC20 to this address, then submit the exact amount."
                        : "Shown on the Add money page."
                    }
                    rows={3}
                  />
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
                      {form.kind === "crypto" && form.network.trim()
                        ? ` · ${form.network.trim()}`
                        : ""}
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
                      update({ isActive: event.target.checked })
                    }
                  />
                  Active, show on user dashboards
                </label>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={saving}
                  className={primaryButtonClass}
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editing ? "Save wallet setup" : "Save and add wallet"}
                </button>
                <Link to="/admin?tab=wallets" className={secondaryButtonClass}>
                  Cancel
                </Link>
              </div>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
