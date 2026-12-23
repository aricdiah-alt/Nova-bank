import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bitcoin,
  Check,
  Copy,
  DollarSign,
  Plus,
  Send,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd, formatWalletAmount } from "../lib/format";
import {
  FALLBACK_WALLET_TYPES,
  walletGradientClass,
  walletIcon,
  walletKind,
  walletTxFormat,
} from "../lib/wallets";
import {
  fetchAccounts,
  formatTxDateTime,
  friendlyError,
} from "../lib/banking";
import type {
  Account,
  Wallet,
  WalletTransaction,
  WalletType,
} from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
} from "../components/banking";

interface WalletCardConfig {
  currency: string;
  name: string;
  symbol: string;
  decimals: number;
  icon: LucideIcon;
  gradient: string;
  kind: "fiat" | "crypto";
  network: string | null;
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
  kind: "fiat",
  network: null,
};

function configFromType(type: WalletType): WalletCardConfig {
  return {
    currency: type.code,
    name: type.name,
    symbol: type.symbol,
    decimals: type.decimals,
    icon: walletIcon(type.icon),
    gradient: walletGradientClass(type.gradient),
    kind: walletKind(type),
    network: type.network ?? null,
  };
}

const WALLET_TX_LABELS: Record<WalletTransaction["type"], string> = {
  add: "Money added",
  send: "Sent",
  receive: "Received",
  adjustment: "Admin adjustment",
  convert_in: "Converted in",
  convert_out: "Converted out",
  external: "Sent to other bank",
  deposit_request: "Deposit request",
};

export default function Accounts() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [wallets, setWallets] = useState<Partial<Record<string, Wallet>>>({});
  const [walletTypes, setWalletTypes] =
    useState<WalletType[]>(FALLBACK_WALLET_TYPES);
  const [walletsReady, setWalletsReady] = useState(false);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);


  const checking = accounts.find((a) => a.account_type === "checking");
  const savings = accounts.find((a) => a.account_type === "savings");

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const accts = await fetchAccounts();
        setAccounts(accts);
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
          .limit(1000);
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
      setError(`Copy this reference: ${text}`);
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

  // Fiat types keep their own cards. Every crypto type admin has set
  // up (BTC, USDT TRC20, USDT BEP20 and so on) is grouped under one
  // Crypto Wallet card; the customer picks the exact crypto from a
  // dropdown on the Add money and Send money pages.
  const fiatTypes = walletTypes.filter(
    (type) => walletKind(type) !== "crypto",
  );
  const cryptoTypes = walletTypes.filter(
    (type) => walletKind(type) === "crypto",
  );

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(walletTxs);

  return (
    <div>
      <PageHeader
        title="All wallet"
        subtitle="All your wallets in one place. Add money or send money from any wallet card."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : (
        <>
          {/* Wallet cards */}
          <div className="mt-7 grid items-start gap-5 md:grid-cols-2">
            {[USD_CARD, ...fiatTypes.map(configFromType)].map((config) => {
              const Icon = config.icon;
              const isUsd = config.currency === "USD";
              const ready = isUsd || walletsReady;
              const balance = walletBalance(config.currency);
              const reference = walletReference(config.currency);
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
                            {config.network
                              ? ` · ${config.network} network`
                              : ""}
                          </p>
                        </div>
                      </div>
                      {isUsd ? (
                        <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/30">
                          Default
                        </span>
                      ) : config.kind === "crypto" ? (
                        <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/30">
                          Crypto
                        </span>
                      ) : null}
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
                      <Link
                        to={`/app/wallet/${config.currency}/add`}
                        aria-label={`Add money to ${config.name}`}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow transition hover:bg-white/90"
                      >
                        <Plus className="h-4 w-4 shrink-0" />
                        Add money
                      </Link>
                      <Link
                        to={`/app/wallet/${config.currency}/send`}
                        aria-label={`Send money from ${config.name}`}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-3 text-sm font-bold text-white ring-1 ring-white/40 transition hover:bg-white/20"
                      >
                        <Send className="h-4 w-4 shrink-0" />
                        Send money
                      </Link>
                    </div>
                  </div>

                </article>
              );
            })}

            {/* One grouped Crypto Wallet card for every crypto type
                admin has set up. Add money and Send money open pages
                with a dropdown to select the exact crypto. */}
            <article
              className={`min-w-0 overflow-hidden rounded-3xl text-white shadow-lg ${walletGradientClass("orange")}`}
            >
              <div className="p-6 sm:p-7">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                      <Bitcoin className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-bold">
                        Crypto Wallet
                      </h2>
                      <p className="text-sm text-white/75">
                        {cryptoTypes.length === 0
                          ? "No crypto set up yet"
                          : cryptoTypes.length === 1
                            ? "1 crypto available"
                            : `${cryptoTypes.length} cryptos available`}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/30">
                    Crypto
                  </span>
                </div>

                {cryptoTypes.length === 0 ? (
                  <p className="mt-5 text-sm text-white/85">
                    Nova Bank admin has not set up any crypto yet. Once a
                    crypto like BTC or USDT is added, it will appear here.
                  </p>
                ) : (
                  <ul className="mt-5 space-y-2">
                    {cryptoTypes.map((type) => (
                      <li
                        key={type.code}
                        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-black/25 px-4 py-2.5 ring-1 ring-white/20"
                      >
                        <span className="min-w-0 text-sm font-bold">
                          {type.name}
                          <span className="font-semibold text-white/70">
                            {" "}
                            · {type.code}
                            {type.network ? ` · ${type.network}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-extrabold">
                          {formatWalletAmount(
                            type.symbol,
                            type.decimals,
                            walletsReady ? walletBalance(type.code) : 0,
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {!walletsReady && cryptoTypes.length > 0 && (
                  <p className="mt-3 text-sm text-white/85">
                    This wallet is being set up. Please check back soon.
                  </p>
                )}

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <Link
                    to="/app/wallet/CRYPTO/add"
                    aria-label="Add money to Crypto Wallet"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-bold text-slate-900 shadow transition hover:bg-white/90"
                  >
                    <Plus className="h-4 w-4 shrink-0" />
                    Add money
                  </Link>
                  <Link
                    to="/app/wallet/CRYPTO/send"
                    aria-label="Send money from Crypto Wallet"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-4 py-3 text-sm font-bold text-white ring-1 ring-white/40 transition hover:bg-white/20"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    Send money
                  </Link>
                </div>
              </div>
            </article>
          </div>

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
              <div ref={listRef} className="scroll-mt-24">
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {pageItems.map((tx) => {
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
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                label="Wallet activity"
              />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
