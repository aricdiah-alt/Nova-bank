const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatUsd(amount: number): string {
  return usd.format(amount);
}

/**
 * Format a wallet balance or amount from the wallet type the admin
 * configured: its symbol plus its decimal places. Fiat-style wallets
 * (up to two decimals) always show every decimal place, for example
 * €250.00. High-decimal wallets trim trailing zeros, for example
 * ₿0.01.
 */
export function formatWalletAmount(
  symbol: string,
  decimals: number,
  amount: number,
): string {
  const places = Math.min(8, Math.max(0, Math.trunc(decimals)));
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: places <= 2 ? places : 0,
    maximumFractionDigits: places,
  }).format(Math.abs(amount));
  return `${amount < 0 ? "-" : ""}${symbol}${formatted}`;
}
