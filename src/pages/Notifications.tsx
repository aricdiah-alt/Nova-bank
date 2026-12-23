import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import { formatTxDateTime } from "../lib/banking";
import type { Notification } from "../lib/types";

const PAGE_SIZE = 10;

export default function Notifications() {
  const { user } = useAuth();
  const [items, setItems] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [page, setPage] = useState(1);
  const listRef = useRef<HTMLElement | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1000);
    if (err) {
      setError(err.message);
    } else {
      setItems((data as Notification[] | null) ?? []);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const unreadCount = items.filter((n) => !n.is_read).length;
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = items.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const goToPage = (next: number) => {
    const target = Math.min(Math.max(1, next), totalPages);
    if (target === currentPage) return;
    setPage(target);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const markRead = async (item: Notification) => {
    if (!supabase || item.is_read) return;
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n)),
    );
    const { error: err } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", item.id)
      .eq("user_id", user?.id ?? "");
    if (err) {
      setItems((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: false } : n)),
      );
      setError(err.message);
    }
  };

  const markAllRead = async () => {
    if (!supabase || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    const previous = items;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    const { error: err } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user?.id ?? "")
      .eq("is_read", false);
    if (err) {
      setItems(previous);
      setError(err.message);
    }
    setMarkingAll(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Notifications
          </h1>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            {unreadCount > 0
              ? `You have ${unreadCount} unread ${unreadCount === 1 ? "notification" : "notifications"}.`
              : "Updates about your accounts, transfers and loans."}
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            disabled={markingAll}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-violet-700 disabled:opacity-60"
          >
            {markingAll ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}
            Mark all as read
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300"
        >
          <span>Could not load notifications: {error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="min-h-11 rounded-full bg-white dark:bg-slate-900 px-4 py-2 font-bold text-rose-700 dark:text-rose-300 shadow-sm"
          >
            Retry
          </button>
        </div>
      )}

      <section
        ref={listRef}
        className="mt-7 scroll-mt-24 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-6"
      >
        {loading ? (
          <div className="flex items-center gap-3 px-2 py-6 text-slate-600 dark:text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-300" />
            Loading your notifications…
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-12 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-50 dark:bg-violet-950 text-violet-600 dark:text-violet-300">
              <Bell className="h-7 w-7" />
            </span>
            <h2 className="mt-4 font-bold text-slate-900 dark:text-slate-100">
              No notifications yet
            </h2>
            <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
              When money moves or your loan status changes, you will see the
              update here.
            </p>
          </div>
        ) : (
          <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {pageItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void markRead(item)}
                  aria-label={
                    item.is_read
                      ? item.title
                      : `${item.title}, unread. Activate to mark as read.`
                  }
                  className={`flex w-full items-start gap-3 rounded-2xl px-3 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                    item.is_read ? "" : "bg-violet-50/60 dark:bg-violet-950/40"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                      item.is_read
                        ? "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        : "bg-violet-600 text-white"
                    }`}
                  >
                    {item.is_read ? (
                      <Bell className="h-5 w-5" />
                    ) : (
                      <BellRing className="h-5 w-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span
                        className={`truncate text-sm ${
                          item.is_read
                            ? "font-semibold text-slate-700 dark:text-slate-300"
                            : "font-extrabold text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {item.title}
                      </span>
                      {!item.is_read && (
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500"
                        />
                      )}
                    </span>
                    {item.body && (
                      <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-300">
                        {item.body}
                      </span>
                    )}
                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                      {formatTxDateTime(item.created_at)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {totalPages > 1 && (
            <nav
              aria-label="Notifications pages"
              className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                aria-label="Previous notifications"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-slate-200 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-5 w-5" />
                <span className="hidden sm:inline">Previous</span>
              </button>
              <span
                aria-live="polite"
                className="text-sm font-semibold text-slate-600 dark:text-slate-300"
              >
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
                aria-label="Next notifications"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-slate-200 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="h-5 w-5" />
              </button>
            </nav>
          )}
          </>
        )}
      </section>
    </div>
  );
}
