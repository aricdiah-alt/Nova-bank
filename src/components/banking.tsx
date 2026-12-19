import type { ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  Loader2,
  Percent,
  Receipt,
} from "lucide-react";
import { formatUsd } from "../lib/format";
import { TRANSACTION_LABELS, formatTxDateTime } from "../lib/banking";
import type { Transaction } from "../lib/types";

export function PageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div>
      <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
        {title}
      </h1>
      <p className="mt-1 text-slate-600 dark:text-slate-300">{subtitle}</p>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300"
    >
      <span className="min-w-0">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-11 shrink-0 rounded-full bg-white dark:bg-slate-900 px-4 py-2 font-bold text-rose-700 dark:text-rose-300 shadow-sm hover:bg-rose-100 dark:hover:bg-rose-900"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="mt-5 rounded-2xl bg-teal-50 dark:bg-teal-950 px-4 py-3 text-sm font-semibold text-teal-800 dark:text-teal-300"
    >
      {children}
    </p>
  );
}

export function LoadingCard({ label }: { label: string }) {
  return (
    <div className="mt-7 flex items-center gap-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
      <Loader2 className="h-5 w-5 shrink-0 animate-spin text-violet-600 dark:text-violet-300" />
      {label}
    </div>
  );
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="mt-7 space-y-4" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="animate-pulse rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm"
        >
          <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="mt-3 h-8 w-44 rounded bg-slate-200 dark:bg-slate-700" />
          <div className="mt-3 h-4 w-56 max-w-full rounded bg-slate-100 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

function txIcon(tx: Transaction) {
  if (tx.type === "interest") return Percent;
  if (tx.type === "fee") return Receipt;
  if (tx.type === "loan_disbursement" || tx.type === "loan_repayment") {
    return Landmark;
  }
  return Number(tx.amount) >= 0 ? ArrowDownLeft : ArrowUpRight;
}

export function TransactionRow({
  tx,
  accountName,
}: {
  tx: Transaction;
  accountName?: string;
}) {
  const incoming = Number(tx.amount) >= 0;
  const Icon = txIcon(tx);
  const title = tx.description ?? TRANSACTION_LABELS[tx.type];
  return (
    <li className="flex items-center justify-between gap-3 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
            incoming
              ? "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300"
              : "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300"
          }`}
        >
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {TRANSACTION_LABELS[tx.type]}
            {accountName ? ` · ${accountName}` : ""} ·{" "}
            {formatTxDateTime(tx.created_at)}
          </p>
          {tx.counterparty_account_number && (
            <p className="truncate text-xs text-slate-400 dark:text-slate-500">
              Account {tx.counterparty_account_number}
            </p>
          )}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p
          className={`font-extrabold ${
            incoming ? "text-teal-700 dark:text-teal-300" : "text-slate-900 dark:text-slate-100"
          }`}
        >
          {incoming ? "+" : "−"}
          {formatUsd(Math.abs(Number(tx.amount)))}
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          Balance {formatUsd(Number(tx.balance_after))}
        </p>
      </div>
    </li>
  );
}

export const inputClass =
  "min-h-12 w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-base text-slate-900 dark:text-slate-100 shadow-sm outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-violet-500 focus:ring-2 focus:ring-violet-200";

export const labelClass =
  "mb-1.5 block text-sm font-bold text-slate-700 dark:text-slate-300";

export const primaryButtonClass =
  "nova-gradient inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-6 py-3 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50";
