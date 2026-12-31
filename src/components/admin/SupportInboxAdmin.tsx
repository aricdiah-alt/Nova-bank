import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Inbox,
  Loader2,
  Mail,
  MailOpen,
  Paperclip,
  Send,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { Pagination, usePagination } from "../Pagination";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatTxDateTime } from "../../lib/banking";
import { AdminSectionHeader, SearchBox, StatusPill, cardClass } from "./shared";

type Status = "unread" | "read" | "replied" | "closed";

interface SupportEmail {
  id: string;
  from_name: string | null;
  from_email: string;
  to_email: string;
  subject: string;
  text_body: string | null;
  html_body: string | null;
  status: Status;
  received_at: string;
}

interface SupportReply {
  id: string;
  body: string;
  created_at: string;
}

interface SupportAttachment {
  id: string;
  filename: string | null;
  content_type: string | null;
}

const FILTERS: Array<{ value: Status | "all"; label: string }> = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "read", label: "Read" },
  { value: "replied", label: "Replied" },
  { value: "closed", label: "Closed" },
];

function preview(email: SupportEmail): string {
  const text = (email.text_body ?? "").replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 140);
  const html = (email.html_body ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return html.slice(0, 140) || "No message text";
}

function plainBody(email: SupportEmail): string {
  if (email.text_body?.trim()) return email.text_body;
  return (email.html_body ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .trim() || "No message text";
}

export default function SupportInboxAdmin() {
  const [emails, setEmails] = useState<SupportEmail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [replies, setReplies] = useState<SupportReply[]>([]);
  const [attachments, setAttachments] = useState<SupportAttachment[]>([]);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState<{ title: string; message: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!popup) return;
    const timer = window.setTimeout(() => setPopup(null), 4000);
    return () => window.clearTimeout(timer);
  }, [popup]);

  const load = useCallback(async () => {
    setError(null);
    const { data, error: loadError } = await requireSupabase()
      .from("support_emails")
      .select("id,from_name,from_email,to_email,subject,text_body,html_body,status,received_at")
      .order("received_at", { ascending: false })
      .limit(500);
    if (loadError) {
      setEmails([]);
      setError(
        "The Support Inbox could not load. Run db/phase20-support-inbox.sql in the Supabase SQL Editor, then refresh.",
      );
      return;
    }
    setEmails((data as SupportEmail[] | null) ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (emails ?? []).filter((email) => {
      if (filter !== "all" && email.status !== filter) return false;
      if (!term) return true;
      return (
        email.from_email.toLowerCase().includes(term) ||
        (email.from_name ?? "").toLowerCase().includes(term) ||
        email.subject.toLowerCase().includes(term)
      );
    });
  }, [emails, filter, search]);

  const { pageItems, page, totalPages, setPage, listRef } = usePagination(
    filtered,
    10,
    `${filter}:${search}`,
  );
  const open = (emails ?? []).find((email) => email.id === openId) ?? null;
  const unread = (emails ?? []).filter((email) => email.status === "unread").length;

  const setStatus = async (email: SupportEmail, status: Status) => {
    const { error: updateError } = await requireSupabase()
      .from("support_emails")
      .update({ status })
      .eq("id", email.id);
    if (updateError) {
      setError("That change could not be saved. Try again.");
      return false;
    }
    setEmails((current) =>
      (current ?? []).map((row) => (row.id === email.id ? { ...row, status } : row)),
    );
    return true;
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const bulkSetStatus = async (status: Status) => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    setError(null);
    const ids = [...selectedIds];
    const { error: updateError } = await requireSupabase()
      .from("support_emails")
      .update({ status })
      .in("id", ids);
    setBulkBusy(false);
    if (updateError) {
      setError("The selected messages could not be updated. Try again.");
      return;
    }
    setEmails((current) =>
      (current ?? []).map((row) => (ids.includes(row.id) ? { ...row, status } : row)),
    );
    setSelectedIds([]);
    const label =
      status === "closed" ? "closed" : status === "unread" ? "marked as unread" : "marked as read";
    setPopup({
      title: status === "closed" ? "Conversations closed" : `Marked as ${status}`,
      message: `${ids.length} selected ${ids.length === 1 ? "message has" : "messages have"} been ${label}.`,
    });
  };

  const bulkDelete = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    const ids = [...selectedIds];
    if (
      !window.confirm(
        `Delete ${ids.length} selected ${ids.length === 1 ? "message" : "messages"}? This cannot be undone.`,
      )
    ) {
      return;
    }
    setBulkBusy(true);
    setError(null);
    const { error: deleteError } = await requireSupabase()
      .from("support_emails")
      .delete()
      .in("id", ids);
    setBulkBusy(false);
    if (deleteError) {
      setError("The selected messages could not be deleted. Try again.");
      return;
    }
    setEmails((current) => (current ?? []).filter((row) => !ids.includes(row.id)));
    setSelectedIds([]);
    setPopup({
      title: "Messages deleted",
      message: `${ids.length} selected ${ids.length === 1 ? "message has" : "messages have"} been deleted.`,
    });
  };

  const openEmail = async (email: SupportEmail) => {
    setOpenId(email.id);
    setReplyText("");
    setSuccess(null);
    setError(null);
    if (email.status === "unread") void setStatus(email, "read");
    const supabase = requireSupabase();
    const [replyRes, attachmentRes] = await Promise.all([
      supabase
        .from("support_replies")
        .select("id,body,created_at")
        .eq("support_email_id", email.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("support_attachments")
        .select("id,filename,content_type")
        .eq("support_email_id", email.id),
    ]);
    setReplies((replyRes.data as SupportReply[] | null) ?? []);
    setAttachments((attachmentRes.data as SupportAttachment[] | null) ?? []);
  };

  const sendReply = async () => {
    if (!open || !replyText.trim()) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("You must be signed in.");
      const response = await fetch("/api/support/reply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ supportEmailId: open.id, body: replyText.trim() }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !result.ok) {
        throw new Error(result.error || "The reply could not be sent.");
      }
      setReplies((current) => [
        ...current,
        { id: `sent-${Date.now()}`, body: replyText.trim(), created_at: new Date().toISOString() },
      ]);
      setReplyText("");
      setEmails((current) =>
        (current ?? []).map((row) =>
          row.id === open.id ? { ...row, status: "replied" as Status } : row,
        ),
      );
      setSuccess("Reply sent to the client by email.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The reply could not be sent.");
    } finally {
      setBusy(false);
    }
  };

  const popupCard = popup ? (
    <div
      role="status"
      aria-live="polite"
      className="nova-popup-card fixed right-4 bottom-4 left-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-2xl bg-slate-900 p-4 text-white shadow-2xl ring-1 ring-white/10 sm:right-6 sm:bottom-6 sm:left-auto sm:w-full dark:bg-white dark:text-slate-900"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400 dark:text-emerald-600">
        <CheckCircle2 className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-extrabold">{popup.title}</span>
        <span className="mt-0.5 block text-sm opacity-80">{popup.message}</span>
      </span>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => setPopup(null)}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-70 transition hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  if (open) {
    return (
      <div>
        {popupCard}
        <AdminSectionHeader
          title="Support Inbox"
          subtitle="Emails sent to support@novaapaybanking.com."
        />
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {error && <ErrorBanner message={error} />}
        <button
          type="button"
          onClick={() => setOpenId(null)}
          className={`${secondaryButtonClass} mt-4 inline-flex min-h-11 items-center gap-2`}
        >
          <ArrowLeft className="h-4 w-4" /> Back to inbox
        </button>
        <section className={`${cardClass} mt-4 p-5 sm:p-6`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-extrabold break-words text-slate-900 dark:text-slate-100">
                {open.subject}
              </h2>
              <p className="mt-1 text-sm break-words text-slate-600 dark:text-slate-300">
                From {open.from_name ? `${open.from_name} ` : ""}&lt;{open.from_email}&gt;
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatTxDateTime(open.received_at)} · To {open.to_email}
              </p>
            </div>
            <StatusPill status={open.status} />
          </div>
          <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm whitespace-pre-wrap break-words text-slate-800 dark:bg-slate-800 dark:text-slate-100">
            {plainBody(open)}
          </div>
          {attachments.length > 0 && (
            <div className="mt-4 space-y-1">
              {attachments.map((file) => (
                <p key={file.id} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <Paperclip className="h-4 w-4" />
                  {file.filename || "Attachment"}
                  {file.content_type ? ` (${file.content_type})` : ""}
                </p>
              ))}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Attachment names are saved. Download links from Resend expire, so files are not stored here.
              </p>
            </div>
          )}
          {replies.length > 0 && (
            <div className="mt-6 space-y-3">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">Your replies</h3>
              {replies.map((reply) => (
                <div key={reply.id} className="rounded-2xl border border-violet-100 bg-violet-50 p-4 dark:border-violet-900 dark:bg-violet-950">
                  <p className="text-xs font-bold text-violet-700 dark:text-violet-300">
                    Nova Bank Support · {formatTxDateTime(reply.created_at)}
                  </p>
                  <p className="mt-2 text-sm whitespace-pre-wrap break-words text-slate-800 dark:text-slate-100">
                    {reply.body}
                  </p>
                </div>
              ))}
            </div>
          )}
          <label className="mt-6 block text-sm font-extrabold text-slate-900 dark:text-slate-100" htmlFor="support-reply">
            Reply to client
          </label>
          <textarea
            id="support-reply"
            value={replyText}
            onChange={(event) => setReplyText(event.target.value)}
            rows={6}
            placeholder="Write your reply. It will be sent from support@novaapaybanking.com."
            className={`${inputClass} mt-2 w-full`}
          />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={busy || !replyText.trim()}
              onClick={() => void sendReply()}
              className={`${primaryButtonClass} inline-flex min-h-11 flex-1 items-center justify-center gap-2 disabled:opacity-50`}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Send reply
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void setStatus(open, "closed").then(
                  (ok) =>
                    ok &&
                    setPopup({
                      title: "Conversation closed",
                      message: "This conversation has been closed.",
                    }),
                )
              }
              className={`${secondaryButtonClass} inline-flex min-h-11 flex-1 items-center justify-center`}
            >
              Close conversation
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void setStatus(open, "unread").then(
                  (ok) =>
                    ok &&
                    setPopup({
                      title: "Marked as unread",
                      message: "This conversation has been marked as unread.",
                    }),
                )
              }
              className={`${secondaryButtonClass} inline-flex min-h-11 flex-1 items-center justify-center gap-2`}
            >
              <MailOpen className="h-4 w-4" /> Mark unread
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div ref={listRef}>
      {popupCard}
      <AdminSectionHeader
        title="Support Inbox"
        subtitle={`Emails sent to support@novaapaybanking.com.${unread > 0 ? ` ${unread} unread.` : ""}`}
      />
      {success && <SuccessBanner>{success}</SuccessBanner>}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      <div className="mt-4 flex flex-col gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search sender or subject" />
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              className={`min-h-11 rounded-full px-4 text-sm font-extrabold ${
                filter === item.value
                  ? "nova-gradient text-white"
                  : "bg-white text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {filtered.length > 0 && (
        <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-white p-3 ring-1 ring-slate-200 sm:flex-row sm:items-center dark:bg-slate-900 dark:ring-slate-700">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-extrabold text-slate-800 dark:text-slate-100">
            <input
              type="checkbox"
              checked={filtered.every((email) => selectedIds.includes(email.id))}
              onChange={(event) =>
                setSelectedIds(event.target.checked ? filtered.map((email) => email.id) : [])
              }
              className="h-5 w-5 shrink-0 accent-violet-600"
            />
            Select all messages
          </label>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            {selectedIds.length} selected
          </span>
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap gap-2 sm:ml-auto">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void bulkSetStatus("read")}
                className={`${secondaryButtonClass} inline-flex min-h-11 items-center gap-2 disabled:opacity-50`}
              >
                <MailOpen className="h-4 w-4" /> Mark read
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void bulkSetStatus("unread")}
                className={`${secondaryButtonClass} inline-flex min-h-11 items-center gap-2 disabled:opacity-50`}
              >
                <Mail className="h-4 w-4" /> Mark unread
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void bulkSetStatus("closed")}
                className={`${secondaryButtonClass} inline-flex min-h-11 items-center gap-2 disabled:opacity-50`}
              >
                <XCircle className="h-4 w-4" /> Close
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void bulkDelete()}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-red-600 px-4 text-sm font-extrabold text-white disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setSelectedIds([])}
                className={`${secondaryButtonClass} inline-flex min-h-11 items-center disabled:opacity-50`}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
      {emails === null ? (
        <SkeletonRows rows={4} />
      ) : pageItems.length === 0 ? (
        <section className={`${cardClass} mt-4 p-8 text-center`}>
          <Inbox className="mx-auto h-10 w-10 text-slate-400" />
          <h2 className="mt-3 font-extrabold text-slate-900 dark:text-slate-100">No emails here</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            When a client emails support@novaapaybanking.com, it will appear here as unread.
          </p>
        </section>
      ) : (
        <section className={`${cardClass} mt-4 divide-y divide-slate-100 dark:divide-slate-800`}>
          {pageItems.map((email) => (
            <div
              key={email.id}
              className={`flex items-start gap-2 p-4 transition sm:p-5 ${
                selectedIds.includes(email.id)
                  ? "bg-violet-50 dark:bg-violet-950"
                  : "hover:bg-violet-50 dark:hover:bg-violet-950"
              }`}
            >
              <label
                className="flex min-h-11 cursor-pointer items-center px-1"
                aria-label={`Select message from ${email.from_email}`}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(email.id)}
                  onChange={() => toggleSelected(email.id)}
                  className="h-5 w-5 shrink-0 accent-violet-600"
                />
              </label>
              <button
                type="button"
                onClick={() => void openEmail(email)}
                className="min-w-0 flex-1 text-left"
              >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className={`min-w-0 truncate text-sm ${email.status === "unread" ? "font-extrabold text-slate-900 dark:text-slate-100" : "font-bold text-slate-700 dark:text-slate-200"}`}>
                  {email.from_name || email.from_email}
                  {email.from_name ? ` <${email.from_email}>` : ""}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {formatTxDateTime(email.received_at)}
                  </span>
                  <StatusPill status={email.status} />
                </span>
              </span>
              <span className={`mt-1 block truncate text-sm ${email.status === "unread" ? "font-extrabold text-slate-900 dark:text-slate-100" : "text-slate-700 dark:text-slate-200"}`}>
                {email.subject}
              </span>
              <span className="mt-1 block truncate text-sm text-slate-500 dark:text-slate-400">
                {preview(email)}
              </span>
              </button>
            </div>
          ))}
        </section>
      )}
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} label="Support emails" />
    </div>
  );
}
