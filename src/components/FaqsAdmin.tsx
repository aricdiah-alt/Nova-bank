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
import type { Faq } from "../lib/types";

/**
 * Admin management for the public "FAQ Questions" section. Everything
 * visitors see (question, answer, category, order, active state) is
 * edited here and stored in public.faqs. RLS restricts writes to admins
 * and only active FAQs are returned to the public website.
 */

interface FaqForm {
  question: string;
  answer: string;
  category: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: FaqForm = {
  question: "",
  answer: "",
  category: "General",
  sortOrder: "0",
  isActive: true,
};

const CATEGORY_SUGGESTIONS = [
  "General",
  "Accounts",
  "Deposits & Withdrawals",
  "Savings & Loans",
  "Rewards & Referral",
  "Support",
];

function formFromFaq(faq: Faq): FaqForm {
  return {
    question: faq.question,
    answer: faq.answer,
    category: faq.category,
    sortOrder: String(faq.sort_order),
    isActive: faq.is_active,
  };
}

function faqError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("faqs") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst205") ||
    lower.includes("does not exist")
  ) {
    return "FAQs are not switched on yet. Run db/phase9-faqs.sql in the Supabase SQL Editor, then refresh this panel.";
  }
  if (lower.includes("permission denied") || lower.includes("row-level")) {
    return "Permission denied. Only an admin can manage FAQs, and db/phase9-faqs.sql must have been run.";
  }
  return message;
}

const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50";

export default function FaqsAdmin() {
  const [faqs, setFaqs] = useState<Faq[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FaqForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Faq | null>(null);

  const {
    pageItems: pagedFaqs,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(faqs ?? [], 10);

  const loadFaqs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("faqs")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      setFaqs((data as Faq[] | null) ?? []);
    } catch (err) {
      setLoadError(faqError(err));
      setFaqs(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFaqs();
  }, [loadFaqs]);

  function openCreate() {
    const nextOrder =
      faqs && faqs.length > 0
        ? Math.max(...faqs.map((faq) => faq.sort_order)) + 1
        : 1;
    setEditingId(null);
    setForm({ ...EMPTY_FORM, sortOrder: String(nextOrder) });
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(faq: Faq) {
    setEditingId(faq.id);
    setForm(formFromFaq(faq));
    setFormError(null);
    setFormOpen(true);
  }

  function validateForm(): string | null {
    if (!form.question.trim()) return "Write the question.";
    if (!form.answer.trim()) return "Write the answer.";
    const sort = Number(form.sortOrder);
    if (!Number.isInteger(sort)) return "Display order must be a whole number.";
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
      question: form.question.trim(),
      answer: form.answer.trim(),
      category: form.category.trim() || "General",
      sort_order: Number(form.sortOrder),
      is_active: form.isActive,
      updated_at: new Date().toISOString(),
    };
    try {
      const supabase = requireSupabase();
      const { error } = editingId
        ? await supabase.from("faqs").update(payload).eq("id", editingId)
        : await supabase.from("faqs").insert(payload);
      if (error) throw error;
      setSuccess(
        editingId
          ? "FAQ updated. The public FAQ section now shows the new wording."
          : "FAQ added. It is now live in the public FAQ section if active.",
      );
      setFormOpen(false);
      setEditingId(null);
      await loadFaqs();
    } catch (err) {
      setFormError(faqError(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(faq: Faq) {
    setBusyKey(`toggle-${faq.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("faqs")
        .update({
          is_active: !faq.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", faq.id);
      if (error) throw error;
      setSuccess(
        faq.is_active
          ? "FAQ deactivated. It no longer shows on the website."
          : "FAQ activated. It now shows in the public FAQ section.",
      );
      await loadFaqs();
    } catch (err) {
      setActionError(faqError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(faq: Faq) {
    setBusyKey(`delete-${faq.id}`);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase()
        .from("faqs")
        .delete()
        .eq("id", faq.id);
      if (error) throw error;
      setSuccess("FAQ deleted.");
      setConfirmDelete(null);
      await loadFaqs();
    } catch (err) {
      setActionError(faqError(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            FAQs
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Questions shown in the public FAQ section, in display order.
            Only active FAQs appear on the website.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className={`${smallButtonClass} bg-orange-500 text-white shadow-orange-500/25 hover:bg-orange-400`}
        >
          <Plus className="h-4 w-4" />
          Add FAQ
        </button>
      </div>

      {success && (
        <div className="mt-4">
          <SuccessBanner>{success}</SuccessBanner>
        </div>
      )}
      {actionError && (
        <div className="mt-4">
          <ErrorBanner message={actionError} />
        </div>
      )}
      {loadError && (
        <div className="mt-4">
          <ErrorBanner message={loadError} onRetry={() => void loadFaqs()} />
        </div>
      )}

      {formOpen && (
        <form
          className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {editingId ? "Edit FAQ" : "Add FAQ"}
          </h3>
          {formError && (
            <div className="mt-4">
              <ErrorBanner message={formError} />
            </div>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="faq-question" className={labelClass}>
                Question
              </label>
              <input
                id="faq-question"
                className={inputClass}
                value={form.question}
                onChange={(event) =>
                  setForm({ ...form, question: event.target.value })
                }
                placeholder="How do I create an account with Nova Bank?"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="faq-answer" className={labelClass}>
                Answer
              </label>
              <textarea
                id="faq-answer"
                className={`${inputClass} min-h-28 resize-y`}
                value={form.answer}
                onChange={(event) =>
                  setForm({ ...form, answer: event.target.value })
                }
                placeholder="Write a clear, helpful answer."
              />
            </div>
            <div>
              <label htmlFor="faq-category" className={labelClass}>
                Category
              </label>
              <input
                id="faq-category"
                className={inputClass}
                value={form.category}
                onChange={(event) =>
                  setForm({ ...form, category: event.target.value })
                }
                list="faq-category-suggestions"
                placeholder="General"
              />
              <datalist id="faq-category-suggestions">
                {CATEGORY_SUGGESTIONS.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="faq-sort" className={labelClass}>
                Display order
              </label>
              <input
                id="faq-sort"
                className={inputClass}
                type="number"
                step="1"
                value={form.sortOrder}
                onChange={(event) =>
                  setForm({ ...form, sortOrder: event.target.value })
                }
              />
              <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                Lower numbers show first.
              </p>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-sm font-bold text-slate-700 sm:col-span-2 dark:text-slate-200">
              <input
                type="checkbox"
                className="h-5 w-5 rounded accent-orange-500"
                checked={form.isActive}
                onChange={(event) =>
                  setForm({ ...form, isActive: event.target.checked })
                }
              />
              Active, show in the public FAQ section
            </label>
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={saving}
              className={`${primaryButtonClass} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingId ? "Save changes" : "Add FAQ"}
            </button>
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
          </div>
        </form>
      )}

      <div className="mt-5">
        {loading && !faqs ? (
          <SkeletonRows rows={4} />
        ) : faqs && faqs.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 bg-white px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="font-bold text-slate-900 dark:text-slate-100">
              No FAQs yet
            </p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
              Add your first question with the Add FAQ button, or run
              db/phase9-faqs.sql to seed the starting questions.
            </p>
          </div>
        ) : faqs ? (
          <div ref={listRef} className="scroll-mt-24">
            <ul className="space-y-3">
              {pagedFaqs.map((faq) => (
                <li
                  key={faq.id}
                  className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100">
                        {faq.question}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                        {faq.answer}
                      </p>
                      <p className="mt-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                        {faq.category} · Order {faq.sort_order}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold ${
                        faq.is_active
                          ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {faq.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>

                  {confirmDelete?.id === faq.id ? (
                    <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/50">
                      <p className="text-sm font-bold text-red-800 dark:text-red-200">
                        Delete this FAQ? This cannot be undone.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={busyKey === `delete-${faq.id}`}
                          onClick={() => void handleDelete(faq)}
                          className={`${smallButtonClass} bg-red-600 text-white hover:bg-red-500`}
                        >
                          {busyKey === `delete-${faq.id}` && (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          )}
                          Delete FAQ
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(null)}
                          className={`${smallButtonClass} border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200`}
                        >
                          Keep it
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(faq)}
                        className={`${smallButtonClass} border border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-orange-300`}
                      >
                        <Pencil className="h-4 w-4" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busyKey === `toggle-${faq.id}`}
                        onClick={() => void toggleActive(faq)}
                        className={`${smallButtonClass} border border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-orange-300`}
                      >
                        {busyKey === `toggle-${faq.id}` && (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        )}
                        {faq.is_active ? "Deactivate" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(faq)}
                        className={`${smallButtonClass} border border-red-200 bg-white text-red-600 hover:bg-red-50 dark:border-red-900 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/50`}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
              label="FAQs"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
