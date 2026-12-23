import { useCallback, useEffect, useState } from "react";
import { Pagination, usePagination } from "./Pagination";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./banking";
import { requireSupabase } from "../lib/supabase";
import type { LoanCalculationMethod, LoanPlan } from "../lib/types";

/**
 * Admin management for the loan plans behind the public Bank Loan
 * Calculator. Every value the calculator uses (interest percentage,
 * calculation method, duration, amount limits, active state) is edited
 * here and stored in public.loan_plans; the frontend hardcodes none of it.
 * RLS restricts writes to the admin role.
 */

interface PlanForm {
  name: string;
  description: string;
  interestRate: string;
  calculationMethod: LoanCalculationMethod;
  durationMonths: string;
  minAmount: string;
  maxAmount: string;
  currency: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: PlanForm = {
  name: "",
  description: "",
  interestRate: "",
  calculationMethod: "flat",
  durationMonths: "12",
  minAmount: "100",
  maxAmount: "10000",
  currency: "USD",
  sortOrder: "0",
  isActive: true,
};

function formFromPlan(plan: LoanPlan): PlanForm {
  return {
    name: plan.name,
    description: plan.description ?? "",
    interestRate: String(Number(plan.interest_rate)),
    calculationMethod: plan.calculation_method,
    durationMonths: String(plan.duration_months),
    minAmount: String(Number(plan.min_amount)),
    maxAmount: String(Number(plan.max_amount)),
    currency: plan.currency,
    sortOrder: String(plan.sort_order),
    isActive: plan.is_active,
  };
}

function planError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("loan_plans") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst205") ||
    lower.includes("does not exist")
  ) {
    return "Loan plans are not switched on yet. Run db/phase7-loan-plans.sql in the Supabase SQL Editor, then refresh this panel.";
  }
  if (lower.includes("permission denied") || lower.includes("row-level")) {
    return "Permission denied. Only an admin can manage loan plans, and db/phase7-loan-plans.sql must have been run.";
  }
  return message;
}

function formatPlanMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-US")}`;
  }
}

const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50";

export default function LoanPlansAdmin() {
  const [plans, setPlans] = useState<LoanPlan[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PlanForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<LoanPlan | null>(null);

  const {
    pageItems: pagedPlans,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(plans ?? [], 10);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("loan_plans")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw error;
      setPlans((data as LoanPlan[] | null) ?? []);
    } catch (err) {
      setLoadError(planError(err));
      setPlans(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  function openCreate() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(plan: LoanPlan) {
    setEditingId(plan.id);
    setForm(formFromPlan(plan));
    setFormError(null);
    setFormOpen(true);
  }

  function validateForm(): string | null {
    if (!form.name.trim()) return "Give the plan a name.";
    const rate = Number(form.interestRate);
    if (form.interestRate.trim() === "" || !Number.isFinite(rate) || rate < 0) {
      return "Interest percentage must be 0 or more, for example 10 for 10%.";
    }
    const duration = Number(form.durationMonths);
    if (!Number.isInteger(duration) || duration <= 0) {
      return "Duration must be a whole number of months, at least 1.";
    }
    const min = Number(form.minAmount);
    const max = Number(form.maxAmount);
    if (!Number.isFinite(min) || min < 0) {
      return "Minimum amount must be 0 or more.";
    }
    if (!Number.isFinite(max) || max <= 0) {
      return "Maximum amount must be more than 0.";
    }
    if (max <= min) return "Maximum amount must be more than the minimum.";
    if (!/^[A-Za-z]{3}$/.test(form.currency.trim())) {
      return "Currency must be a 3 letter code, for example USD.";
    }
    const sort = Number(form.sortOrder);
    if (!Number.isInteger(sort)) return "Sort order must be a whole number.";
    return null;
  }

  async function handleSave() {
    const validation = validateForm();
    if (validation) {
      setFormError(validation);
      return;
    }
    setSaving(true);
    setFormError(null);
    setActionError(null);
    setSuccess(null);
    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      interest_rate: Number(form.interestRate),
      calculation_method: form.calculationMethod,
      duration_months: Number(form.durationMonths),
      min_amount: Number(form.minAmount),
      max_amount: Number(form.maxAmount),
      currency: form.currency.trim().toUpperCase(),
      sort_order: Number(form.sortOrder),
      is_active: form.isActive,
      updated_at: new Date().toISOString(),
    };
    try {
      const supabase = requireSupabase();
      const { error } = editingId
        ? await supabase
            .from("loan_plans")
            .update(payload)
            .eq("id", editingId)
        : await supabase.from("loan_plans").insert(payload);
      if (error) throw error;
      setSuccess(
        editingId
          ? `${payload.name} updated. The public calculator now uses ${payload.interest_rate}% for this plan.`
          : `${payload.name} created at ${payload.interest_rate}%. It is ${payload.is_active ? "live in the public calculator" : "saved as inactive"}.`,
      );
      setFormOpen(false);
      setEditingId(null);
      await loadPlans();
    } catch (err) {
      setFormError(planError(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(plan: LoanPlan) {
    setBusyKey(`toggle-${plan.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("loan_plans")
        .update({
          is_active: !plan.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", plan.id);
      if (error) throw error;
      setSuccess(
        plan.is_active
          ? `${plan.name} deactivated. It no longer shows in the public calculator.`
          : `${plan.name} activated. It now shows in the public calculator.`,
      );
      await loadPlans();
    } catch (err) {
      setActionError(planError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(plan: LoanPlan) {
    setBusyKey(`delete-${plan.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("loan_plans")
        .delete()
        .eq("id", plan.id);
      if (error) throw error;
      setSuccess(`${plan.name} deleted.`);
      setConfirmDelete(null);
      if (editingId === plan.id) {
        setFormOpen(false);
        setEditingId(null);
      }
      await loadPlans();
    } catch (err) {
      setActionError(planError(err));
    } finally {
      setBusyKey(null);
    }
  }

  const field = (
    label: string,
    id: string,
    node: React.ReactNode,
    hint?: string,
  ) => (
    <div className="min-w-0">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {node}
      {hint ? (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            Loan plans
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            These plans power the public Bank Loan Calculator. The interest
            percentage you set here is exactly what visitors calculate with.
            Change it any time and the calculator uses the new percentage.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className={`${smallButtonClass} nova-gradient text-white shadow-lg shadow-violet-600/25 hover:opacity-95`}
        >
          <Plus className="h-4 w-4" /> New loan plan
        </button>
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {actionError && <ErrorBanner message={actionError} />}
      {loadError && (
        <ErrorBanner message={loadError} onRetry={() => void loadPlans()} />
      )}

      {formOpen && (
        <section
          aria-label={editingId ? "Edit loan plan" : "Create loan plan"}
          className="rounded-3xl border border-violet-200 bg-white p-5 shadow-sm sm:p-6 dark:border-violet-800 dark:bg-slate-900"
        >
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {editingId ? "Edit loan plan" : "Create loan plan"}
          </h3>
          {formError && <ErrorBanner message={formError} />}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {field(
              "Plan name",
              "plan-name",
              <input
                id="plan-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Personal Loan"
                className={inputClass}
              />,
            )}
            {field(
              "Interest percentage (%)",
              "plan-rate",
              <input
                id="plan-rate"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.interestRate}
                onChange={(e) =>
                  setForm({ ...form, interestRate: e.target.value })
                }
                placeholder="10"
                className={inputClass}
              />,
              "10 means 10%. This is the rate the public calculator uses.",
            )}
            {field(
              "Calculation method",
              "plan-method",
              <select
                id="plan-method"
                value={form.calculationMethod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    calculationMethod: e.target
                      .value as LoanCalculationMethod,
                  })
                }
                className={inputClass}
              >
                <option value="flat">Flat rate</option>
                <option value="amortized">Amortized</option>
              </select>,
              "Flat: interest on the full amount. Amortized: annual rate spread over monthly payments.",
            )}
            {field(
              "Duration (months)",
              "plan-duration",
              <input
                id="plan-duration"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={form.durationMonths}
                onChange={(e) =>
                  setForm({ ...form, durationMonths: e.target.value })
                }
                className={inputClass}
              />,
            )}
            {field(
              "Minimum amount",
              "plan-min",
              <input
                id="plan-min"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.minAmount}
                onChange={(e) =>
                  setForm({ ...form, minAmount: e.target.value })
                }
                className={inputClass}
              />,
            )}
            {field(
              "Maximum amount",
              "plan-max",
              <input
                id="plan-max"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.maxAmount}
                onChange={(e) =>
                  setForm({ ...form, maxAmount: e.target.value })
                }
                className={inputClass}
              />,
            )}
            {field(
              "Currency",
              "plan-currency",
              <input
                id="plan-currency"
                type="text"
                maxLength={3}
                value={form.currency}
                onChange={(e) =>
                  setForm({ ...form, currency: e.target.value.toUpperCase() })
                }
                placeholder="USD"
                className={inputClass}
              />,
            )}
            {field(
              "Sort order",
              "plan-sort",
              <input
                id="plan-sort"
                type="number"
                inputMode="numeric"
                step="1"
                value={form.sortOrder}
                onChange={(e) =>
                  setForm({ ...form, sortOrder: e.target.value })
                }
                className={inputClass}
              />,
              "Lower numbers show first in the calculator dropdown.",
            )}
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor="plan-description" className={labelClass}>
                Description (optional)
              </label>
              <textarea
                id="plan-description"
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Shown under the plan in the calculator."
                className={inputClass}
              />
            </div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-bold text-slate-800 dark:text-slate-100">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) =>
                  setForm({ ...form, isActive: e.target.checked })
                }
                className="h-5 w-5 shrink-0 accent-violet-600"
              />
              Active in the public calculator
            </label>
          </div>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className={primaryButtonClass}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId ? "Save changes" : "Create plan"}
            </button>
          </div>
        </section>
      )}

      {loading && !plans ? (
        <SkeletonRows rows={3} />
      ) : plans && plans.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="font-extrabold text-slate-900 dark:text-slate-100">
            No loan plans yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Create your first plan and it will appear in the public loan
            calculator straight away.
          </p>
        </div>
      ) : plans ? (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="grid gap-4 lg:grid-cols-2">
            {pagedPlans.map((plan) => {
              const busy =
                busyKey === `toggle-${plan.id}` ||
                busyKey === `delete-${plan.id}`;
              return (
                <li
                  key={plan.id}
                  className={`min-w-0 rounded-3xl border bg-white p-5 shadow-sm dark:bg-slate-900 ${
                    plan.is_active
                      ? "border-slate-200 dark:border-slate-800"
                      : "border-dashed border-slate-300 opacity-80 dark:border-slate-700"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-slate-900 dark:text-slate-100">
                        {plan.name}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {plan.description?.trim() || "No description"}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${
                        plan.is_active
                          ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {plan.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                    {Number(plan.interest_rate).toLocaleString("en-US", {
                      maximumFractionDigits: 4,
                    })}
                    %
                    <span className="ml-2 align-middle text-sm font-bold text-slate-500 dark:text-slate-400">
                      {plan.calculation_method === "amortized"
                        ? "amortized"
                        : "flat rate"}
                    </span>
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Duration
                      </dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {plan.duration_months} months
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Currency
                      </dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {plan.currency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Minimum
                      </dt>
                      <dd className="font-bold break-words text-slate-800 dark:text-slate-100">
                        {formatPlanMoney(Number(plan.min_amount), plan.currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Maximum
                      </dt>
                      <dd className="font-bold break-words text-slate-800 dark:text-slate-100">
                        {formatPlanMoney(Number(plan.max_amount), plan.currency)}
                      </dd>
                    </div>
                  </dl>

                  {confirmDelete?.id === plan.id ? (
                    <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 dark:bg-rose-950">
                      <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
                        Delete {plan.name}? It will disappear from the public
                        calculator.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(plan)}
                          className={`${smallButtonClass} bg-rose-600 text-white hover:bg-rose-700`}
                        >
                          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                          Yes, delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDelete(null)}
                          className={`${smallButtonClass} bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`}
                        >
                          Keep plan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(plan)}
                        className={`${smallButtonClass} bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-950 dark:text-violet-300 dark:hover:bg-violet-900`}
                      >
                        <Pencil className="h-4 w-4" /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void toggleActive(plan)}
                        className={`${smallButtonClass} ${
                          plan.is_active
                            ? "bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900"
                            : "bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300 dark:hover:bg-teal-900"
                        }`}
                      >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        {plan.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDelete(plan)}
                        className={`${smallButtonClass} bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950 dark:text-rose-300 dark:hover:bg-rose-900`}
                      >
                        <Trash2 className="h-4 w-4" /> Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Loan plans"
          />
        </div>
      ) : null}
    </div>
  );
}
