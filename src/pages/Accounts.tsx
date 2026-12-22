import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  Check,
  Copy,
  DollarSign,
  Loader2,
  PiggyBank,
  Plus,
  Send,
  Wallet as WalletIcon,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd, formatWalletAmount } from "../lib/format";
import {
  FALLBACK_WALLET_TYPES,
  walletCap,
  walletChips,
  walletGradientClass,
  walletIcon,
  walletTxFormat,
} from "../lib/wallets";
import {
  fetchAccounts,
  formatTxDateTime,
  friendlyError,
  parseAmount,
  parseWalletAmount,
} from "../lib/banking";
import type {
  Account,
  Transaction,
  Wallet,
  WalletTransaction,
  WalletType,
} from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

type MoneyAction = "deposit" | "withdrawal";
type WalletAction = "add" | "send";

interface WalletCardConfig {
  currency: string;
  name: string;
  symbol: string;
  decimals: number;
  icon: LucideIcon;
  gradient: string;
  chips: number[];
  cap: number;
}

/**
 * The USD wallet is always first: it is the existing checking and
 * savings accounts. Every other card comes from the admin-managed
 * wallet_types table, so a wallet the admin adds appears here, and a
 * deactivated or deleted wallet disappears.
 */
const USD_CARD: WalletCardConfig = {
  currency: "USD",
  name: "USD Wallet",
  symbol: "$",
  decimals: 2,
  icon: DollarSign,
  gradient: walletGradientClass("navy"),
  chips: [10, 50, 100, 500],
  cap: 100000,
};

function configFromType(type: WalletType): WalletCardConfig {
  return {
    currency: type.code,
    name: type.name,
    symbol: type.symbol,
    decimals: type.decimals,
    icon: walletIcon(type.icon),
    gradient: walletGradientClass(type.gradient),
    chips: walletChips(type.decimals),
    cap: walletCap(type),
  };
}

const WALLET_TX_LABELS: Record<WalletTransaction["type"], string> = {
  add: "Money added",
  send: "Sent",
  receive: "Received",
  adjustment: "Admin adjustment",
};

export default function Accounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [recent, setRecent] = useState<Record<string, Transaction[]>>({});
  const [wallets, setWallets] = useState<Partial<Record<string, Wallet>>>({});
  const [walletTypes, setWalletTypes] =
    useState<WalletType[]>(FALLBACK_WALLET_TYPES);
  const [walletsReady, setWalletsReady] = useState(false);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [openAction, setOpenAction] = useState<{
    accountId: string;
    action: MoneyAction;
  } | null>(null);
  const [amount, setAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [panel, setPanel] = useState<{
    currency: string;
    action: WalletAction;
  } | null>(null);
  const [panelAmount, setPanelAmount] = useState("");
  const [panelRecipient, setPanelRecipient] = useState("");
  const [panelDescription, setPanelDescription] = useState("");
  const [panelError, setPanelError] = useState<string | null>(null);
  const [panelSubmitting, setPanelSubmitting] = useState(false);

  const checking = accounts.find((a) => a.account_type === "checking");
  const savings = accounts.find((a) => a.account_type === "savings");

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const accts = await fetchAccounts();
        setAccounts(accts);
        const entries = await Promise.all(
          accts.map(async (acct) => {
            const { data } = await requireSupabase()
              .from("transactions")
              .select("*")
              .eq("user_id", user?.id ?? "")
              .eq("account_id", acct.id)
              .order("created_at", { ascending: false })
              .limit(4);
            return [acct.id, (data as Transaction[] | null) ?? []] as const;
          }),
        );
        setRecent(Object.fromEntries(entries));
      } catch (err) {
        setError(`Could not load your accounts. ${friendlyError(err)}`);
      }

      // Admin-managed wallet types. Until the Phase 13 SQL has run the
      // table does not exist, so the Phase 12 Euro, Pounds and Crypto
      // cards stay as a fallback. Once the table exists it is used
      // exclusively, even when no types are active.
      try {
        const { data: typeData, error: typeError } = await requireSupabase()
          .from("wallet_types")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("code", { ascending: true });
        if (typeError) throw typeError;
        setWalletTypes((typeData as WalletType[] | null) ?? []);
      } catch {
        setWalletTypes(FALLBACK_WALLET_TYPES);
      }

      // Customer wallet rows. ensure_wallets creates a row for every
      // active type, so a wallet the admin just added appears here with
      // a zero balance. Until the Phase 12 SQL has run this fails
      // quietly and the cards show a setup message instead, while the
      // USD wallet keeps working.
      try {
        const { data, error: rpcError } =
          await requireSupabase().rpc("ensure_wallets");
        if (rpcError) throw rpcError;
        const rows = (data as Wallet[] | null) ?? [];
        setWallets(Object.fromEntries(rows.map((w) => [w.currency, w])));
        setWalletsReady(true);
        const { data: txData } = await requireSupabase()
          .from("wallet_transactions")
          .select("*")
          .eq("user_id", user?.id ?? "")
          .order("created_at", { ascending: false })
          .limit(10);
        setWalletTxs((txData as WalletTransaction[] | null) ?? []);
      } catch {
        setWalletsReady(false);
      } finally {
        setLoading(false);
      }
    },
    [user],
  );

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setNotice(text);
    }
  }

  function walletBalance(currency: string): number {
    if (currency === "USD") return Number(checking?.balance ?? 0);
    return Number(wallets[currency]?.balance ?? 0);
  }

  function walletReference(currency: string): string | null {
    if (currency === "USD") return checking?.account_number ?? null;
    return wallets[currency]?.wallet_ref ?? null;
  }

  function togglePanel(currency: string, action: WalletAction) {
    setNotice(null);
    setPanelError(null);
    setPanelAmount("");
    setPanelRecipient("");
    setPanelDescription("");
    setPanel((current) =>
      current?.currency === currency && current.action === action
        ? null
        : { currency, action },
    );
  }

  async function submitPanel(config: WalletCardConfig, action: WalletAction) {
    const { currency } = config;
    const value = parseWalletAmount(panelAmount, config.decimals);
    if (value === null) {
      setPanelError(
        config.decimals > 2
          ? "Enter a valid amount, for example 0.01."
          : config.decimals === 0
            ? "Enter a valid whole amount, for example 500."
            : "Enter a valid amount, for example 250 or 250.50.",
      );
      return;
    }
    if (value > config.cap) {
      setPanelError(
        `You can ${action === "add" ? "add" : "send"} up to ${formatWalletAmount(config.symbol, config.decimals, config.cap)} at a time.`,
      );
      return;
    }
    if (action === "send") {
      if (value > walletBalance(currency)) {
        setPanelError(
          `Insufficient funds. Your ${config.name} balance is ${formatWalletAmount(config.symbol, config.decimals, walletBalance(currency))}.`,
        );
        return;
      }
      if (!panelRecipient.trim()) {
        setPanelError(
          currency === "USD"
            ? "Enter the recipient account number."
            : "Enter the recipient email address.",
        );
        return;
      }
      if (
        currency !== "USD" &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(panelRecipient.trim())
      ) {
        setPanelError("Enter a valid email address.");
        return;
      }
    }

    setPanelSubmitting(true);
    setPanelError(null);
    try {
      const supabase = requireSupabase();
      let message: string;
      if (currency === "USD") {
        if (!checking) throw new Error("Checking account not found.");
        if (action === "add") {
          const { data, error: rpcError } = await supabase.rpc(
            "simulate_deposit",
            {
              p_account_id: checking.id,
              p_amount: value,
              p_description: "Deposit",
            },
          );
          if (rpcError) throw rpcError;
          const newBalance = (data as { new_balance?: number } | null)
            ?.new_balance;
          message = `${formatUsd(value)} added to your USD Wallet.${
            newBalance !== undefined
              ? ` New balance ${formatUsd(Number(newBalance))}.`
              : ""
          }`;
        } else {
          const { data, error: rpcError } = await supabase.rpc(
            "transfer_funds",
            {
              p_from_account_id: checking.id,
              p_to_account_number: panelRecipient.trim(),
              p_amount: value,
              p_description: panelDescription.trim() || null,
            },
          );
          if (rpcError) throw rpcError;
          const result = data as {
            reference?: string;
            new_balance?: number;
          } | null;
          message = `${formatUsd(value)} sent from your USD Wallet.${
            result?.reference
              ? ` Reference ${result.reference.slice(0, 8).toUpperCase()}.`
              : ""
          }${
            result?.new_balance !== undefined
              ? ` New balance ${formatUsd(Number(result.new_balance))}.`
              : ""
          }`;
        }
      } else if (action === "add") {
        const { data, error: rpcError } = await supabase.rpc(
          "add_wallet_funds",
          { p_currency: currency, p_amount: value },
        );
        if (rpcError) throw rpcError;
        const result = data as { new_balance?: number } | null;
        message = `${formatWalletAmount(config.symbol, config.decimals, value)} added to your ${config.name}.${
          result?.new_balance !== undefined
            ? ` New balance ${formatWalletAmount(config.symbol, config.decimals, Number(result.new_balance))}.`
            : ""
        }`;
      } else {
        const { data, error: rpcError } = await supabase.rpc(
          "send_wallet_funds",
          {
            p_currency: currency,
            p_recipient_email: panelRecipient.trim(),
            p_amount: value,
            p_description: panelDescription.trim() || null,
          },
        );
        if (rpcError) throw rpcError;
        const result = data as {
          reference?: string;
          new_balance?: number;
        } | null;
        message = `${formatWalletAmount(config.symbol, config.decimals, value)} sent to ${panelRecipient.trim()}.${
          result?.reference
            ? ` Reference ${result.reference.slice(0, 8).toUpperCase()}.`
            : ""
        }${
          result?.new_balance !== undefined
            ? ` New balance ${formatWalletAmount(config.symbol, config.decimals, Number(result.new_balance))}.`
            : ""
        }`;
      }
      setPanel(null);
      setPanelAmount("");
      setPanelRecipient("");
      setPanelDescription("");
      setNotice(message);
      await load(true);
    } catch (err) {
      setPanelError(friendlyError(err));
    } finally {
      setPanelSubmitting(false);
    }
  }

  function toggleAction(accountId: string, action: MoneyAction) {
    setNotice(null);
    setFormError(null);
    setAmount("");
    setOpenAction((current) =>
      current?.accountId === accountId && current.action === action
        ? null
        : { accountId, action },
    );
  }

  async function submitMoney(account: Account, action: MoneyAction) {
    const value = parseAmount(amount);
    if (value === null) {
      setFormError("Enter a valid amount, for example 250 or 250.50.");
      return;
    }
    if (action === "deposit" && value > 100000) {
      setFormError("You can add up to $100,000 at a time.");
      return;
    }
    if (action === "withdrawal" && value > Number(account.balance)) {
      setFormError(
        `Insufficient funds. Your balance is ${formatUsd(Number(account.balance))}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const rpc =
        action === "deposit" ? "simulate_deposit" : "simulate_withdrawal";
      const { data, error: rpcError } = await requireSupabase().rpc(rpc, {
        p_account_id: account.id,
        p_amount: value,
        p_description: action === "deposit" ? "Deposit" : "Withdrawal",
      });
      if (rpcError) throw rpcError;
      const newBalance = (data as { new_balance?: number } | null)
        ?.new_balance;
      setOpenAction(null);
      setAmount("");
      setNotice(
        action === "deposit"
          ? `${formatUsd(value)} added to your ${account.account_type} account.${
              newBalance !== undefined
                ? ` New balance ${formatUsd(Number(newBalance))}.`
                : ""
            }`
          : `${formatUsd(value)} withdrawn from your ${account.account_type} account.${
              newBalance !== undefined
                ? ` New balance ${formatUsd(Number(newBalance))}.`
                : ""
            }`,
      );
      await load(true);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="All wallet"
        subtitle="All your wallets in one place. Add money or send money from any wallet card."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          {/* Wallet cards */}
          <div className="mt-7 grid items-start gap-5 md:grid-cols-2">
            {[USD_CARD, ...walletTypes.map(configFromType)].map((config) => {
              const Icon = config.icon;
              const isUsd = config.currency === "USD";
              const ready = isUsd || walletsReady;
              const balance = walletBalance(config.currency);
              const reference = walletReference(config.currency);
              const isPanelOpen = panel?.currency === config.currency;
              const panelAction = isPanelOpen ? panel.action : null;
              return (
                <article
                  key={config.currency}
                  className={`min-w-0 overflow-hidden rounded-3xl text-white shadow-lg ${config.gradient}`}
                >
                  <div className="p-6 sm:p-7">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-lg font-bold">
                            {config.name}
                          </h2>
                          <p className="text-sm text-white/75">
                            {config.currency} balance
                          </p>
                        </div>
                      </div>
                      {isUsd && (
                        <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/30">
                          Default
                        </span>
                      )}
                    </div>

                    <p className="mt-5 text-4xl font-extrabold tracking-tight break-words">
                      {formatWalletAmount(
                        config.symbol,
                        config.decimals,
                        ready ? balance : 0,
                      )}
                    </p>
                    {isUsd && savings && (
                      <p className="mt-1.5 text-sm text-white/80">
                        Savings {formatUsd(Number(savings.balance))} ·{" "}
                        {(Number(savings.interest_rate) * 100).toFixed(2)}%
                        APY
                      </p>
                    )}
                    {!ready && (
                      <p className="mt-1.5 text-sm text-white/85">
                        This wallet is being set up. Please check back soon.
                      </p>
                    )}

                    {reference && (
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <span className="min-w-0 rounded-full bg-black/25 px-3 py-2 font-mono text-xs font-semibold break-all ring-1 ring-white/20 sm:text-sm">
                          {reference}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(config.currency, reference)
                          }
                          aria-label={`Copy ${config.name} reference`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-sm font-bold ring-1 ring-white/30 transition hover:bg-white/25"
                        >
                          {copiedId === config.currency ? (
                            <Check className="h-4 w-4" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                          {copiedId === config.currency ? "Copied" : "Copy"}
                        </button>
                      </div>
                    )}

                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => togglePanel(config.currency, "add")}
                        aria-expanded={panelAction === "add"}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow transition hover:bg-white/90"
                      >
                        <Plus className="h-4 w-4 shrink-0" />
                        Add money
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePanel(config.currency, "send")}
                        aria-expanded={panelAction === "send"}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-3 text-sm font-bold text-white ring-1 ring-white/40 transition hover:bg-white/20"
                      >
                        <Send className="h-4 w-4 shrink-0" />
                        Send money
                      </button>
                    </div>
                  </div>

                  {isPanelOpen && panelAction && (
                    <div className="border-t border-white/20 bg-black/25 p-6 sm:p-7">
                      {!ready ? (
                        <p className="text-sm font-semibold text-white/90">
                          The {config.name} is being set up on Nova Bank.
                          Please try again soon.
                        </p>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void submitPanel(config, panelAction);
                          }}
                        >
                          <h3 className="text-base font-bold">
                            {panelAction === "add"
                              ? `Add money to ${config.name}`
                              : `Send money from ${config.name}`}
                          </h3>

                          {panelAction === "send" && (
                            <div className="mt-4">
                              <label
                                htmlFor={`recipient-${config.currency}`}
                                className="mb-1.5 block text-sm font-bold text-white"
                              >
                                {isUsd
                                  ? "Recipient account number"
                                  : "Recipient email address"}
                              </label>
                              <input
                                id={`recipient-${config.currency}`}
                                type={isUsd ? "text" : "email"}
                                inputMode={isUsd ? "numeric" : "email"}
                                autoComplete="off"
                                placeholder={
                                  isUsd
                                    ? "10-digit account number"
                                    : "customer@example.com"
                                }
                                value={panelRecipient}
                                onChange={(e) =>
                                  setPanelRecipient(e.target.value)
                                }
                                className={inputClass}
                              />
                              <p className="mt-1.5 text-xs text-white/75">
                                {isUsd ? (
                                  <>
                                    Sent from your checking account. For saved
                                    beneficiaries, use the{" "}
                                    <Link
                                      to="/app/transfer"
                                      className="font-bold text-white underline"
                                    >
                                      Transfer page
                                    </Link>
                                    .
                                  </>
                                ) : (
                                  "Send to another Nova Bank customer using the email they signed up with."
                                )}
                              </p>
                            </div>
                          )}

                          <div className="mt-4">
                            <label
                              htmlFor={`wallet-amount-${config.currency}`}
                              className="mb-1.5 block text-sm font-bold text-white"
                            >
                              Amount ({config.currency})
                            </label>
                            <input
                              id={`wallet-amount-${config.currency}`}
                              inputMode="decimal"
                              autoComplete="off"
                              placeholder={
                                config.decimals === 0
                                  ? "0"
                                  : `0.${"0".repeat(config.decimals)}`
                              }
                              value={panelAmount}
                              onChange={(e) => setPanelAmount(e.target.value)}
                              className={inputClass}
                              aria-describedby={
                                panelError
                                  ? `wallet-error-${config.currency}`
                                  : undefined
                              }
                            />
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              {config.chips.map((chip) => (
                                <button
                                  key={chip}
                                  type="button"
                                  onClick={() =>
                                    setPanelAmount(String(chip))
                                  }
                                  aria-label={`Set amount to ${formatWalletAmount(config.symbol, config.decimals, chip)}`}
                                  className="min-h-11 rounded-full bg-white/15 px-4 py-2 text-sm font-bold ring-1 ring-white/30 transition hover:bg-white/25"
                                >
                                  {formatWalletAmount(config.symbol, config.decimals, chip)}
                                </button>
                              ))}
                            </div>
                            {panelAction === "send" && (
                              <p className="mt-2 text-xs text-white/75">
                                Available balance{" "}
                                {formatWalletAmount(config.symbol, config.decimals, balance)}
                              </p>
                            )}
                          </div>

                          {panelAction === "send" && (
                            <div className="mt-4">
                              <label
                                htmlFor={`description-${config.currency}`}
                                className="mb-1.5 block text-sm font-bold text-white"
                              >
                                Description (optional)
                              </label>
                              <input
                                id={`description-${config.currency}`}
                                type="text"
                                autoComplete="off"
                                placeholder="What is this for?"
                                value={panelDescription}
                                onChange={(e) =>
                                  setPanelDescription(e.target.value)
                                }
                                className={inputClass}
                              />
                            </div>
                          )}

                          {panelError && (
                            <p
                              id={`wallet-error-${config.currency}`}
                              role="alert"
                              className="mt-3 rounded-2xl bg-rose-500/25 px-4 py-3 text-sm font-semibold text-white ring-1 ring-rose-200/40"
                            >
                              {panelError}
                            </p>
                          )}

                          <div className="mt-5 flex flex-wrap gap-3">
                            <button
                              type="submit"
                              disabled={panelSubmitting}
                              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {panelSubmitting && (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              )}
                              {panelAction === "add"
                                ? "Confirm add money"
                                : "Confirm send"}
                            </button>
                            <button
                              type="button"
                              disabled={panelSubmitting}
                              onClick={() => setPanel(null)}
                              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-6 py-3 text-sm font-bold text-white ring-1 ring-white/40 transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <X className="h-4 w-4" /> Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* USD account details, preserved */}
          <h2 className="mt-10 text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            USD accounts
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Your checking and savings account numbers, balances and recent
            activity.
          </p>

          {accounts.length === 0 && !error ? (
            <div className="mt-5 rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
              No accounts found yet. Accounts are created automatically at
              sign-up once the database schema is installed. See the README.
            </div>
          ) : (
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
              {accounts.map((account) => {
                const isChecking = account.account_type === "checking";
                const isOpen = openAction?.accountId === account.id;
                const action = isOpen ? openAction.action : null;
                const txs = recent[account.id] ?? [];
                return (
                  <article
                    key={account.id}
                    className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white ${
                          isChecking ? "bg-violet-600" : "bg-teal-600"
                        }`}
                      >
                        {isChecking ? (
                          <WalletIcon className="h-5 w-5" />
                        ) : (
                          <PiggyBank className="h-5 w-5" />
                        )}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ${
                          account.status === "active"
                            ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                            : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {account.status}
                      </span>
                    </div>

                    <h3 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100 capitalize">
                      {account.account_type} account
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {account.currency}
                      {!isChecking &&
                        ` · ${(Number(account.interest_rate) * 100).toFixed(2)}% APY`}
                    </p>
                    <p className="mt-3 text-4xl font-extrabold tracking-tight break-words text-slate-900 dark:text-slate-100">
                      {formatUsd(Number(account.balance))}
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <span className="min-w-0 rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-2 font-mono text-sm font-semibold break-all text-slate-700 dark:text-slate-300">
                        {account.account_number}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(account.id, account.account_number)
                        }
                        aria-label={`Copy ${account.account_type} account number`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedId === account.id ? (
                          <Check className="h-4 w-4 text-teal-600 dark:text-teal-300" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copiedId === account.id ? "Copied" : "Copy"}
                      </button>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => toggleAction(account.id, "deposit")}
                        aria-expanded={action === "deposit"}
                        className={primaryButtonClass}
                      >
                        <ArrowDownToLine className="h-4 w-4 shrink-0" />
                        Add funds
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleAction(account.id, "withdrawal")}
                        aria-expanded={action === "withdrawal"}
                        className={secondaryButtonClass}
                      >
                        <ArrowUpFromLine className="h-4 w-4 shrink-0" />
                        Withdraw
                      </button>
                    </div>

                    {isOpen && action && (
                      <form
                        className="mt-5 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitMoney(account, action);
                        }}
                      >
                        <label
                          htmlFor={`amount-${account.id}`}
                          className={labelClass}
                        >
                          {action === "deposit"
                            ? "Amount to add (USD)"
                            : "Amount to withdraw (USD)"}
                        </label>
                        <input
                          id={`amount-${account.id}`}
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="0.00"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          className={inputClass}
                          aria-describedby={
                            formError ? `amount-error-${account.id}` : undefined
                          }
                        />
                        {action === "withdrawal" && (
                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            Available balance{" "}
                            {formatUsd(Number(account.balance))}
                          </p>
                        )}
                        {formError && (
                          <p
                            id={`amount-error-${account.id}`}
                            role="alert"
                            className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-300"
                          >
                            {formError}
                          </p>
                        )}
                        <div className="mt-4 flex flex-wrap gap-3">
                          <button
                            type="submit"
                            disabled={submitting}
                            className={primaryButtonClass}
                          >
                            {submitting && (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            )}
                            {action === "deposit"
                              ? "Confirm deposit"
                              : "Confirm withdrawal"}
                          </button>
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => setOpenAction(null)}
                            className={secondaryButtonClass}
                          >
                            <X className="h-4 w-4" /> Cancel
                          </button>
                        </div>
                      </form>
                    )}

                    <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-4">
                      <div className="flex items-center justify-between gap-3">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          Recent activity
                        </h4>
                        <Link
                          to={`/app/history?account=${account.id}`}
                          className="inline-flex min-h-11 items-center text-sm font-bold text-violet-700 dark:text-violet-300 hover:underline"
                        >
                          View all
                        </Link>
                      </div>
                      {txs.length === 0 ? (
                        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                          No transactions on this account yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                          {txs.map((tx) => (
                            <TransactionRow key={tx.id} tx={tx} />
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Wallet activity for admin-managed wallet types */}
          <h2 className="mt-10 text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Wallet activity
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Recent movements across your extra wallets.
          </p>
          <div className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            {!walletsReady ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Wallets are being set up. Activity will appear here once
                they are ready.
              </p>
            ) : walletTxs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No wallet activity yet. Add money to a wallet above to
                get started.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {walletTxs.map((tx) => {
                  const incoming = Number(tx.amount) >= 0;
                  const txFormat = walletTxFormat(tx.currency, walletTypes);
                  return (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                            incoming
                              ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                              : "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300"
                          }`}
                        >
                          {incoming ? (
                            <ArrowDownLeft className="h-5 w-5" />
                          ) : (
                            <ArrowUpRight className="h-5 w-5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {tx.description ?? WALLET_TX_LABELS[tx.type]}
                          </p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {tx.currency} wallet ·{" "}
                            {WALLET_TX_LABELS[tx.type]} ·{" "}
                            {formatTxDateTime(tx.created_at)}
                          </p>
                          {tx.counterparty && (
                            <p className="truncate text-xs text-slate-400 dark:text-slate-500">
                              {tx.counterparty}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-sm font-bold ${
                            incoming
                              ? "text-teal-700 dark:text-teal-300"
                              : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {incoming ? "+" : ""}
                          {formatWalletAmount(
                            txFormat.symbol,
                            txFormat.decimals,
                            Number(tx.amount),
                          )}
                        </p>
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          Balance{" "}
                          {formatWalletAmount(
                            txFormat.symbol,
                            txFormat.decimals,
                            Number(tx.balance_after),
                          )}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
