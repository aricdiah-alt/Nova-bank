import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Tag } from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import type { LoanPlan, SavingsPlan } from "../lib/types";

/**
 * Public "Our Plans" section with DPS / FDR / Loan tabs.
 *
 * Nothing here is hardcoded: DPS and FDR products come from the
 * savings_plans catalogue and loan products from loan_plans, both managed
 * in the Admin Dashboard and fetched fresh on every mount. Only active
 * plans are returned to visitors (enforced again by row-level security).
 * Changing a rate, amount or duration in admin is what the next visitor
 * sees.
 */

type PlanTab = "dps" | "fdr" | "loan";

const TABS: { id: PlanTab; label: string }[] = [
  { id: "dps", label: "DPS" },
  { id: "fdr", label: "FDR" },
  { id: "loan", label: "Loan" },
];

type LoadState = "loading" | "ready" | "unavailable";

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

/** Header amounts read cleanly: $50 rather than $50.00. */
function formatHeaderMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-US")}`;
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

/** Nearest supported term (months) on the customer FDR page. */
function nearestFdrTermMonths(durationDays: number): number {
  const months = durationDays / 30;
  return [3, 6, 12, 24].reduce((best, option) =>
    Math.abs(option - months) < Math.abs(best - months) ? option : best,
  );
}

interface ChecklistRow {
  label: string;
  value: string;
}

function savingsChecklist(plan: SavingsPlan): ChecklistRow[] {
  const amount = Number(plan.amount);
  const rate = Number(plan.interest_rate);
  const rows: ChecklistRow[] = [
    { label: "Interest Rate", value: formatRate(rate) },
  ];
  if (plan.category === "dps") {
    const installments = plan.installments ?? 0;
    const allDeposits = roundCents(amount * installments);
    // Final maturity: all deposits plus simple interest at the plan rate
    // on the total deposited.
    const maturity = roundCents(allDeposits * (1 + rate / 100));
    if (plan.installments !== null) {
      rows.push({
        label: "Number of Installments",
        value: String(plan.installments),
      });
    }
    rows.push({
      label: "Per Installment",
      value: formatMoney(amount, plan.currency),
    });
    if (plan.installment_slice !== null) {
      rows.push({
        label: "Installment Slice",
        value: formatMoney(Number(plan.installment_slice), plan.currency),
      });
    }
    if (plan.installment_frequency) {
      rows.push({
        label: "Installment Frequency",
        value: plan.installment_frequency,
      });
    }
    if (plan.installments !== null) {
      rows.push({
        label: "All Deposits",
        value: formatMoney(allDeposits, plan.currency),
      });
      rows.push({
        label: "Final Maturity",
        value: formatMoney(maturity, plan.currency),
      });
    }
  } else {
    // FDR maturity: principal plus simple interest prorated by term.
    const interest = roundCents(
      amount * (rate / 100) * (plan.duration_days / 365),
    );
    rows.push({
      label: "Deposit Amount",
      value: formatMoney(amount, plan.currency),
    });
    rows.push({
      label: "Duration",
      value: `${plan.duration_days} Days`,
    });
    rows.push({
      label: "Interest Earned",
      value: formatMoney(interest, plan.currency),
    });
    rows.push({
      label: "Maturity Value",
      value: formatMoney(roundCents(amount + interest), plan.currency),
    });
  }
  if (plan.min_amount !== null) {
    rows.push({
      label: "Minimum Amount",
      value: formatMoney(Number(plan.min_amount), plan.currency),
    });
  }
  if (plan.max_amount !== null) {
    rows.push({
      label: "Maximum Amount",
      value: formatMoney(Number(plan.max_amount), plan.currency),
    });
  }
  return rows;
}

function loanChecklist(plan: LoanPlan): ChecklistRow[] {
  return [
    { label: "Interest Rate", value: formatRate(Number(plan.interest_rate)) },
    {
      label: "Minimum Loan Amount",
      value: formatMoney(Number(plan.min_amount), plan.currency),
    },
    {
      label: "Maximum Loan Amount",
      value: formatMoney(Number(plan.max_amount), plan.currency),
    },
    { label: "Loan Duration", value: `${plan.duration_months} Months` },
    { label: "Repayment Frequency", value: "Monthly" },
    {
      label: "Calculation Method",
      value: plan.calculation_method === "amortized" ? "Amortized" : "Flat rate",
    },
  ];
}

function PlanCard({
  name,
  description,
  headerAmount,
  headerDuration,
  rows,
  subscribeTo,
  authLoading,
}: {
  name: string;
  description: string | null;
  headerAmount: string;
  headerDuration: string;
  rows: ChecklistRow[];
  subscribeTo: string;
  authLoading: boolean;
}) {
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900">
      <div className="bg-slate-100 px-5 py-5 text-center dark:bg-slate-800">
        <h3 className="text-sm font-extrabold tracking-widest text-slate-700 uppercase dark:text-slate-200">
          {name}
        </h3>
        <p className="mt-2 text-slate-900 dark:text-slate-100">
          <span className="text-4xl font-extrabold tracking-tight">
            {headerAmount}
          </span>
          <span className="ml-1 text-sm font-bold text-slate-500 dark:text-slate-400">
            /{headerDuration}
          </span>
        </p>
        {description ? (
          <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col px-5 py-5">
        <Link
          to={subscribeTo}
          aria-disabled={authLoading || undefined}
          className={`inline-flex min-h-12 w-full items-center justify-center rounded-full bg-orange-500 px-6 py-3 text-base font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-400 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-orange-400 active:scale-[0.99] ${
            authLoading ? "pointer-events-none opacity-60" : ""
          }`}
        >
          Subscribe
        </Link>
        <ul className="mt-5 flex-1 space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          {rows.map((row) => (
            <li
              key={row.label}
              className="flex items-start justify-between gap-3 text-sm"
            >
              <span className="flex min-w-0 items-start gap-2 text-slate-600 dark:text-slate-300">
                <Check
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-green-600 dark:text-green-400"
                  strokeWidth={3}
                />
                <span>{row.label}</span>
              </span>
              <span className="shrink-0 text-right font-bold break-words text-slate-900 dark:text-slate-100">
                {row.value}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

export default function OurPlans() {
  const { user, loading: authLoading } = useAuth();
  const [tab, setTab] = useState<PlanTab>("dps");
  const [savingsPlans, setSavingsPlans] = useState<SavingsPlan[]>([]);
  const [loanPlans, setLoanPlans] = useState<LoanPlan[]>([]);
  const [savingsState, setSavingsState] = useState<LoadState>("loading");
  const [loanState, setLoanState] = useState<LoadState>("loading");
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function loadPlans() {
      if (!supabase) {
        if (!cancelled) {
          setSavingsState("unavailable");
          setLoanState("unavailable");
        }
        return;
      }
      const [savingsRes, loanRes] = await Promise.all([
        supabase
          .from("savings_plans")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        supabase
          .from("loan_plans")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
      ]);
      if (cancelled) return;
      // Each catalogue degrades on its own: if the Phase 8 SQL has not
      // run yet, DPS/FDR show a setup message while Loan keeps working.
      if (savingsRes.error) {
        setSavingsState("unavailable");
      } else {
        setSavingsPlans((savingsRes.data as SavingsPlan[] | null) ?? []);
        setSavingsState("ready");
      }
      if (loanRes.error) {
        setLoanState("unavailable");
      } else {
        setLoanPlans((loanRes.data as LoanPlan[] | null) ?? []);
        setLoanState("ready");
      }
    }
    void loadPlans();
    return () => {
      cancelled = true;
    };
  }, []);

  function subscribeTarget(appPath: string): string {
    return user ? appPath : `/login?next=${encodeURIComponent(appPath)}`;
  }

  function onTabKeyDown(event: React.KeyboardEvent, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    }
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    setTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  const activeSavings = savingsPlans.filter((plan) => plan.category === tab);
  const state = tab === "loan" ? loanState : savingsState;
  const tabLabel = TABS.find((item) => item.id === tab)?.label ?? "";

  return (
    <section className="bg-slate-50 py-12 sm:py-16 lg:py-20 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-5 lg:px-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3.5 py-1.5 text-[11px] font-extrabold tracking-widest text-orange-600 uppercase sm:text-xs dark:bg-orange-950 dark:text-orange-300">
            <Tag className="h-3.5 w-3.5 shrink-0" />
            All Plans
          </span>
          <h2 className="mt-4 text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl dark:text-slate-100">
            Our Plans
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Plan categories"
          className="mt-8 flex flex-wrap items-center justify-center gap-2 sm:mt-10"
        >
          {TABS.map((item, index) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`our-plans-tab-${item.id}`}
                aria-selected={selected}
                aria-controls={`our-plans-panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(item.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
                className={`inline-flex min-h-11 items-center justify-center rounded-full px-7 py-2.5 text-sm font-extrabold shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-orange-400 ${
                  selected
                    ? "bg-orange-500 text-white shadow-orange-500/25"
                    : "border border-slate-200 bg-white text-slate-800 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:text-orange-300"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`our-plans-panel-${tab}`}
          aria-labelledby={`our-plans-tab-${tab}`}
          className="mt-8 sm:mt-10"
        >
          {state === "loading" ? (
            <div
              aria-busy="true"
              aria-label={`Loading ${tabLabel} plans`}
              className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
            >
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="animate-pulse bg-slate-100 px-5 py-8 dark:bg-slate-800">
                    <div className="mx-auto h-4 w-28 rounded bg-slate-300/70 dark:bg-slate-700" />
                    <div className="mx-auto mt-4 h-9 w-36 rounded bg-slate-300/70 dark:bg-slate-700" />
                  </div>
                  <div className="animate-pulse px-5 py-5">
                    <div className="h-12 rounded-full bg-slate-200 dark:bg-slate-800" />
                    <div className="mt-5 space-y-3">
                      <div className="h-4 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-4 rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                    </div>
                  </div>
                </div>
              ))}
              <p className="sr-only">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading plans
              </p>
            </div>
          ) : state === "unavailable" ? (
            <p
              role="status"
              className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center text-sm leading-relaxed text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              {tabLabel} plans are being set up and are not available right
              now. Please check back shortly, or open an account to see your
              options in your dashboard.
            </p>
          ) : tab === "loan" ? (
            loanPlans.length === 0 ? (
              <p
                role="status"
                className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center text-sm leading-relaxed text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                No loan plans are available right now.
              </p>
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {loanPlans.map((plan) => (
                  <PlanCard
                    key={plan.id}
                    name={plan.name}
                    description={plan.description}
                    headerAmount={formatHeaderMoney(
                      Number(plan.max_amount),
                      plan.currency,
                    )}
                    headerDuration={`${plan.duration_months} Months`}
                    rows={loanChecklist(plan)}
                    authLoading={authLoading}
                    subscribeTo={subscribeTarget(
                      `/app/loans?amount=${Number(plan.min_amount)}&term=${plan.duration_months}`,
                    )}
                  />
                ))}
              </div>
            )
          ) : activeSavings.length === 0 ? (
            <p
              role="status"
              className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center text-sm leading-relaxed text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              No {tabLabel} plans are available right now.
            </p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {activeSavings.map((plan) => (
                <PlanCard
                  key={plan.id}
                  name={plan.name}
                  description={plan.description}
                  headerAmount={formatHeaderMoney(
                    Number(plan.amount),
                    plan.currency,
                  )}
                  headerDuration={`${plan.duration_days} Days`}
                  rows={savingsChecklist(plan)}
                  authLoading={authLoading}
                  subscribeTo={subscribeTarget(
                    plan.category === "dps"
                      ? `/app/dps?amount=${Number(plan.amount)}&months=${
                          plan.installments ??
                          Math.max(1, Math.round(plan.duration_days / 30))
                        }`
                      : `/app/fdr?amount=${Number(plan.amount)}&term=${nearestFdrTermMonths(plan.duration_days)}`,
                  )}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
