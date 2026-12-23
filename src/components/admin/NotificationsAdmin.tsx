import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { Bell, Loader2, Send } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatTxDateTime } from "../../lib/banking";
import type { Notification } from "../../lib/types";
import {
  AdminSectionHeader,
  ConfirmInline,
  SearchBox,
  cardClass,
  customerLabel,
  setupErrorMessage,
  useProfiles,
} from "./shared";

const ALL_USERS = "all";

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

function sentCountFrom(data: unknown): number | null {
  if (typeof data === "number" && Number.isFinite(data)) return data;
  if (Array.isArray(data) && data.length > 0) {
    return sentCountFrom(data[0]);
  }
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const key of ["sent", "sent_count", "count", "admin_send_notification"]) {
      const value = record[key];
      if (typeof value === "number" && Number.isFinite(value)) return value;
    }
  }
  return null;
}

/**
 * Admin notification sender. A null recipient broadcasts to every
 * customer through the admin_send_notification database function,
 * which returns how many notifications were sent.
 */
export default function NotificationsAdmin() {
  const { profileMap: profilesById, profileList: profiles } =
    useProfiles();

  const [recent, setRecent] = useState<Notification[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipient, setRecipient] = useState<string>(ALL_USERS);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [confirmBroadcast, setConfirmBroadcast] = useState(false);
  const [sending, setSending] = useState(false);
  const [recentSearch, setRecentSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      const [recentResult, countResult] = await Promise.all([
        supabase
          .from("notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(1000),
        supabase
          .from("notifications")
          .select("id", { count: "exact", head: true }),
      ]);
      if (recentResult.error) throw recentResult.error;
      if (countResult.error) throw countResult.error;
      setRecent((recentResult.data as Notification[] | null) ?? []);
      setTotalCount(countResult.count ?? 0);
    } catch (err) {
      setLoadError(adminError(err, "Could not load notifications."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);


  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort((a, b) =>
        customerLabel(a).localeCompare(customerLabel(b)),
      ),
    [profiles],
  );

  const visibleRecipients = useMemo(() => {
    const query = recipientSearch.trim().toLowerCase();
    if (!query) return sortedProfiles;
    return sortedProfiles.filter((profile) =>
      [profile.full_name, profile.email]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [sortedProfiles, recipientSearch]);

  const selectedProfile =
    recipient === ALL_USERS ? undefined : profilesById.get(recipient);
  const unreadInRecent = recent.filter(
    (notification) => !notification.is_read,
  ).length;

  const visibleRecent = useMemo(() => {
    const query = recentSearch.trim().toLowerCase();
    if (!query) return recent;
    return recent.filter((notification) => {
      const profile = profilesById.get(notification.user_id);
      return [
        profile?.full_name,
        profile?.email,
        notification.title,
        notification.body,
        notification.is_read ? "read" : "unread",
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [recent, recentSearch, profilesById]);

  const {
    pageItems: pagedRecent,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleRecent, 10, recentSearch);

  function validate(): boolean {
    setActionError(null);
    setSuccess(null);
    if (recipient !== ALL_USERS && !selectedProfile) {
      setActionError("Choose a customer, or select All users.");
      return false;
    }
    if (!title.trim()) {
      setActionError("Enter a notification title.");
      return false;
    }
    if (!body.trim()) {
      setActionError("Enter the notification message.");
      return false;
    }
    return true;
  }

  function requestSend() {
    if (!validate()) return;
    if (recipient === ALL_USERS) {
      setConfirmBroadcast(true);
      return;
    }
    void handleSend();
  }

  async function handleSend() {
    if (!validate()) return;
    setSending(true);
    try {
      const { data, error } = await requireSupabase().rpc(
        "admin_send_notification",
        {
          p_user_id: recipient === ALL_USERS ? null : recipient,
          p_title: title.trim(),
          p_body: body.trim(),
        },
      );
      if (error) throw error;
      const sent = sentCountFrom(data);
      setConfirmBroadcast(false);
      setTitle("");
      setBody("");
      setSuccess(
        sent === null
          ? recipient === ALL_USERS
            ? "Notification sent to all users."
            : `Notification sent to ${selectedProfile ? customerLabel(selectedProfile) : "the customer"}.`
          : `Notification sent to ${sent.toLocaleString("en-US")} ${
              sent === 1 ? "user" : "users"
            }.`,
      );
      await load();
    } catch (err) {
      setActionError(adminError(err, "Could not send this notification."));
    } finally {
      setSending(false);
    }
  }

  const isLoading = loading;

  return (
    <div>
      <AdminSectionHeader
        title="Notifications"
        subtitle="Send a notification to one customer or broadcast to everyone, then check the most recent notifications across all accounts."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {actionError && <ErrorBanner message={actionError} />}
        {loadError && (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        )}
      </div>

      <div className="mt-4 grid gap-3 grid-cols-3">
        <div className={cardClass}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Total sent
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            {totalCount.toLocaleString("en-US")}
          </p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Unread in latest 1000
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            {unreadInRecent.toLocaleString("en-US")}
          </p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Customers
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
            {profiles.length.toLocaleString("en-US")}
          </p>
        </div>
      </div>

      <section className={`${cardClass} mt-4`} aria-label="Send a notification">
        <h3 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-white">
          <Send className="h-5 w-5" aria-hidden /> Send a notification
        </h3>

        <div className="mt-4">
          <span className={labelClass}>Find a customer</span>
          <SearchBox
            value={recipientSearch}
            onChange={(value) => {
              setRecipientSearch(value);
              setConfirmBroadcast(false);
            }}
            placeholder="Search customers by name or email"
            label="notification-recipient-search"
          />
        </div>

        <div className="mt-3">
          <label htmlFor="notification-recipient" className={labelClass}>
            Recipient
          </label>
          <select
            id="notification-recipient"
            value={recipient}
            onChange={(event) => {
              setRecipient(event.target.value);
              setConfirmBroadcast(false);
            }}
            className={inputClass}
          >
            <option value={ALL_USERS}>
              All users ({profiles.length.toLocaleString("en-US")} customers)
            </option>
            {selectedProfile &&
              !visibleRecipients.some(
                (profile) => profile.id === selectedProfile.id,
              ) && (
                <option value={selectedProfile.id}>
                  {customerLabel(selectedProfile)}
                </option>
              )}
            {visibleRecipients.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {customerLabel(profile)}
              </option>
            ))}
          </select>
          {recipientSearch.trim() && visibleRecipients.length === 0 && (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              No customers match that search. All users is still available
              above.
            </p>
          )}
        </div>

        <div className="mt-3">
          <label htmlFor="notification-title" className={labelClass}>
            Title
          </label>
          <input
            id="notification-title"
            type="text"
            value={title}
            maxLength={120}
            onChange={(event) => {
              setTitle(event.target.value);
              setConfirmBroadcast(false);
            }}
            placeholder="For example: Planned maintenance this weekend"
            className={inputClass}
          />
          <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
            {title.length}/120
          </p>
        </div>

        <div>
          <label htmlFor="notification-body" className={labelClass}>
            Message
          </label>
          <textarea
            id="notification-body"
            value={body}
            maxLength={1000}
            rows={4}
            onChange={(event) => {
              setBody(event.target.value);
              setConfirmBroadcast(false);
            }}
            placeholder="Write the message customers will see in their notifications."
            className={`${inputClass} min-h-28 resize-y`}
          />
          <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
            {body.length}/1000
          </p>
        </div>

        {confirmBroadcast ? (
          <div className="mt-2">
            <ConfirmInline
              message={`Send "${title.trim()}" to all ${profiles.length.toLocaleString("en-US")} customers? This cannot be unsent.`}
              confirmLabel="Send to all users"
              busy={sending}
              onConfirm={() => void handleSend()}
              onCancel={() => setConfirmBroadcast(false)}
            />
          </div>
        ) : (
          <button
            type="button"
            disabled={sending}
            onClick={requestSend}
            className={`${primaryButtonClass} mt-2 w-full sm:w-auto`}
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Send className="h-4 w-4" aria-hidden />
            )}
            {recipient === ALL_USERS
              ? "Review broadcast"
              : `Send to ${selectedProfile ? customerLabel(selectedProfile) : "customer"}`}
          </button>
        )}
      </section>

      <h3 className="mt-8 text-lg font-extrabold text-slate-900 dark:text-white">
        Recent notifications
      </h3>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        The latest 1000 notifications across all customers, out of{" "}
        {totalCount.toLocaleString("en-US")} in total.
      </p>
      <div className="mt-3">
        <SearchBox
          value={recentSearch}
          onChange={setRecentSearch}
          placeholder="Search recent notifications by customer, title or message"
          label="notification-recent-search"
        />
      </div>

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : visibleRecent.length === 0 ? (
        <div className={`${cardClass} mt-4 text-center`}>
          <Bell
            className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500"
            aria-hidden
          />
          <p className="mt-2 font-bold text-slate-900 dark:text-white">
            No notifications here
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {recent.length === 0
              ? "Notifications you send will appear here."
              : "No recent notifications match that search."}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedRecent.map((notification) => {
              const profile = profilesById.get(notification.user_id);
              return (
                <li key={notification.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {notification.title}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        {profile ? customerLabel(profile) : "Unknown customer"}
                      
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {formatTxDateTime(notification.created_at)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex min-h-7 shrink-0 items-center rounded-full px-3 py-1 text-xs font-bold ${
                        notification.is_read
                          ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          : "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"
                      }`}
                    >
                      {notification.is_read ? "Read" : "Unread"}
                    </span>
                  </div>
                  {notification.body && (
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700 dark:text-slate-200">
                      {notification.body}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Recent notifications"
          />
        </div>
      )}
    </div>
  );
}
