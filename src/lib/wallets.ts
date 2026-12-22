import {
  Banknote,
  Bitcoin,
  Coins,
  DollarSign,
  Euro,
  Gem,
  Globe,
  Landmark,
  PoundSterling,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { WalletKind, WalletType } from "./types";

/**
 * Shared wallet presentation presets. Wallet types themselves are
 * admin-managed data from public.wallet_types; the admin only picks a
 * colour and icon preset key, which the frontend maps to a card style
 * here. Unknown keys fall back safely.
 */

export interface WalletGradientPreset {
  key: string;
  label: string;
  /** Full Tailwind class string, kept literal so it is never purged. */
  className: string;
}

export const WALLET_GRADIENTS: WalletGradientPreset[] = [
  {
    key: "navy",
    label: "Navy and gold",
    className:
      "bg-[linear-gradient(135deg,#13294b_0%,#1d3a66_55%,#8a6d1f_130%)]",
  },
  {
    key: "blue",
    label: "Blue",
    className:
      "bg-[linear-gradient(135deg,#1e3a8a_0%,#2563eb_60%,#0ea5e9_130%)]",
  },
  {
    key: "violet",
    label: "Violet",
    className:
      "bg-[linear-gradient(135deg,#4c1d95_0%,#7c3aed_60%,#c026d3_130%)]",
  },
  {
    key: "orange",
    label: "Orange and black",
    className:
      "bg-[linear-gradient(135deg,#171717_0%,#431407_55%,#ea580c_130%)]",
  },
  {
    key: "teal",
    label: "Teal",
    className:
      "bg-[linear-gradient(135deg,#042f2e_0%,#0f766e_60%,#2dd4bf_130%)]",
  },
  {
    key: "rose",
    label: "Rose",
    className:
      "bg-[linear-gradient(135deg,#4c0519_0%,#be123c_60%,#fb7185_130%)]",
  },
  {
    key: "slate",
    label: "Slate",
    className:
      "bg-[linear-gradient(135deg,#0f172a_0%,#334155_60%,#64748b_130%)]",
  },
];

export function walletGradientClass(key: string | null | undefined): string {
  return (
    WALLET_GRADIENTS.find((preset) => preset.key === key)?.className ??
    WALLET_GRADIENTS[WALLET_GRADIENTS.length - 1].className
  );
}

export interface WalletIconPreset {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const WALLET_ICONS: WalletIconPreset[] = [
  { key: "wallet", label: "Wallet", icon: Wallet },
  { key: "euro", label: "Euro", icon: Euro },
  { key: "pound", label: "Pounds", icon: PoundSterling },
  { key: "bitcoin", label: "Bitcoin", icon: Bitcoin },
  { key: "dollar", label: "Dollar", icon: DollarSign },
  { key: "coins", label: "Coins", icon: Coins },
  { key: "banknote", label: "Banknote", icon: Banknote },
  { key: "globe", label: "Globe", icon: Globe },
  { key: "gem", label: "Gem", icon: Gem },
  { key: "landmark", label: "Bank", icon: Landmark },
];

export function walletIcon(key: string | null | undefined): LucideIcon {
  return WALLET_ICONS.find((preset) => preset.key === key)?.icon ?? Wallet;
}

const STABLECOIN_BASES = ["USDT", "USDC", "DAI", "BUSD"];

/** Quick amount chips suited to the wallet's decimal places. */
export function walletChips(decimals: number, code = ""): number[] {
  if (STABLECOIN_BASES.includes(code.toUpperCase().split("-")[0])) {
    return [10, 50, 100, 500];
  }
  if (decimals > 2) return [0.001, 0.01, 0.05, 0.1];
  if (decimals === 0) return [100, 500, 1000, 5000];
  return [10, 50, 100, 500];
}

/** Per-transaction cap: the admin's setting, else the database default. */
export function walletCap(type: WalletType): number {
  if (type.max_add_amount !== null && Number(type.max_add_amount) > 0) {
    return Number(type.max_add_amount);
  }
  const base = type.code.toUpperCase().split("-")[0];
  if (STABLECOIN_BASES.includes(base)) return 100000;
  return type.decimals > 2 ? 5 : 100000;
}

/**
 * Fallback used only until db/phase13-admin-wallets.sql has run: if the
 * wallet_types table does not exist yet, the All wallet page keeps
 * showing the Phase 12 Euro, Pounds and Crypto cards. Once the table
 * exists it is used exclusively, even when it returns no active types.
 */
export const FALLBACK_WALLET_TYPES: WalletType[] = [
  {
    id: "fallback-eur",
    code: "EUR",
    name: "Euro Wallet",
    symbol: "€",
    decimals: 2,
    gradient: "blue",
    icon: "euro",
    sort_order: 1,
    is_active: true,
    max_add_amount: null,
    kind: "fiat",
    network: null,
    deposit_address: null,
    account_format: "standard",
    instructions: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "fallback-gbp",
    code: "GBP",
    name: "Pounds Wallet",
    symbol: "£",
    decimals: 2,
    gradient: "violet",
    icon: "pound",
    sort_order: 2,
    is_active: true,
    max_add_amount: null,
    kind: "fiat",
    network: null,
    deposit_address: null,
    account_format: "standard",
    instructions: null,
    created_at: "",
    updated_at: "",
  },
  {
    id: "fallback-btc",
    code: "BTC",
    name: "Crypto Wallet",
    symbol: "₿",
    decimals: 8,
    gradient: "orange",
    icon: "bitcoin",
    sort_order: 3,
    is_active: true,
    max_add_amount: null,
    kind: "crypto",
    network: "Bitcoin",
    deposit_address: null,
    account_format: "crypto",
    instructions: null,
    created_at: "",
    updated_at: "",
  },
];

/**
 * Symbol and decimals for a wallet activity row. Activity history is
 * kept after a type is deleted, so unknown codes fall back to showing
 * the code itself.
 */
export function walletTxFormat(
  code: string,
  types: WalletType[],
): { symbol: string; decimals: number } {
  const type =
    types.find((item) => item.code === code) ??
    FALLBACK_WALLET_TYPES.find((item) => item.code === code);
  if (type) return { symbol: type.symbol, decimals: type.decimals };
  return { symbol: `${code} `, decimals: code === "BTC" ? 8 : 2 };
}

/**
 * Wallet kind. Before the Phase 14 SQL runs the kind column does not
 * exist, so infer: BTC and high-decimal wallets are crypto, the rest
 * fiat. Once the column exists the admin setting wins.
 */
export function walletKind(type: WalletType): WalletKind {
  if (type.kind === "crypto" || type.kind === "fiat") return type.kind;
  return type.code === "BTC" || type.decimals > 2 ? "crypto" : "fiat";
}

export const WALLET_ACCOUNT_FORMATS: {
  key: string;
  label: string;
  example: string;
}[] = [
  { key: "standard", label: "Standard code reference", example: "EUR-8K2QX4" },
  { key: "numeric10", label: "10-digit numeric", example: "4829103756" },
  { key: "iban", label: "IBAN style", example: "EUR12 3456 7890 1234 5678" },
  { key: "crypto", label: "Crypto address style", example: "bc1q8k2qx4..." },
];
