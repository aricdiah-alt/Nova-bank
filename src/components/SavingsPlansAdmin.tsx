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
import type { SavingsPlan, SavingsPlanCategory } from "../lib/types";

/**
 * Admin management for the DPS and FDR products behind the public
 * "Our Plans" section. Everything visitors see on those tabs (name,
 * amount, interest percentage, duration, installments, active state) is
 * edited here and stored in public.savings_plans. Loan products stay in
 * the separate Loan plans section. RLS restricts writes to admins.
 */

interface PlanForm {
  category: SavingsPlanCategory;
  name: string;
  description: string;
  amount: string;
  currency: string;
  interestRate: string;
  durationDays: string;
  installments: string;
  installmentFrequency: string;
  installmentSlice: string;
  minAmount: string;
  maxAmount: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: PlanForm = {
  category: "dps",
  name: "",
  description: "",
  amount: "",
  currency: "USD",
  interestRate: "",
  durationDays: "30",
  installments: "12",
  installmentFrequency: "Monthly",
  installmentSlice: "",
  minAmount: "",
  maxAmount: "",
  sortOrder: "0",
  isActive: true,
};

function formFromPlan(plan: SavingsPlan): PlanForm {
  return {
    category: plan.category,
    name: plan.name,
    description: plan.description ?? "",
    amount: String(Number(plan.amount)),
    currency: plan.currency,
    interestRate: String(Number(plan.interest_rate)),
    durationDays: String(plan.duration_days),
    installments: plan.installments === null ? "" : String(plan.installments),
    installmentFrequency: plan.installment_frequency ?? "",
    installmentSlice:
      plan.installment_slice === null
        ? ""
        : String(Number(plan.installment_slice)),
    minAmount: plan.min_amount === null ? "" : String(Number(plan.min_amount)),
    maxAmount: plan.max_amount === null ? "" : String(Number(plan.max_amount)),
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
    lower.includes("savings_plans") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst205") ||
    lower.includes("does not exist")
  ) {
    return "Savings plans are not switched on yet. Run db/phase8-savings-plans.sql in the Supabase SQL Editor, then refresh this panel.";
  }
  if (lower.includes("permission denied") || lower.includes("row-level")) {
    return "Permission denied. Only an admin can manage savings plans, and db/phase8-savings-plans.sql must have been run.";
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

export default function SavingsPlansAdmin() {
  const [plans, setPlans] = useState<SavingsPlan[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | SavingsPlanCategory>("all");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PlanForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<SavingsPlan | null>(null);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("savings_plans")
        .select("*")
        .order("category", { ascending: true })
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (error) throw error;
      setPlans((data as SavingsPlan[] | null) ?? []);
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

  function openCreate(category: SavingsPlanCategory) {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, category });
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(plan: SavingsPlan) {
    setEditingId(plan.id);
    setForm(formFromPlan(plan));
    setFormError(null);
    setFormOpen(true);
  }

  function optionalNumber(raw: string): number | null {
    return raw.trim() === "" ? null : Number(raw);
  }

  function validateForm(): string | null {
    if (!form.name.trim()) return "Give the plan a name.";
    const amount = Number(form.amount);
    if (form.amount.trim() === "" || !Number.isFinite(amount) || amount <= 0) {
      return form.category === "dps"
        ? "Per-installment amount must be more than 0."
        : "Deposit amount must be more than 0.";
    }
    const rate = Number(form.interestRate);
    if (form.interestRate.trim() === "" || !Number.isFinite(rate) || rate < 0) {
      return "Interest percentage must be 0 or more, for example 6 for 6%.";
    }
    const duration = Number(form.durationDays);
    if (!Number.isInteger(duration) || duration <= 0) {
      return "Duration must be a whole number of days, at least 1.";
    }
    if (form.category === "dps") {
      const installments = Number(form.installments);
      if (!Number.isInteger(installments) || installments <= 0) {
        return "Number of installments must be a whole number, at least 1.";
      }
    } else if (form.installments.trim() !== "") {
      const installments = Number(form.installments);
      if (!Number.isInteger(installments) || installments <= 0) {
        return "Installments must be a whole number, at least 1, or left blank.";
      }
    }
    const slice = optionalNumber(form.installmentSlice);
    if (slice !== null && (!Number.isFinite(slice) || slice <= 0)) {
      return "Installment slice must be more than 0, or left blank.";
    }
    const min = optionalNumber(form.minAmount);
    const max = optionalNumber(form.maxAmount);
    if (min !== null && (!Number.isFinite(min) || min < 0)) {
      return "Minimum amount must be 0 or more, or left blank.";
    }
    if (max !== null && (!Number.isFinite(max) || max <= 0)) {
      return "Maximum amount must be more than 0, or left blank.";
    }
    if (min !== null && max !== null && max < min) {
      return "Maximum amount must not be less than the minimum.";
    }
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
      category: form.category,
      name: form.name.trim(),
      description: form.description.trim() || null,
      amount: Number(form.amount),
      currency: form.currency.trim().toUpperCase(),
      interest_rate: Number(form.interestRate),
      duration_days: Number(form.durationDays),
      installments:
        form.category === "dps"
          ? Number(form.installments)
          : optionalNumber(form.installments),
      installment_frequency:
        form.category === "dps"
          ? form.installmentFrequency.trim() || null
          : form.installmentFrequency.trim() || null,
      installment_slice: optionalNumber(form.installmentSlice),
      min_amount: optionalNumber(form.minAmount),
      max_amount: optionalNumber(form.maxAmount),
      sort_order: Number(form.sortOrder),
      is_active: form.isActive,
      updated_at: new Date().toISOString(),
    };
    try {
      const supabase = requireSupabase();
      const { error } = editingId
        ? await supabase
            .from("savings_plans")
            .update(payload)
            .eq("id", editingId)
        : await supabase.from("savings_plans").insert(payload);
      if (error) throw error;
      const tabName = payload.category === "dps" ? "DPS" : "FDR";
      setSuccess(
        editingId
          ? `${payload.name} updated. The public ${tabName} tab now shows ${payload.interest_rate}% for this plan.`
          : `${payload.name} created at ${payload.interest_rate}%. It is ${payload.is_active ? `live on the public ${tabName} tab` : "saved as inactive"}.`,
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

  async function toggleActive(plan: SavingsPlan) {
    setBusyKey(`toggle-${plan.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("savings_plans")
        .update({
          is_active: !plan.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", plan.id);
      if (error) throw error;
      const tabName = plan.category === "dps" ? "DPS" : "FDR";
      setSuccess(
        plan.is_active
          ? `${plan.name} deactivated. It no longer shows on the public ${tabName} tab.`
          : `${plan.name} activated. It now shows on the public ${tabName} tab.`,
      );
      await loadPlans();
    } catch (err) {
      setActionError(planError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(plan: SavingsPlan) {
    setBusyKey(`delete-${plan.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("savings_plans")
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

  const visiblePlans =
    plans?.filter((plan) => filter === "all" || plan.category === filter) ??
    null;

  const {
    pageItems: pagedPlans,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visiblePlans ?? [], 10, filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
            Savings plans
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
            These DPS and FDR products power the public Our Plans section.
            The amounts and interest percentages you set here are exactly
            what visitors see. Loan products are managed under Loan plans.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openCreate("dps")}
            className={`${smallButtonClass} nova-gradient text-white shadow-lg shadow-violet-600/25 hover:opacity-95`}
          >
            <Plus className="h-4 w-4" /> New DPS plan
          </button>
          <button
            type="button"
            onClick={() => openCreate("fdr")}
            className={`${smallButtonClass} bg-orange-500 text-white shadow-lg shadow-orange-500/25 hover:bg-orange-400`}
          >
            <Plus className="h-4 w-4" /> New FDR plan
          </button>
        </div>
      </div>

      <div
        role="group"
        aria-label="Filter savings plans"
        className="flex flex-wrap gap-2"
      >
        {(
          [
            { id: "all", label: "All" },
            { id: "dps", label: "DPS" },
            { id: "fdr", label: "FDR" },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => setFilter(item.id)}
            className={`${smallButtonClass} ${
              filter === item.id
                ? "bg-orange-500 text-white"
                : "border border-slate-200 bg-white text-slate-800 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {actionError && <ErrorBanner message={actionError} />}
      {loadError && (
        <ErrorBanner message={loadError} onRetry={() => void loadPlans()} />
      )}

      {formOpen && (
        <section
          aria-label={
            editingId
              ? `Edit ${form.category.toUpperCase()} plan`
              : `Create ${form.category.toUpperCase()} plan`
          }
          className="rounded-3xl border border-violet-200 bg-white p-5 shadow-sm sm:p-6 dark:border-violet-800 dark:bg-slate-900"
        >
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {editingId ? "Edit" : "Create"} {form.category.toUpperCase()} plan
          </h3>
          {formError && <ErrorBanner message={formError} />}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {field(
              "Category",
              "savings-plan-category",
              <select
                id="savings-plan-category"
                value={form.category}
                onChange={(e) =>
                  setForm({
                    ...form,
                    category: e.target.value as SavingsPlanCategory,
                  })
                }
                className={inputClass}
              >
                <option value="dps">DPS</option>
                <option value="fdr">FDR</option>
              </select>,
              "Which tab of Our Plans this plan appears on.",
            )}
            {field(
              "Plan name",
              "savings-plan-name",
              <input
                id="savings-plan-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={
                  form.category === "dps" ? "Starter Saver" : "Fixed Starter"
                }
                className={inputClass}
              />,
            )}
            {field(
              form.category === "dps"
                ? "Per-installment amount"
                : "Deposit amount",
              "savings-plan-amount",
              <input
                id="savings-plan-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder={form.category === "dps" ? "50" : "500"}
                className={inputClass}
              />,
              "Shown large on the plan card.",
            )}
            {field(
              "Interest percentage (%)",
              "savings-plan-rate",
              <input
                id="savings-plan-rate"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.interestRate}
                onChange={(e) =>
                  setForm({ ...form, interestRate: e.target.value })
                }
                placeholder="6"
                className={inputClass}
              />,
              "6 means 6%. This is the rate the public card displays.",
            )}
            {field(
              "Duration (days)",
              "savings-plan-duration",
              <input
                id="savings-plan-duration"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={form.durationDays}
                onChange={(e) =>
                  setForm({ ...form, durationDays: e.target.value })
                }
                className={inputClass}
              />,
              "Shown beside the amount, for example /30 Days.",
            )}
            {field(
              form.category === "dps"
                ? "Number of installments"
                : "Installments (optional)",
              "savings-plan-installments",
              <input
                id="savings-plan-installments"
                type="number"
                inputMode="numeric"
                min="1"
                step="1"
                value={form.installments}
                onChange={(e) =>
                  setForm({ ...form, installments: e.target.value })
                }
                className={inputClass}
              />,
            )}
            {field(
              "Installment frequency",
              "savings-plan-frequency",
              <select
                id="savings-plan-frequency"
                value={form.installmentFrequency}
                onChange={(e) =>
                  setForm({ ...form, installmentFrequency: e.target.value })
                }
                className={inputClass}
              >
                <option value="">Not shown</option>
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Yearly">Yearly</option>
              </select>,
            )}
            {field(
              "Installment slice (optional)",
              "savings-plan-slice",
              <input
                id="savings-plan-slice"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.installmentSlice}
                onChange={(e) =>
                  setForm({ ...form, installmentSlice: e.target.value })
                }
                className={inputClass}
              />,
              "Leave blank to hide this row on the card.",
            )}
            {field(
              "Minimum amount (optional)",
              "savings-plan-min",
              <input
                id="savings-plan-min"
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
              "Maximum amount (optional)",
              "savings-plan-max",
              <input
                id="savings-plan-max"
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
              "savings-plan-currency",
              <input
                id="savings-plan-currency"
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
              "savings-plan-sort",
              <input
                id="savings-plan-sort"
                type="number"
                inputMode="numeric"
                step="1"
                value={form.sortOrder}
                onChange={(e) =>
                  setForm({ ...form, sortOrder: e.target.value })
                }
                className={inputClass}
              />,
              "Lower numbers show first on the tab.",
            )}
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor="savings-plan-description" className={labelClass}>
                Description (optional)
              </label>
              <textarea
                id="savings-plan-description"
                rows={2}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Shown on the plan card under the amount."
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
              Active on the public Our Plans section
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
      ) : visiblePlans && visiblePlans.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="font-extrabold text-slate-900 dark:text-slate-100">
            No {filter === "all" ? "savings" : filter.toUpperCase()} plans yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Create your first plan and it will appear on the public Our Plans
            section straight away.
          </p>
        </div>
      ) : visiblePlans ? (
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
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="inline-flex items-center rounded-full bg-orange-50 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-orange-700 uppercase dark:bg-orange-950 dark:text-orange-300">
                        {plan.category.toUpperCase()}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${
                          plan.is_active
                            ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {plan.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                  </div>
                  <p className="mt-4 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                    {formatPlanMoney(Number(plan.amount), plan.currency)}
                    <span className="ml-2 align-middle text-sm font-bold text-slate-500 dark:text-slate-400">
                      /{plan.duration_days} Days ·{" "}
                      {Number(plan.interest_rate).toLocaleString("en-US", {
                        maximumFractionDigits: 4,
                      })}
                      %
                    </span>
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        {plan.category === "dps"
                          ? "Per installment"
                          : "Deposit amount"}
                      </dt>
                      <dd className="font-bold break-words text-slate-800 dark:text-slate-100">
                        {formatPlanMoney(Number(plan.amount), plan.currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Duration
                      </dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {plan.duration_days} days
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Installments
                      </dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {plan.installments ?? "Not set"}
                        {plan.installment_frequency
                          ? ` · ${plan.installment_frequency}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">
                        Min to max
                      </dt>
                      <dd className="font-bold break-words text-slate-800 dark:text-slate-100">
                        {plan.min_amount !== null
                          ? formatPlanMoney(
                              Number(plan.min_amount),
                              plan.currency,
                            )
                          : "No minimum"}
                        {" to "}
                        {plan.max_amount !== null
                          ? formatPlanMoney(
                              Number(plan.max_amount),
                              plan.currency,
                            )
                          : "no maximum"}
                      </dd>
                    </div>
                  </dl>

                  {confirmDelete?.id === plan.id ? (
                    <div className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 dark:bg-rose-950">
                      <p className="text-sm font-bold text-rose-800 dark:text-rose-200">
                        Delete {plan.name}? It will disappear from the public Our
                        Plans section.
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
            label="Savings plans"
          />
        </div>
      ) : null}
    </div>
  );
}
