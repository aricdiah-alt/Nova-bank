import { useCallback, useEffect, useState } from "react";
import { Pagination, usePagination } from "./Pagination";
import { Loader2, Trash2 } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
} from "./banking";
import { requireSupabase } from "../lib/supabase";
import { formatTxDateTime } from "../lib/banking";
import type { NewsletterSubscriber } from "../lib/types";

/**
 * Admin view of footer newsletter subscribers. The public can only
 * insert an email; listing and removing subscribers is admin-only,
 * enforced by row-level security.
 */
export default function NewsletterAdmin() {
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const {
    pageItems: pagedSubscribers,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(subscribers, 10);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data, error: queryError } = await supabase
        .from("newsletter_subscribers")
        .select("*")
        .order("created_at", { ascending: false });
      if (queryError) throw queryError;
      setSubscribers((data as NewsletterSubscriber[] | null) ?? []);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not load subscribers.";
      setError(
        message.toLowerCase().includes("newsletter_subscribers")
          ? "Newsletter table not found. Run db/phase10-newsletter.sql in Supabase, then refresh."
          : message,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleDelete(subscriber: NewsletterSubscriber) {
    setDeletingId(subscriber.id);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: deleteError } = await supabase
        .from("newsletter_subscribers")
        .delete()
        .eq("id", subscriber.id);
      if (deleteError) throw deleteError;
      setSubscribers((current) =>
        current.filter((item) => item.id !== subscriber.id),
      );
      setConfirmDeleteId(null);
      setSuccess(`Removed ${subscriber.email} from the newsletter list.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not remove subscriber.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Newsletter subscribers
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Email addresses collected from the website footer. Only admins
            can see this list.
          </p>
        </div>
        <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-bold text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">
          {subscribers.length}{" "}
          {subscribers.length === 1 ? "subscriber" : "subscribers"}
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      </div>

      {loading ? (
        <div className="mt-4">
          <SkeletonRows rows={4} />
        </div>
      ) : subscribers.length === 0 && !error ? (
        <div className="mt-4 rounded-3xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="font-bold text-slate-900 dark:text-white">
            No subscribers yet
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            When visitors subscribe in the website footer, their email
            addresses will appear here.
          </p>
        </div>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedSubscribers.map((subscriber) => (
              <li
                key={subscriber.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-slate-900 dark:text-white">
                    {subscriber.email}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Subscribed {formatTxDateTime(subscriber.created_at)}
                    {subscriber.is_active ? "" : " · Inactive"}
                  </p>
                </div>
                {confirmDeleteId === subscriber.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingId === subscriber.id}
                      onClick={() => void handleDelete(subscriber)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full bg-red-600 px-4 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
                    >
                      {deletingId === subscriber.id && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      )}
                      Confirm remove
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="inline-flex min-h-11 items-center rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(subscriber.id)}
                    aria-label={`Remove ${subscriber.email}`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:border-red-200 hover:text-red-600 dark:border-slate-700 dark:text-slate-300 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Newsletter subscribers"
          />
        </div>
      )}
    </div>
  );
}
