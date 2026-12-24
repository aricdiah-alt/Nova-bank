import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Send } from "lucide-react";
import {
  ErrorBanner,
  SuccessBanner,
  inputClass,
  labelClass,
} from "../banking";
import { Pagination, usePagination } from "../Pagination";
import { sendBroadcastEmail } from "../../lib/email";
import { requireSupabase } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import {
  AdminSectionHeader,
  SearchBox,
  cardClass,
  smallButtonClass,
  smallPrimaryButtonClass,
  useProfiles,
} from "./shared";

interface EmailLog {
  id: string;
  recipient: string;
  template: string;
  subject: string;
  status: string;
  error: string | null;
  created_at: string;
}

const GREETING_MESSAGE =
  "Season's Greetings from all of us at Nova Bank. Thank you for being part of our journey this year. Wishing you a joyful season and a prosperous New Year.";

export default function EmailBroadcastAdmin() {
  const { profileList } = useProfiles();
  const { user } = useAuth();
  const [testEmail, setTestEmail] = useState("");
  const [testEmailTouched, setTestEmailTouched] = useState(false);
  const [template, setTemplate] = useState<"greeting" | "custom">("greeting");
  const [subject, setSubject] = useState("Season's Greetings from Nova Bank");
  const [message, setMessage] = useState(GREETING_MESSAGE);
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<"test" | "broadcast" | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    try {
      const { data, error: queryError } = await requireSupabase()
        .from("email_logs")
        .select("id, recipient, template, subject, status, error, created_at")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (queryError) throw queryError;
      setLogs((data as EmailLog[] | null) ?? []);
      setLogsError(null);
    } catch {
      setLogs([]);
      setLogsError(
        "Email logs are not set up yet. Run db/phase19-email.sql in Supabase to record sent emails here.",
      );
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  // Prefill the test recipient with the admin email; the admin can change
  // it to the email used for the Resend account.
  useEffect(() => {
    if (!testEmailTouched && user?.email) setTestEmail(user.email);
  }, [testEmailTouched, user?.email]);

  const visibleProfiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return profileList;
    return profileList.filter((profile) =>
      [profile.full_name, profile.email]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [profileList, search]);

  const {
    pageItems: pagedLogs,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(logs, 10);

  function chooseTemplate(next: "greeting" | "custom") {
    setTemplate(next);
    if (next === "greeting") {
      setSubject("Season's Greetings from Nova Bank");
      setMessage(GREETING_MESSAGE);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSend(kind: "test" | "broadcast") {
    setSending(kind);
    setError(null);
    setSuccess(null);
    setConfirmSend(false);
    try {
      const result = await sendBroadcastEmail({
        template,
        subject: subject.trim(),
        message: message.trim(),
        audience: kind === "test" ? "test" : audience,
        recipientUserIds:
          kind === "broadcast" && audience === "selected"
            ? [...selectedIds]
            : undefined,
        testEmail: kind === "test" ? testEmail.trim() : undefined,
      });
      if (result.configured === false) {
        setNotConfigured(true);
        setError(result.error ?? "Email is not configured yet.");
        return;
      }
      setNotConfigured(false);
      if (result.ok) {
        setSuccess(
          kind === "test"
            ? `Test email sent to ${testEmail.trim() || "your admin email address"}. Check that inbox.`
            : `Broadcast sent to ${result.sent ?? 0} customer${result.sent === 1 ? "" : "s"}.`,
        );
      } else {
        setError(
          result.error ??
            `Email finished with ${result.sent ?? 0} sent and ${result.failed ?? 0} failed.`,
        );
      }
      await loadLogs();
    } finally {
      setSending(null);
    }
  }

  const recipientCount =
    audience === "all" ? profileList.length : selectedIds.size;

  return (
    <div>
      <AdminSectionHeader
        title="Email broadcast"
        subtitle="Send the Season's Greetings design or a custom message to all customers or selected customers. Transactional emails like deposits, transfers and decisions are sent automatically."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {error && <ErrorBanner message={error} />}
        {notConfigured && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p className="font-extrabold">Email is not switched on yet</p>
            <p className="mt-1">
              Create a free Resend account, then in Vercel open this project,
              Settings, Environment Variables, and add RESEND_API_KEY with
              your Resend key. Optionally add EMAIL_FROM, for example Nova
              Bank &lt;support@yourdomain&gt; once your domain is verified
              in Resend. Redeploy, then send a test email here.
            </p>
          </div>
        )}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className={cardClass}>
          <h3 className="font-extrabold text-slate-900 dark:text-white">
            Compose
          </h3>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="email-template" className={labelClass}>
                Template
              </label>
              <select
                id="email-template"
                value={template}
                onChange={(event) =>
                  chooseTemplate(event.target.value as "greeting" | "custom")
                }
                className={inputClass}
              >
                <option value="greeting">Season's Greetings</option>
                <option value="custom">Custom message</option>
              </select>
            </div>
            <div>
              <label htmlFor="email-subject" className={labelClass}>
                Subject
              </label>
              <input
                id="email-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="email-message" className={labelClass}>
                Message
              </label>
              <textarea
                id="email-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={6}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="email-audience" className={labelClass}>
                Audience
              </label>
              <select
                id="email-audience"
                value={audience}
                onChange={(event) =>
                  setAudience(event.target.value as "all" | "selected")
                }
                className={inputClass}
              >
                <option value="all">
                  All customers ({profileList.length})
                </option>
                <option value="selected">Selected customers</option>
              </select>
            </div>

            {audience === "selected" && (
              <div className="space-y-3">
                <SearchBox
                  value={search}
                  onChange={setSearch}
                  placeholder="Search customers"
                  label="Search customers"
                />
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {visibleProfiles.map((profile) => (
                    <label
                      key={profile.id}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 px-4 py-2 dark:border-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(profile.id)}
                        onChange={() => toggleSelected(profile.id)}
                        className="h-5 w-5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                          {profile.full_name || profile.email}
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {profile.email}
                        </span>
                      </span>
                    </label>
                  ))}
                  {visibleProfiles.length === 0 && (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No customers match that search.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="email-test-recipient" className={labelClass}>
                Test recipient email
              </label>
              <input
                id="email-test-recipient"
                type="email"
                value={testEmail}
                onChange={(event) => {
                  setTestEmailTouched(true);
                  setTestEmail(event.target.value);
                }}
                placeholder="Enter Resend account email"
                className={inputClass}
              />
              <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
                Until your domain is verified in Resend, test emails only
                deliver to the email you used to create your Resend account.
                Enter that email here.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={sending !== null || !testEmail.trim()}
                onClick={() => void handleSend("test")}
                className={smallButtonClass}
              >
                {sending === "test" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Mail className="h-4 w-4" aria-hidden />
                )}
                Send test to me
              </button>
              <button
                type="button"
                disabled={
                  sending !== null ||
                  recipientCount === 0 ||
                  !subject.trim() ||
                  !message.trim()
                }
                onClick={() => setConfirmSend(true)}
                className={smallPrimaryButtonClass}
              >
                {sending === "broadcast" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="h-4 w-4" aria-hidden />
                )}
                Send broadcast
              </button>
            </div>

            {confirmSend && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
                  Send this email to {recipientCount} customer
                  {recipientCount === 1 ? "" : "s"}?
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSend("broadcast")}
                    className={smallPrimaryButtonClass}
                  >
                    Yes, send now
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSend(false)}
                    className={smallButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={cardClass} aria-label="Email preview">
          <h3 className="font-extrabold text-slate-900 dark:text-white">
            Preview
          </h3>
          <div className="mt-4 overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700">
            <div className="bg-[#13294b] px-6 py-4 text-lg font-extrabold tracking-wide text-white">
              NOVA BANK
            </div>
            <div className="h-1 bg-[#c9a227]" />
            <div className="bg-white p-6 dark:bg-slate-900">
              {template === "greeting" ? (
                <div className="rounded-3xl bg-[#13294b] px-6 py-8 text-center">
                  <p className="text-xs font-extrabold tracking-[3px] text-[#c9a227]">
                    NOVA BANK
                  </p>
                  <p className="mt-3 text-3xl font-extrabold text-white">
                    Season's Greetings
                  </p>
                  <div className="mx-auto mt-4 h-1 w-16 rounded bg-[#c9a227]" />
                </div>
              ) : (
                <p className="text-2xl font-extrabold text-[#13294b] dark:text-white">
                  {subject || "Message from Nova Bank"}
                </p>
              )}
              <p className="mt-5 text-slate-700 dark:text-slate-200">
                Hello there,
              </p>
              <p className="mt-3 whitespace-pre-wrap leading-7 text-slate-700 dark:text-slate-200">
                {message}
              </p>
              <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
                Thank you for banking with Nova Bank.
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400 dark:text-slate-500">
            Nova Bank is a digital banking demonstration platform. Balances
            are simulated and no real funds are held or moved.
          </p>
        </section>
      </div>

      <section className={`${cardClass} mt-5`}>
        <h3 className="font-extrabold text-slate-900 dark:text-white">
          Recent emails
        </h3>
        {logsError && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            {logsError}
          </p>
        )}
        {!logsError && logs.length === 0 && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            No emails recorded yet.
          </p>
        )}
        <div ref={listRef} className="mt-4 space-y-3">
          {pagedLogs.map((log) => (
            <article
              key={log.id}
              className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words font-bold text-slate-800 dark:text-slate-100">
                    {log.subject}
                  </p>
                  <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">
                    {log.recipient} · {log.template.replaceAll("_", " ")}
                  </p>
                  {log.error && (
                    <p className="mt-1 break-words text-sm text-red-600 dark:text-red-300">
                      {log.error}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {log.status.replaceAll("_", " ")}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                {new Date(log.created_at).toLocaleString()}
              </p>
            </article>
          ))}
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label="Email logs"
        />
      </section>
    </div>
  );
}
