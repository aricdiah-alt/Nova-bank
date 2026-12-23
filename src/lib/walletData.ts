import { fetchAccounts } from "./banking";
import { requireSupabase } from "./supabase";
import {
  FALLBACK_WALLET_TYPES,
  walletCap,
  walletKind,
} from "./wallets";
import type {
  Account,
  Wallet,
  WalletKind,
  WalletType,
} from "./types";

/**
 * One wallet as the Add and Send pages need it: the USD default wallet
 * (checking account) or an admin-managed wallet type with the signed-in
 * customer's balance and reference.
 */
export interface WalletContext {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  kind: WalletKind;
  network: string | null;
  depositAddress: string | null;
  instructions: string | null;
  gradient: string;
  icon: string | null;
  cap: number;
  isUsd: boolean;
  balance: number;
  reference: string | null;
  /** Checking account id, for USD money movement. */
  checkingId: string | null;
  /** False when the wallet tables are not set up in the database yet. */
  ready: boolean;
}

export interface WalletData {
  accounts: Account[];
  types: WalletType[];
  wallets: Partial<Record<string, Wallet>>;
  walletsReady: boolean;
  /** True when wallet_types exists (Phase 13 SQL has run). */
  typesReady: boolean;
}

export const USD_WALLET: Omit<
  WalletContext,
  "balance" | "reference" | "checkingId" | "ready"
> = {
  code: "USD",
  name: "USD Wallet",
  symbol: "$",
  decimals: 2,
  kind: "fiat",
  network: null,
  depositAddress: null,
  instructions: null,
  gradient: "navy",
  icon: "dollar",
  cap: 100000,
  isUsd: true,
};

export function contextFromType(
  type: WalletType,
  wallet: Wallet | undefined,
  walletsReady: boolean,
): WalletContext {
  return {
    code: type.code,
    name: type.name,
    symbol: type.symbol,
    decimals: type.decimals,
    kind: walletKind(type),
    network: type.network ?? null,
    depositAddress: type.deposit_address?.trim()
      ? type.deposit_address.trim()
      : null,
    instructions: type.instructions?.trim() ? type.instructions.trim() : null,
    gradient: type.gradient,
    icon: type.icon,
    cap: walletCap(type),
    isUsd: false,
    balance: Number(wallet?.balance ?? 0),
    reference: wallet?.wallet_ref ?? null,
    checkingId: null,
    ready: walletsReady,
  };
}

/**
 * Load accounts, active wallet types and the customer's wallets.
 * Degrades gracefully before the Phase 12/13/14 SQL has run: USD keeps
 * working, the Phase 12 Euro, Pounds and Crypto cards stay as fallback,
 * and Phase 14 fields simply come back empty.
 */
export async function loadWalletData(): Promise<WalletData> {
  const supabase = requireSupabase();
  const accounts = await fetchAccounts().catch(() => [] as Account[]);

  let types = FALLBACK_WALLET_TYPES;
  let typesReady = false;
  try {
    const { data, error } = await supabase
      .from("wallet_types")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("code", { ascending: true });
    if (error) throw error;
    types = (data as WalletType[] | null) ?? [];
    typesReady = true;
  } catch {
    types = FALLBACK_WALLET_TYPES;
  }

  let wallets: Partial<Record<string, Wallet>> = {};
  let walletsReady = false;
  try {
    const { data, error } = await supabase.rpc("ensure_wallets");
    if (error) throw error;
    const rows = (data as Wallet[] | null) ?? [];
    wallets = Object.fromEntries(rows.map((w) => [w.currency, w]));
    walletsReady = true;
  } catch {
    walletsReady = false;
  }

  return { accounts, types, wallets, walletsReady, typesReady };
}

/** Build the context for one wallet code from loaded data. */
export function walletContext(
  data: WalletData,
  code: string,
): WalletContext | null {
  const upper = code.toUpperCase();
  if (upper === "USD") {
    const checking = data.accounts.find(
      (a) => a.account_type === "checking",
    );
    return {
      ...USD_WALLET,
      balance: Number(checking?.balance ?? 0),
      reference: checking?.account_number ?? null,
      checkingId: checking?.id ?? null,
      ready: true,
    };
  }
  const type = data.types.find((t) => t.code === upper);
  if (!type) return null;
  return contextFromType(type, data.wallets[upper], data.walletsReady);
}

/**
 * Route code for the grouped Crypto Wallet. All active crypto types
 * admin has set up (BTC, USDT TRC20, USDT BEP20 and so on) live under
 * one Crypto Wallet card; the Add and Send pages use this code and let
 * the customer pick the exact crypto from a dropdown.
 */
export const CRYPTO_GROUP_CODE = "CRYPTO";

/** Every active crypto wallet type admin has set up, with balances. */
export function cryptoWalletContexts(data: WalletData): WalletContext[] {
  return data.types
    .filter((type) => walletKind(type) === "crypto")
    .map((type) =>
      contextFromType(type, data.wallets[type.code], data.walletsReady),
    );
}

/** Every wallet the customer can pick: USD first, then active types. */
export function allWalletContexts(data: WalletData): WalletContext[] {
  const usd = walletContext(data, "USD");
  const rest = data.types.map((type) =>
    contextFromType(type, data.wallets[type.code], data.walletsReady),
  );
  return usd ? [usd, ...rest] : rest;
}
