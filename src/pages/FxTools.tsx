import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Loader2, RefreshCw } from "lucide-react";
import {
  ErrorBanner,
  PageHeader,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from "../components/banking";

const CURRENCIES: { code: string; name: string }[] = [
  { code: "USD", name: "US dollar" },
  { code: "EUR", name: "Euro" },
  { code: "GBP", name: "British pound" },
  { code: "NGN", name: "Nigerian naira" },
  { code: "CAD", name: "Canadian dollar" },
  { code: "AUD", name: "Australian dollar" },
  { code: "JPY", name: "Japanese yen" },
  { code: "CHF", name: "Swiss franc" },
  { code: "CNY", name: "Chinese yuan" },
  { code: "ZAR", name: "South African rand" },
  { code: "GHS", name: "Ghanaian cedi" },
  { code: "KES", name: "Kenyan shilling" },
];

/**
 * Indicative offline rates (units per 1 USD), used only when the live
 * rate service cannot be reached. Clearly labelled in the UI.
 */
const FALLBACK_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  NGN: 1550,
  CAD: 1.36,
  AUD: 1.52,
  JPY: 155,
  CHF: 0.88,
  CNY: 7.25,
  ZAR: 18.2,
  GHS: 15.5,
  KES: 129,
};

function formatMoney(amount: number, code: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "JPY" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${code} ${amount.toFixed(2)}`;
  }
}

function formatRate(rate: number): string {
  if (rate >= 100) return rate.toFixed(2);
  if (rate >= 1) return rate.toFixed(4);
  return rate.toFixed(6);
}

export default function FxTools() {
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  const [live, setLive] = useState(false);
  const [rateDate, setRateDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("NGN");

  const loadRates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const symbols = CURRENCIES.map((c) => c.code)
        .filter((code) => code !== "USD")
        .join(",");
      const response = await fetch(
        `https://api.frankfurter.app/latest?from=USD&to=${symbols}`,
      );
      if (!response.ok) throw new Error(`Rate service ${response.status}`);
      const payload = (await response.json()) as {
        date?: string;
        rates?: Record<string, number>;
      };
      if (!payload.rates) throw new Error("Rate service returned no rates");
      setRates({ USD: 1, ...payload.rates });
      setLive(true);
      setRateDate(payload.date ?? null);
    } catch {
      // Graceful fallback: indicative offline rates, clearly labelled.
      setRates(FALLBACK_RATES);
      setLive(false);
      setRateDate(null);
      setError(
        "Live rates could not be reached, so indicative offline rates are shown instead.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRates();
  }, [loadRates]);

  const numericAmount = useMemo(() => {
    const value = Number(amount.replace(/[,\s]/g, ""));
    return Number.isFinite(value) && value >= 0 ? value : null;
  }, [amount]);

  const rate = useMemo(() => {
    if (!rates || !rates[from] || !rates[to]) return null;
    return rates[to] / rates[from];
  }, [rates, from, to]);

  const converted =
    numericAmount !== null && rate !== null ? numericAmount * rate : null;

  function swap() {
    setFrom(to);
    setTo(from);
  }

  return (
    <div>
      <PageHeader
        title="FX tools"
        subtitle="Convert between US dollars and major currencies. Your Nova Bank accounts always stay in USD."
      />

      {error && (
        <ErrorBanner message={error} onRetry={() => void loadRates()} />
      )}

      <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Currency converter
          </h2>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-bold ${
              live
                ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
                : "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300"
            }`}
          >
            {loading
              ? "Loading rates"
              : live
                ? `Live rates${rateDate ? ` · ${rateDate}` : ""}`
                : "Indicative offline rates"}
          </span>
        </div>

        <div className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <div>
            <label htmlFor="fx-from" className={labelClass}>
              From
            </label>
            <select
              id="fx-from"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className={inputClass}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={swap}
            aria-label="Swap currencies"
            className="mx-auto flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300 shadow-sm transition hover:bg-violet-50 dark:hover:bg-violet-950 focus:outline-none focus:ring-2 focus:ring-violet-300"
          >
            <ArrowLeftRight className="h-5 w-5" />
          </button>
          <div>
            <label htmlFor="fx-to" className={labelClass}>
              To
            </label>
            <select
              id="fx-to"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className={inputClass}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-5">
          <label htmlFor="fx-amount" className={labelClass}>
            Amount in {from}
          </label>
          <input
            id="fx-amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>

        <div
          className="nova-gradient mt-6 rounded-3xl p-6 text-white shadow-lg shadow-violet-600/25"
          aria-live="polite"
        >
          {loading ? (
            <p className="flex items-center gap-2 font-semibold">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading rates
            </p>
          ) : numericAmount === null ? (
            <p className="font-semibold">
              Enter a valid amount to see the conversion.
            </p>
          ) : converted === null || rate === null ? (
            <p className="font-semibold">
              Rates for this pair are not available right now.
            </p>
          ) : (
            <>
              <p className="text-sm font-semibold text-white/80">
                {formatMoney(numericAmount, from)} =
              </p>
              <p className="mt-1 text-4xl font-extrabold tracking-tight break-words">
                {formatMoney(converted, to)}
              </p>
              <p className="mt-2 text-sm text-white/80">
                1 {from} = {formatRate(rate)} {to}
                {rate !== 0 &&
                  ` · 1 ${to} = ${formatRate(1 / rate)} ${from}`}
              </p>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadRates()}
          disabled={loading}
          className={`${secondaryButtonClass} mt-5`}
        >
          <RefreshCw
            className={`h-4 w-4 shrink-0 ${loading ? "animate-spin" : ""}`}
          />
          Refresh rates
        </button>
      </section>

      <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
          Rates against 1 USD
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {live
            ? "Live mid-market rates for guidance only. The rate you get on a real exchange can differ."
            : "Indicative offline rates for guidance only. Refresh when you are back online for live rates."}
        </p>
        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-300" />
            Loading rates
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {CURRENCIES.filter((c) => c.code !== "USD").map((c) => {
              const value = rates?.[c.code];
              return (
                <li
                  key={c.code}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFrom("USD");
                      setTo(c.code);
                    }}
                    className="flex min-h-11 min-w-0 items-center gap-3 text-left focus:outline-none focus:ring-2 focus:ring-violet-300 rounded-xl px-1"
                    aria-label={`Convert USD to ${c.name}`}
                  >
                    <span className="flex h-10 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950 text-xs font-extrabold text-violet-700 dark:text-violet-300">
                      {c.code}
                    </span>
                    <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {c.name}
                    </span>
                  </button>
                  <span className="shrink-0 text-right">
                    <span className="block font-extrabold text-slate-900 dark:text-slate-100">
                      {value !== undefined ? formatRate(value) : "Not available"}
                    </span>
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      per 1 USD
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 text-xs text-slate-400 dark:text-slate-500">
          Rates are indicative and for planning only. Nova Bank accounts hold
          USD, and converting here does not move or exchange any money.
        </p>
      </section>
    </div>
  );
}
