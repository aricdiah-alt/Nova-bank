import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { BriefcaseBusiness, Loader2 } from "lucide-react";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
} from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatTxDateTime } from "../../lib/banking";
import type { BusinessAccount } from "../../lib/types";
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

type BusinessStatus = "active" | "pending" | "suspended";

type AdminBusinessAccount = Omit<BusinessAccount, "status"> & {
  status: BusinessStatus | (string & {});
};

const STATUS_FILTERS: Array<{ value: BusinessStatus | "all"; label: string }> =
  [
    { value: "all", label: "All" },
    { value: "pending", label: "Pending" },
    { value: "active", label: "Active" },
    { value: "suspended", label: "Suspended" },
  ];

const STATUS_LABELS: Record<BusinessStatus, string> = {
  active: "active",
  pending: "pending",
  suspended: "suspended",
};

const NOTIFICATION_COPY: Record<
  BusinessStatus,
  { title: string; body: (businessName: string) => string }
> = {
  active: {
    title: "Business account activated",
    body: (name) =>
      `Your business account for ${name} is now active. You can use it from your Nova Bank dashboard.`,
  },
  pending: {
    title: "Business account under review",
    body: (name) =>
      `Your business account for ${name} is pending review. We will notify you when its status changes.`,
  },
  suspended: {
    title: "Business account suspended",
    body: (name) =>
      `Your business account for ${name} has been suspended. Please contact support if you need help.`,
  },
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
    lower.includes("column") ||
    lower.includes("check constraint")
  ) {
    return `${fallback} If db/phase15-admin-controls.sql has not been run in Supabase yet, run it, then refresh this panel. (${message})`;
  }
  return message;
}

/**
 * Admin control for customer business accounts. Status changes are
 * written directly to business_accounts, then the owner is notified
 * on a best effort basis through admin_send_notification.
 */
export default function BusinessAccountsAdmin() {
  const { profileMap: profilesById } = useProfiles();

  const [accounts, setAccounts] = useState<AdminBusinessAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<BusinessStatus | "all">(
    "all",
  );
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmSuspendId, setConfirmSuspendId] = useState<string | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await requireSupabase()
        .from("business_accounts")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      setAccounts((data as AdminBusinessAccount[] | null) ?? []);
    } catch (err) {
      setLoadError(adminError(err, "Could not load business accounts."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);


  const counts = useMemo(() => {
    const result: Record<string, number> = { all: accounts.length };
    for (const account of accounts) {
      result[account.status] = (result[account.status] ?? 0) + 1;
    }
    return result;
  }, [accounts]);

  const visibleAccounts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts.filter((account) => {
      if (statusFilter !== "all" && account.status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const owner = profilesById.get(account.user_id);
      return [
        owner?.full_name,
        owner?.email,
        account.business_name,
        account.business_type,
        account.registration_number,
        account.monthly_volume,
        account.status,
        account.account_id,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query));
    });
  }, [accounts, statusFilter, search, profilesById]);

  const {
    pageItems: pagedAccounts,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleAccounts, 10, `${search}|${statusFilter}`);

  async function handleStatusChange(
    account: AdminBusinessAccount,
    status: BusinessStatus,
  ) {
    setBusyId(account.id);
    setActionError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error } = await supabase
        .from("business_accounts")
        .update({ status })
        .eq("id", account.id);
      if (error) throw error;

      let notificationNote = " The owner has been notified.";
      try {
        const copy = NOTIFICATION_COPY[status];
        const { error: notifyError } = await supabase.rpc(
          "admin_send_notification",
          {
            p_user_id: account.user_id,
            p_title: copy.title,
            p_body: copy.body(account.business_name),
          },
        );
        if (notifyError) throw notifyError;
      } catch {
        notificationNote =
          " The status was saved, but the owner notification could not be sent. You can message them from the Notifications panel.";
      }

      setConfirmSuspendId(null);
      setSuccess(
        `${account.business_name} is now ${STATUS_LABELS[status]}.${notificationNote}`,
      );
      await load();
    } catch (err) {
      setActionError(
        adminError(err, "Could not update this business account."),
      );
    } finally {
      setBusyId(null);
    }
  }

  const isLoading = loading;

  return (
    <div>
      <AdminSectionHeader
        title="Business accounts"
        subtitle="Activate, suspend or return customer business accounts to pending review. Owners are notified after each status change."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {actionError && <ErrorBanner message={actionError} />}
        {loadError && (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        )}
      </div>

      <div className="mt-4 grid gap-3 grid-cols-2 lg:grid-cols-4">
        {STATUS_FILTERS.map((filter) => (
          <div key={filter.value} className={cardClass}>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {filter.label}
            </p>
            <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">
              {counts[filter.value] ?? 0}
            </p>
          </div>
        ))}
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
          placeholder="Search by business, owner, type or registration number"
          label="business-account-search"
        />
      </div>

      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : visibleAccounts.length === 0 ? (
        <div className={`${cardClass} mt-4 text-center`}>
          <BriefcaseBusiness
            className="mx-auto h-8 w-8 text-slate-400 dark:text-slate-500"
            aria-hidden
          />
          <p className="mt-2 font-bold text-slate-900 dark:text-white">
            No business accounts here
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {accounts.length === 0
              ? "When customers open a business account, it will appear here."
              : "No accounts match this filter and search. Try another status."}
          </p>
        </div>
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedAccounts.map((account) => {
              const owner = profilesById.get(account.user_id);
              const busy = busyId === account.id;
              return (
                <li key={account.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {account.business_name}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                        Owner:{" "}
                        {owner ? customerLabel(owner) : "Unknown customer"}
                      
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Opened {formatTxDateTime(account.created_at)}
                        {account.updated_at !== account.created_at
                          ? ` · Updated ${formatTxDateTime(account.updated_at)}`
                          : ""}
                      </p>
                    </div>
                    <StatusPill status={account.status} />
                  </div>

                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Business type
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {account.business_type || "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Registration number
                      </dt>
                      <dd className="mt-1 break-all font-semibold text-slate-900 dark:text-white">
                        {account.registration_number || "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Monthly volume
                      </dt>
                      <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                        {account.monthly_volume || "Not provided"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Linked account ID
                      </dt>
                      <dd className="mt-1 break-all font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {account.account_id || "Not linked yet"}
                      </dd>
                    </div>
                  </dl>

                  {confirmSuspendId === account.id ? (
                    <div className="mt-4">
                      <ConfirmInline
                        message={`Suspend ${account.business_name}? The owner will be notified and the account will stay suspended until you activate it again.`}
                        confirmLabel="Suspend account"
                        danger
                        busy={busy}
                        onConfirm={() =>
                          void handleStatusChange(account, "suspended")
                        }
                        onCancel={() => setConfirmSuspendId(null)}
                      />
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      {account.status !== "active" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleStatusChange(account, "active")
                          }
                          className={`${chipClass} bg-teal-600 text-white shadow-sm hover:bg-teal-700`}
                        >
                          {busy && (
                            <Loader2
                              className="mr-2 h-4 w-4 animate-spin"
                              aria-hidden
                            />
                          )}
                          Activate
                        </button>
                      )}
                      {account.status !== "pending" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleStatusChange(account, "pending")
                          }
                          className={`${chipClass} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
                        >
                          Set pending
                        </button>
                      )}
                      {account.status !== "suspended" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmSuspendId(account.id)}
                          className={`${chipClass} bg-rose-600 text-white shadow-sm hover:bg-rose-700`}
                        >
                          Suspend
                        </button>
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
            label="Business accounts"
          />
        </div>
      )}
    </div>
  );
}
