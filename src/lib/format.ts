import type { WalletCurrency } from "./types";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatUsd(amount: number): string {
  return usd.format(amount);
}

export const CURRENCY_SYMBOLS: Record<WalletCurrency, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  BTC: "₿",
};

const fiatFormatters: Record<string, Intl.NumberFormat> = {
  USD: usd,
  EUR: new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
  }),
  GBP: new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "GBP",
  }),
};

/**
 * Format a wallet balance or amount. Fiat currencies show two decimal
 * places with their symbol. BTC shows up to eight decimal places with
 * trailing zeros trimmed, for example ₿0.01.
 */
export function formatWalletAmount(
  currency: WalletCurrency,
  amount: number,
): string {
  if (currency === "BTC") {
    const fixed = Math.abs(amount).toFixed(8);
    const trimmed = fixed.includes(".")
      ? fixed.replace(/0+$/, "").replace(/\.$/, "")
      : fixed;
    return `${amount < 0 ? "-" : ""}₿${trimmed}`;
  }
  return fiatFormatters[currency].format(amount);
}
