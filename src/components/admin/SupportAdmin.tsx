import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { ChevronDown, Loader2, LifeBuoy } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { sendTransactionalEmail } from "../../lib/email";
import { formatTxDateTime } from "../../lib/banking";
import type { SupportTicket } from "../../lib/types";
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

type TicketStatus = SupportTicket["status"];

type AdminSupportTicket = SupportTicket & {
  admin_reply?: string | null;
  replied_at?: string | null;
};

const STATUS_FILTERS: Array<{ value: TicketStatus | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

const STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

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

/**
 * Admin inbox for customer support tickets. Replies and status
 * changes go through the admin_reply_support database function,
 * which also notifies the customer.
 */
export default function SupportAdmin() {
  const { profileMap: profilesById } = useProfiles();

  const [tickets, setTickets] = useState<AdminSupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<TicketStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<TicketStatus>("open");
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("support_tickets")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setTickets((data as AdminSupportTicket[] | null) ?? []);
    } catch (err) {
      setLoadError(adminError(err, "Could not load support tickets."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);


  const counts = useMemo(() => {
    const result: Record<string, number> = { all: tickets.length };
    for (const ticket of tickets) {
      result[ticket.status] = (result[ticket.status] ?? 0) + 1;
    }
    return result;
  }, [tickets]);

  const visibleTickets = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (statusFilter !== "all" && ticket.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const profile = profilesById.get(ticket.user_id);
      return [
        profile?.full_name,
        profile?.email,
        ticket.subject,
        ticket.category,
        ticket.message,
        ticket.admin_reply,
        STATUS_LABELS[ticket.status],
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [tickets, statusFilter, search, profilesById]);

  const {
    pageItems: pagedTickets,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleTickets, 10, `${search}|${statusFilter}`);

  function toggleTicket(ticket: AdminSupportTicket) {
    setActionError(null);
    setConfirmClose(false);
    if (selectedId === ticket.id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(ticket.id);
    setReplyDraft(ticket.admin_reply ?? "");
    setStatusDraft(ticket.status);
  }

  async function saveTicket(
    ticket: AdminSupportTicket,
    reply: string,
    status: TicketStatus,
  ) {
    setSaving(true);
    setActionError(null);
    setSuccess(null);
    try {
      const { error } = await requireSupabase().rpc("admin_reply_support", {
        p_ticket_id: ticket.id,
        p_reply: reply,
        p_status: status,
      });
      if (error) throw error;
      if (reply.trim()) {
        void sendTransactionalEmail(
          "support_reply",
          { subject: ticket.subject, message: reply },
          { recipientUserId: ticket.user_id },
        );
      }
      setConfirmClose(false);
      setReplyDraft(reply);
      setStatusDraft(status);
      setSuccess(
        `Ticket "${ticket.subject}" updated to ${STATUS_LABELS[status]}.`,
      );
      await load();
    } catch (err) {
      setActionError(adminError(err, "Could not update this ticket."));
    } finally {
      setSaving(false);
    }
  }

  function handleSave(ticket: AdminSupportTicket) {
    const reply = replyDraft.trim();
    if (!reply && statusDraft === ticket.status) {
      setActionError("Write a reply or choose a new status before saving.");
      return;
    }
    void saveTicket(ticket, reply || ticket.admin_reply || "", statusDraft);
  }

  function handleQuickStatus(
    ticket: AdminSupportTicket,
    status: TicketStatus,
  ) {
    if (status === "closed") {
      setConfirmClose(true);
      return;
    }
    void saveTicket(
      ticket,
      replyDraft.trim() || ticket.admin_reply || "",
      status,
    );
  }

  const isLoading = loading;

  return (
    <div>
      <AdminSectionHeader
        title="Support tickets"
        subtitle="Read customer messages, send a reply and move each ticket to the right status. Customers are notified when you reply."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {actionError && <ErrorBanner message={actionError} />}
        {loadError && (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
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
          placeholder="Search by customer, subject, category or message"
          label="support-ticket-search"
        />
      </div>

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : visibleTickets.length === 0 ? (
        <div className={`${cardClass} mt-4 text-center`}>
          <LifeBuoy
            className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500"
            aria-hidden
          />
          <p className="mt-2 font-bold text-slate-900 dark:text-white">
            No tickets here
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {tickets.length === 0
              ? "When customers contact support, their tickets will appear here."
              : "No tickets match this filter and search. Try another status."}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedTickets.map((ticket) => {
              const profile = profilesById.get(ticket.user_id);
              const isSelected = selectedId === ticket.id;
              return (
                <li key={ticket.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {ticket.subject}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        {profile ? customerLabel(profile) : "Unknown customer"}
                      
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {ticket.category} · Opened{" "}
                        {formatTxDateTime(ticket.created_at)}
                        {ticket.updated_at !== ticket.created_at
                          ? ` · Updated ${formatTxDateTime(ticket.updated_at)}`
                          : ""}
                      </p>
                    </div>
                    <StatusPill status={ticket.status} />
                  </div>

                  <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">
                    {ticket.message}
                  </p>

                  {ticket.admin_reply && (
                    <div className="mt-3 rounded-2xl bg-violet-50 px-4 py-3 dark:bg-violet-500/10">
                      <p className="text-xs font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">
                        Your reply
                        {ticket.replied_at
                          ? ` · ${formatTxDateTime(ticket.replied_at)}`
                          : ""}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">
                        {ticket.admin_reply}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleTicket(ticket)}
                    aria-expanded={isSelected}
                    className={`${chipClass} mt-3 border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
                  >
                    {isSelected ? "Close reply form" : "Reply and update status"}
                    <ChevronDown
                      className={`h-4 w-4 transition ${isSelected ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {isSelected && (
                    <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
                      <label htmlFor={`support-reply-${ticket.id}`} className={labelClass}>
                        Reply to the customer
                      </label>
                      <textarea
                        id={`support-reply-${ticket.id}`}
                        value={replyDraft}
                        onChange={(event) => setReplyDraft(event.target.value)}
                        rows={4}
                        placeholder="Write a helpful reply. The customer will see it on their support page."
                        className={`${inputClass} min-h-28 resize-y`}
                      />
                      <div className="mt-3 grid gap-3 sm:grid-cols-[220px_1fr] sm:items-end">
                        <div>
                          <label
                            htmlFor={`support-status-${ticket.id}`}
                            className={labelClass}
                          >
                            Ticket status
                          </label>
                          <select
                            id={`support-status-${ticket.id}`}
                            value={statusDraft}
                            onChange={(event) =>
                              setStatusDraft(event.target.value as TicketStatus)
                            }
                            className={inputClass}
                          >
                            {STATUS_FILTERS.filter(
                              (filter) => filter.value !== "all",
                            ).map((filter) => (
                              <option key={filter.value} value={filter.value}>
                                {filter.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSave(ticket)}
                            className={primaryButtonClass}
                          >
                            {saving && (
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                            )}
                            Save reply
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setSelectedId(null)}
                            className={secondaryButtonClass}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>

                      <p className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Quick status
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(["in_progress", "resolved", "closed"] as TicketStatus[])
                          .filter((status) => status !== ticket.status)
                          .map((status) => (
                            <button
                              key={status}
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickStatus(ticket, status)}
                              className={`${chipClass} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
                            >
                              Mark {STATUS_LABELS[status].toLowerCase()}
                            </button>
                          ))}
                      </div>
                      {confirmClose && (
                        <div className="mt-3">
                          <ConfirmInline
                            message="Close this ticket? The customer can open a new ticket if they still need help."
                            confirmLabel="Close ticket"
                            danger
                            busy={saving}
                            onConfirm={() =>
                              void saveTicket(
                                ticket,
                                replyDraft.trim() || ticket.admin_reply || "",
                                "closed",
                              )
                            }
                            onCancel={() => setConfirmClose(false)}
                          />
                        </div>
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
            label="Support tickets"
          />
        </div>
      )}
    </div>
  );
}
