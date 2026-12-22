/**
 * Conversion rates between Nova Bank wallets.
 *
 * Every currency is valued in USD (usdPerUnit), so the rate from A to B
 * is usdPerUnit[A] / usdPerUnit[B]. Fiat rates come from the free
 * Frankfurter service (same as FX tools), crypto prices from the free
 * CoinGecko public API. If either service cannot be reached, indicative
 * fallback values are used and clearly labelled in the UI, so conversion
 * never blocks entirely. USDT and other stablecoins fall back to 1 USD.
 */

export interface RateTable {
  /** USD value of one unit of each base code, for example EUR: 1.087. */
  usdPerUnit: Record<string, number>;
  /** True when at least one live service answered. */
  live: boolean;
  /** Human label for where the rates came from. */
  source: string;
  /** When the rates were fetched, for display. */
  fetchedAt: Date;
}

/** Base code for rate lookup: USDT-TRC20 and USDT-BEP20 both price as USDT. */
export function baseCode(code: string): string {
  return code.toUpperCase().split("-")[0];
}

/** Indicative USD values, used only when live services cannot be reached. */
const FALLBACK_USD_PER_UNIT: Record<string, number> = {
  USD: 1,
  EUR: 1.087,
  GBP: 1.266,
  NGN: 0.000645,
  CAD: 0.735,
  AUD: 0.658,
  JPY: 0.00645,
  CHF: 1.136,
  CNY: 0.138,
  ZAR: 0.055,
  GHS: 0.0645,
  KES: 0.00775,
  BTC: 97000,
  ETH: 3400,
  USDT: 1,
  USDC: 1,
  BNB: 650,
  SOL: 180,
  XRP: 2.4,
  DOGE: 0.32,
  LTC: 100,
  TRX: 0.27,
  ADA: 0.95,
  MATIC: 0.45,
  DOT: 7,
  LINK: 22,
};

const FIAT_CODES = [
  "EUR",
  "GBP",
  "NGN",
  "CAD",
  "AUD",
  "JPY",
  "CHF",
  "CNY",
  "ZAR",
  "GHS",
  "KES",
];

const COINGECKO_IDS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  USDT: "tether",
  USDC: "usd-coin",
  BNB: "binancecoin",
  SOL: "solana",
  XRP: "ripple",
  DOGE: "dogecoin",
  LTC: "litecoin",
  TRX: "tron",
  ADA: "cardano",
  MATIC: "matic-network",
  DOT: "polkadot",
  LINK: "chainlink",
};

/**
 * Fetch rates for the given wallet codes. Always resolves: live values
 * where a service answered, indicative fallbacks otherwise.
 */
export async function fetchRates(codes: string[]): Promise<RateTable> {
  const bases = [...new Set(codes.map(baseCode))];
  const usdPerUnit: Record<string, number> = { ...FALLBACK_USD_PER_UNIT };
  const sources: string[] = [];

  const fiatWanted = bases.filter((code) => FIAT_CODES.includes(code));
  const cryptoWanted = bases.filter((code) => code in COINGECKO_IDS);

  const fiatPromise = (async () => {
    if (fiatWanted.length === 0) return;
    const response = await fetch(
      `https://api.frankfurter.app/latest?from=USD&to=${fiatWanted.join(",")}`,
    );
    if (!response.ok) throw new Error(`Rate service ${response.status}`);
    const payload = (await response.json()) as {
      rates?: Record<string, number>;
    };
    if (!payload.rates) throw new Error("Rate service returned no rates");
    for (const [code, perUsd] of Object.entries(payload.rates)) {
      if (perUsd > 0) usdPerUnit[code] = 1 / perUsd;
    }
    sources.push("Frankfurter fiat rates");
  })();

  const cryptoPromise = (async () => {
    if (cryptoWanted.length === 0) return;
    const ids = cryptoWanted.map((code) => COINGECKO_IDS[code]).join(",");
    const response = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`,
    );
    if (!response.ok) throw new Error(`Crypto rate service ${response.status}`);
    const payload = (await response.json()) as Record<
      string,
      { usd?: number }
    >;
    let any = false;
    for (const code of cryptoWanted) {
      const price = payload[COINGECKO_IDS[code]]?.usd;
      if (price && price > 0) {
        usdPerUnit[code] = price;
        any = true;
      }
    }
    if (!any) throw new Error("Crypto rate service returned no prices");
    sources.push("CoinGecko crypto prices");
  })();

  await Promise.allSettled([fiatPromise, cryptoPromise]);

  return {
    usdPerUnit,
    live: sources.length > 0,
    source:
      sources.length > 0
        ? sources.join(" and ")
        : "Indicative offline rates",
    fetchedAt: new Date(),
  };
}

/**
 * Units of destination per 1 unit of source, or null when either side
 * has no known value.
 */
export function conversionRate(
  table: RateTable | null,
  fromCode: string,
  toCode: string,
): number | null {
  if (!table) return null;
  const from = table.usdPerUnit[baseCode(fromCode)];
  const to = table.usdPerUnit[baseCode(toCode)];
  if (!from || !to || from <= 0 || to <= 0) return null;
  return from / to;
}

export function formatRate(rate: number): string {
  if (rate >= 1000)
    return rate.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (rate >= 100) return rate.toFixed(2);
  if (rate >= 1) return rate.toFixed(4);
  if (rate >= 0.0001) return rate.toFixed(6);
  return rate.toPrecision(4);
}
