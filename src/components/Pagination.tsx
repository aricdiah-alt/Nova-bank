import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export const PAGE_SIZE = 10;

export interface PaginationState<T> {
  pageItems: T[];
  page: number;
  totalPages: number;
  totalItems: number;
  setPage: (page: number) => void;
  /** Ref to attach to the list container so page changes scroll to its top. */
  listRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Paginate a (already filtered/sorted) list at 10 items per page.
 * Pass a resetKey that changes when search/filter changes so the page
 * returns to 1; the page is also clamped when the list shrinks.
 */
export function usePagination<T>(
  items: T[],
  pageSize: number = PAGE_SIZE,
  resetKey?: string | number,
): PaginationState<T> {
  const [page, setPageState] = useState(1);
  const listRef = useRef<HTMLDivElement | null>(null);

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  useEffect(() => {
    setPageState(1);
  }, [resetKey]);

  useEffect(() => {
    if (page > totalPages) setPageState(totalPages);
  }, [page, totalPages]);

  const pageItems = useMemo(
    () => items.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [items, currentPage, pageSize],
  );

  const setPage = (next: number) => {
    const target = Math.min(Math.max(1, next), totalPages);
    if (target === currentPage) return;
    setPageState(target);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return {
    pageItems,
    page: currentPage,
    totalPages,
    totalItems: items.length,
    setPage,
    listRef,
  };
}

interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** e.g. "Transactions" used in aria labels. */
  label?: string;
  className?: string;
}

/** Left/right arrow pagination bar. Hidden when there is only one page. */
export function Pagination({
  page,
  totalPages,
  onPageChange,
  label = "List",
  className = "",
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const buttonClass =
    "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border border-slate-200 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <nav
      aria-label={`${label} pages`}
      className={`mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 ${className}`}
    >
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label={`Previous ${label.toLowerCase()}`}
        className={buttonClass}
      >
        <ChevronLeft className="h-5 w-5" />
        <span className="hidden sm:inline">Previous</span>
      </button>
      <span
        aria-live="polite"
        className="text-sm font-semibold text-slate-600 dark:text-slate-300"
      >
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label={`Next ${label.toLowerCase()}`}
        className={buttonClass}
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronRight className="h-5 w-5" />
      </button>
    </nav>
  );
}
