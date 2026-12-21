import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calculator, Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import type { LoanPlan } from "../lib/types";

/**
 * Public Bank Loan Calculator.
 *
 * The interest percentage is NEVER hardcoded here. Plans (including each
 * plan's interest_rate, calculation method, duration and amount limits) are
 * fetched from the loan_plans table on every mount, so a rate change made
 * in the Admin Dashboard is what the next visitor calculates with.
 */

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  NGN: "₦",
  CAD: "$",
  AUD: "$",
  JPY: "¥",
  CHF: "CHF ",
  CNY: "¥",
  ZAR: "R",
  GHS: "GH₵",
  KES: "KSh ",
};

function currencySymbol(currency: string): string {
  return CURRENCY_SYMBOLS[currency.toUpperCase()] ?? `${currency} `;
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(amount);
  } catch {
    return `${currencySymbol(currency)}${amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

function formatRate(rate: number): string {
  return `${Number(rate).toLocaleString("en-US", {
    maximumFractionDigits: 4,
  })}%`;
}

function roundCents(value: number): number {
  return Math.round(value * 100) / 100;
}

interface Calculation {
  interest: number;
  totalPayable: number;
  monthly: number;
}

function calculate(plan: LoanPlan, amount: number): Calculation {
  const rate = Number(plan.interest_rate);
  const months = Math.max(1, Math.round(Number(plan.duration_months)));
  if (plan.calculation_method === "amortized") {
    // Rate is an annual percentage; standard amortized monthly payment.
    const r = rate / 100 / 12;
    const monthly =
      r === 0 ? amount / months : (amount * r) / (1 - Math.pow(1 + r, -months));
    const totalPayable = roundCents(monthly * months);
    return {
      interest: roundCents(totalPayable - amount),
      totalPayable,
      monthly: roundCents(monthly),
    };
  }
  // Flat rate: interest on the original amount for the whole term.
  const interest = roundCents((amount * rate) / 100);
  const totalPayable = roundCents(amount + interest);
  return {
    interest,
    totalPayable,
    monthly: roundCents(totalPayable / months),
  };
}

type LoadState = "loading" | "ready" | "unavailable";

export default function LoanCalculator() {
  const [plans, setPlans] = useState<LoanPlan[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [amountRaw, setAmountRaw] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadPlans() {
      if (!supabase) {
        if (!cancelled) setLoadState("unavailable");
        return;
      }
      const { data, error } = await supabase
        .from("loan_plans")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (cancelled) return;
      if (error) {
        // Table missing (Phase 7 SQL not run yet) or offline: degrade
        // gracefully instead of breaking the landing page.
        setLoadState("unavailable");
        return;
      }
      setPlans((data as LoanPlan[] | null) ?? []);
      setLoadState("ready");
    }
    void loadPlans();
    return () => {
      cancelled = true;
    };
  }, []);

  const plan = useMemo(
    () => plans.find((item) => item.id === selectedPlanId) ?? null,
    [plans, selectedPlanId],
  );

  const amount = useMemo(() => {
    const cleaned = amountRaw.replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
    const value = Number(cleaned);
    return Number.isFinite(value) && value > 0 ? value : null;
  }, [amountRaw]);

  const amountError = useMemo(() => {
    if (!plan || amountRaw.trim() === "") return null;
    if (amount === null) return "Enter a valid amount, for example 1,000.";
    if (amount < Number(plan.min_amount)) {
      return `The minimum for ${plan.name} is ${formatMoney(Number(plan.min_amount), plan.currency)}.`;
    }
    if (amount > Number(plan.max_amount)) {
      return `The maximum for ${plan.name} is ${formatMoney(Number(plan.max_amount), plan.currency)}.`;
    }
    return null;
  }, [plan, amount, amountRaw]);

  const result =
    plan && amount !== null && !amountError ? calculate(plan, amount) : null;
  const currency = plan?.currency ?? "USD";

  const darkInputClass =
    "min-h-12 w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-base font-semibold text-white shadow-inner outline-none transition placeholder:text-slate-500 focus:border-orange-400 focus:ring-2 focus:ring-orange-400/40 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section className="bg-white py-12 sm:py-16 lg:py-20 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-5 lg:px-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3.5 py-1.5 text-[11px] font-extrabold tracking-widest text-orange-600 uppercase sm:text-xs dark:bg-orange-950 dark:text-orange-300">
            <Calculator className="h-3.5 w-3.5 shrink-0" />
            Loan Calculator
          </span>
          <h2 className="mt-4 text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl dark:text-slate-100">
            Bank Loan Calculator
          </h2>
          <p className="mx-auto mt-3 max-w-xl leading-relaxed text-slate-600 dark:text-slate-300">
            Pick a loan plan, enter an amount, and see exactly what you would
            repay.
          </p>
        </div>

        <div className="mt-8 rounded-[1.75rem] bg-[#101828] p-5 shadow-2xl shadow-slate-900/30 ring-1 ring-white/10 sm:mt-10 sm:rounded-[2rem] sm:p-8">
          {loadState === "loading" ? (
            <p className="flex items-center justify-center gap-2 py-10 text-sm font-semibold text-slate-300">
              <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
              Loading loan plans...
            </p>
          ) : loadState === "unavailable" ? (
            <p
              role="status"
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm leading-relaxed text-slate-300"
            >
              The loan calculator is being set up and is not available right
              now. Please check back shortly, or open an account to see our
              loan options in your dashboard.
            </p>
          ) : plans.length === 0 ? (
            <p
              role="status"
              className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-center text-sm leading-relaxed text-slate-300"
            >
              No loan plans are available right now.
            </p>
          ) : (
            <>
              <div>
                <label
                  htmlFor="loan-plan"
                  className="text-sm font-bold text-white"
                >
                  Loan Plan
                </label>
                <select
                  id="loan-plan"
                  value={selectedPlanId}
                  onChange={(event) => setSelectedPlanId(event.target.value)}
                  className={`${darkInputClass} mt-2 appearance-none [&>option]:text-slate-900`}
                >
                  <option value="">Select a loan plan</option>
                  {plans.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {formatRate(Number(item.interest_rate))}{" "}
                      · {item.duration_months} months
                    </option>
                  ))}
                </select>
                {plan?.description ? (
                  <p className="mt-2 text-sm text-slate-400">
                    {plan.description}
                  </p>
                ) : null}
              </div>

              <div className="mt-5">
                <label
                  htmlFor="loan-amount"
                  className="text-sm font-bold text-white"
                >
                  Loan Amount
                </label>
                <div className="relative mt-2">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-base font-bold text-slate-400"
                  >
                    {currencySymbol(currency)}
                  </span>
                  <input
                    id="loan-amount"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={amountRaw}
                    disabled={!plan}
                    onChange={(event) => setAmountRaw(event.target.value)}
                    placeholder={plan ? "1,000" : ""}
                    aria-describedby="loan-amount-help"
                    aria-invalid={amountError ? true : undefined}
                    className={`${darkInputClass} pl-9`}
                  />
                </div>
                <p
                  id="loan-amount-help"
                  role={amountError ? "alert" : undefined}
                  className={`mt-2 text-sm ${
                    amountError ? "font-semibold text-orange-300" : "text-slate-400"
                  }`}
                >
                  {!plan
                    ? "Select a loan plan to enter an amount."
                    : (amountError ??
                      `Between ${formatMoney(Number(plan.min_amount), plan.currency)} and ${formatMoney(Number(plan.max_amount), plan.currency)}.`)}
                </p>
              </div>

              {plan && (
                <p className="mt-4 text-sm text-slate-400">
                  {plan.name}: {formatRate(Number(plan.interest_rate))}{" "}
                  interest, {plan.duration_months} months,{" "}
                  {plan.calculation_method === "amortized"
                    ? "amortized repayments"
                    : "flat rate"}
                  , {formatMoney(Number(plan.min_amount), plan.currency)} to{" "}
                  {formatMoney(Number(plan.max_amount), plan.currency)}.
                </p>
              )}

              <div className="mt-6 border-t border-white/10 pt-6">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <p className="text-sm font-bold text-white">
                    Total Payable Amount
                  </p>
                  <p
                    aria-live="polite"
                    className="text-3xl font-extrabold tracking-tight text-orange-400 sm:text-4xl"
                  >
                    {result
                      ? formatMoney(result.totalPayable, currency)
                      : formatMoney(0, currency)}
                  </p>
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-slate-400">Loan Amount</dt>
                    <dd className="mt-1 font-bold break-words text-white">
                      {result && amount !== null
                        ? formatMoney(amount, currency)
                        : formatMoney(0, currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Interest Amount</dt>
                    <dd className="mt-1 font-bold break-words text-white">
                      {result
                        ? formatMoney(result.interest, currency)
                        : formatMoney(0, currency)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Interest Rate</dt>
                    <dd className="mt-1 font-bold text-white">
                      {plan ? formatRate(Number(plan.interest_rate)) : "0%"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Monthly Repayment</dt>
                    <dd className="mt-1 font-bold break-words text-white">
                      {result
                        ? formatMoney(result.monthly, currency)
                        : formatMoney(0, currency)}
                    </dd>
                  </div>
                </dl>
                {plan && (
                  <p className="mt-4 text-xs leading-relaxed text-slate-500">
                    Repayable over {plan.duration_months} monthly payments.
                    Final terms are confirmed when your loan is approved.
                  </p>
                )}
              </div>

              <Link
                to="/signup"
                className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-orange-500 px-8 py-3.5 text-base font-extrabold text-white shadow-xl shadow-orange-500/25 transition hover:bg-orange-400 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-orange-400 active:scale-[0.99]"
              >
                Open an account to apply
                <ArrowRight className="h-5 w-5 shrink-0" />
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
