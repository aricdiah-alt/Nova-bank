import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { sendTransactionalEmail } from "../../lib/email";
import { formatTxDateTime } from "../../lib/banking";
import type { IdVerification } from "../../lib/types";
import {
  AdminSectionHeader,
  ConfirmInline,
  SearchBox,
  StatusPill,
  cardClass,
  customerLabel,
  setupErrorMessage,
  useProfiles,
} from "./shared";

type ReviewStatus = IdVerification["status"];
type StatusFilter = ReviewStatus | "all";

type AdminIdVerification = IdVerification & {
  admin_note?: string | null;
  reviewed_at?: string | null;
};

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "all", label: "All" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const chipClass =
  "inline-flex min-h-11 items-center justify-center rounded-full px-4 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50";

function adminError(err: unknown, fallback: string): string {
  const message = setupErrorMessage(err, fallback);
  if (message.toLowerCase().includes("phase15")) return message;
  const lower = message.toLowerCase();
  if (
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("permission denied") ||
    lower.includes("row-level") ||
    lower.includes("could not find") ||
    lower.includes("function") ||
    lower.includes("column")
  ) {
    return `${fallback} If db/phase15-admin-controls.sql has not been run in Supabase yet, run it, then refresh this panel. (${message})`;
  }
  return message;
}

function maskedIdNumber(idNumber: string): string {
  const last4 = idNumber.slice(-4);
  return idNumber.length <= 4 ? "••••" : `•••• ${last4}`;
}

function formatDateOfBirth(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Admin review queue for customer ID verification submissions.
 * ID numbers stay masked until an admin chooses to reveal one row,
 * and decisions go through the admin_review_id database function.
 */
export default function IdVerificationAdmin() {
  const { profileMap: profilesById } = useProfiles();

  const [records, setRecords] = useState<AdminIdVerification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [search, setSearch] = useState("");
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingReview, setPendingReview] = useState<{
    id: string;
    status: "approved" | "rejected";
  } | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("id_verifications")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const rows = (data as AdminIdVerification[] | null) ?? [];
      setRecords(rows);
      setNotes(
        Object.fromEntries(rows.map((row) => [row.id, row.admin_note ?? ""])),
      );
    } catch (err) {
      setLoadError(adminError(err, "Could not load ID verifications."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);


  const counts = useMemo(() => {
    const result: Record<string, number> = { all: records.length };
    for (const record of records) {
      result[record.status] = (result[record.status] ?? 0) + 1;
    }
    return result;
  }, [records]);

  const visibleRecords = useMemo(() => {
    const query = search.trim().toLowerCase();
    return records.filter((record) => {
      if (statusFilter !== "all" && record.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const profile = profilesById.get(record.user_id);
      return [
        profile?.full_name,
        profile?.email,
        record.legal_name,
        record.id_type,
        record.id_number,
        record.id_number.slice(-4),
        record.status,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [records, statusFilter, search, profilesById]);

  const {
    pageItems: pagedRecords,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleRecords, 10, `${search}|${statusFilter}`);

  function toggleReveal(id: string) {
    setRevealedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleReview(
    record: AdminIdVerification,
    status: "approved" | "rejected",
  ) {
    setReviewingId(record.id);
    setActionError(null);
    setSuccess(null);
    try {
      const note = (notes[record.id] ?? "").trim();
      const { error } = await requireSupabase().rpc("admin_review_id", {
        p_id: record.id,
        p_status: status,
        p_note: note || null,
      });
      if (error) throw error;
      void sendTransactionalEmail(
        status === "approved" ? "kyc_approved" : "kyc_rejected",
        { name: record.legal_name, detail: note || undefined },
        { recipientUserId: record.user_id },
      );
      setPendingReview(null);
      setSuccess(
        `${record.legal_name} has been ${status === "approved" ? "approved" : "rejected"}.`,
      );
      await load();
    } catch (err) {
      setActionError(adminError(err, "Could not save this review."));
    } finally {
      setReviewingId(null);
    }
  }

  const isLoading = loading;

  return (
    <div>
      <AdminSectionHeader
        title="ID verification"
        subtitle="Review identity submissions from customers. ID numbers are masked by default and only shown when you reveal a row."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {actionError && <ErrorBanner message={actionError} />}
        {loadError && (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        )}
      </div>

      <div
        className="mt-4 flex flex-wrap gap-2"
        role="group"
        aria-label="Filter by status"
      >
        {STATUS_FILTERS.map((filter) => {
          const active = statusFilter === filter.value;
          return (
            <button
              key={filter.value}
              type="button"
              onClick={() => setStatusFilter(filter.value)}
              aria-pressed={active}
              className={`${chipClass} ${
                active
                  ? "bg-violet-600 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              {filter.label} ({counts[filter.value] ?? 0})
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search by customer, legal name, ID type or last 4 digits"
          label="id-verification-search"
        />
      </div>

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : visibleRecords.length === 0 ? (
        <div className={`${cardClass} mt-4 text-center`}>
          <ShieldCheck
            className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500"
            aria-hidden
          />
          <p className="mt-2 font-bold text-slate-900 dark:text-white">
            Nothing to review here
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {records.length === 0
              ? "When customers submit ID verification, their records will appear here."
              : "No records match this filter and search. Try another status."}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedRecords.map((record) => {
              const profile = profilesById.get(record.user_id);
              const revealed = revealedIds.has(record.id);
              const confirming =
                pendingReview?.id === record.id ? pendingReview.status : null;
              return (
                <li key={record.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {record.legal_name}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        {profile ? customerLabel(profile) : "Unknown customer"}
                      
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Submitted {formatTxDateTime(record.created_at)}
                        {record.reviewed_at
                          ? ` · Reviewed ${formatTxDateTime(record.reviewed_at)}`
                          : record.updated_at !== record.created_at
                            ? ` · Updated ${formatTxDateTime(record.updated_at)}`
                            : ""}
                      </p>
                    </div>
                    <StatusPill status={record.status} />
                  </div>

                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        ID type
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {record.id_type}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        ID number
                      </dt>
                      <dd className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="break-all font-mono font-semibold text-slate-900 dark:text-white">
                          {revealed
                            ? record.id_number
                            : maskedIdNumber(record.id_number)}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleReveal(record.id)}
                          aria-pressed={revealed}
                          aria-label={`${revealed ? "Hide" : "Reveal"} ID number for ${record.legal_name}`}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          {revealed ? (
                            <EyeOff className="h-4 w-4" aria-hidden />
                          ) : (
                            <Eye className="h-4 w-4" aria-hidden />
                          )}
                          {revealed ? "Hide" : "Reveal"}
                        </button>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Date of birth
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {formatDateOfBirth(record.date_of_birth)}
                      </dd>
                    </div>
                  </dl>

                  {record.admin_note && (
                    <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <span className="font-bold">Admin note: </span>
                      {record.admin_note}
                    </p>
                  )}

                  <div className="mt-4">
                    <label htmlFor={`id-note-${record.id}`} className={labelClass}>
                      Note for this decision (optional)
                    </label>
                    <input
                      id={`id-note-${record.id}`}
                      type="text"
                      value={notes[record.id] ?? ""}
                      onChange={(event) => {
                        setNotes((current) => ({
                          ...current,
                          [record.id]: event.target.value,
                        }));
                        setPendingReview(null);
                      }}
                      placeholder="For example: Details match the account profile"
                      className={inputClass}
                    />
                  </div>

                  {confirming ? (
                    <div className="mt-3">
                      <ConfirmInline
                        message={`${confirming === "approved" ? "Approve" : "Reject"} ID verification for ${record.legal_name}?`}
                        confirmLabel={
                          confirming === "approved"
                            ? "Approve verification"
                            : "Reject verification"
                        }
                        danger={confirming === "rejected"}
                        busy={reviewingId === record.id}
                        onConfirm={() => void handleReview(record, confirming)}
                        onCancel={() => setPendingReview(null)}
                      />
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={
                          reviewingId === record.id ||
                          record.status === "approved"
                        }
                        onClick={() =>
                          setPendingReview({ id: record.id, status: "approved" })
                        }
                        className={`${chipClass} bg-teal-600 text-white shadow-sm hover:bg-teal-700`}
                      >
                        {reviewingId === record.id && (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                        )}
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={
                          reviewingId === record.id ||
                          record.status === "rejected"
                        }
                        onClick={() =>
                          setPendingReview({ id: record.id, status: "rejected" })
                        }
                        className={`${chipClass} bg-rose-600 text-white shadow-sm hover:bg-rose-700`}
                      >
                        Reject
                      </button>
                      {record.status !== "pending" && (
                        <p className="flex min-h-11 items-center text-xs text-slate-500 dark:text-slate-400">
                          Already {record.status}. Choosing the other decision
                          will change it.
                        </p>
                      )}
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
            label="ID verification records"
          />
        </div>
      )}
    </div>
  );
}
