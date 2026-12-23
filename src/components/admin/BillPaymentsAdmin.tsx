import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { ErrorBanner, SkeletonRows, SuccessBanner } from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { formatUsd } from "../../lib/format";
import { formatTxDateTime } from "../../lib/banking";
import type { Transaction } from "../../lib/types";
import {
  AdminSectionHeader,
  ConfirmInline,
  CountBadge,
  DetailField,
  EmptyState,
  SearchBox,
  StatusFilter,
  StatusPill,
  cardClass,
  customerLabel,
  customerName,
  setupErrorMessage,
  smallButtonClass,
  useProfiles,
} from "./shared";

/**
 * Admin view of customer bill payments, read from the transactions
 * table (descriptions starting with "Bill payment:"). Refunding
 * credits the same account back through the admin_adjust_balance RPC.
 * The refunded mark is kept on this screen only, so check the
 * customer's transactions before refunding the same payment twice.
 */
export default function BillPaymentsAdmin() {
  const { profileMap } = useProfiles();
  const [payments, setPayments] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [refundedIds, setRefundedIds] = useState<Set<string>>(new Set());
  const [confirmRefundId, setConfirmRefundId] = useState<string | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data, error: queryError } = await supabase
        .from("transactions")
        .select("*")
        .ilike("description", "Bill payment:%")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (queryError) throw queryError;
      setPayments((data as Transaction[] | null) ?? []);
    } catch (err) {
      setError(setupErrorMessage(err, "Could not load bill payments."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visiblePayments = useMemo(() => {
    const term = search.trim().toLowerCase();
    return payments.filter((tx) => {
      const refunded = refundedIds.has(tx.id);
      if (statusFilter === "refunded" && !refunded) return false;
      if (statusFilter === "not_refunded" && refunded) return false;
      if (!term) return true;
      const haystack = [
        customerLabel(profileMap.get(tx.user_id)),
        tx.description ?? "",
        tx.reference ?? "",
        tx.account_id,
        tx.counterparty_account_number ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [payments, profileMap, refundedIds, search, statusFilter]);

  const {
    pageItems: pagedPayments,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visiblePayments, 10, `${search}|${statusFilter}`);

  async function handleRefund(tx: Transaction) {
    const amount = Math.abs(Number(tx.amount));
    setRefundingId(tx.id);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: rpcError } = await supabase.rpc(
        "admin_adjust_balance",
        {
          p_account_id: tx.account_id,
          p_amount: amount,
          p_reason: `Bill payment refund: ${tx.description ?? "Bill payment"}`,
        },
      );
      if (rpcError) throw rpcError;
      setRefundedIds((current) => new Set(current).add(tx.id));
      setConfirmRefundId(null);
      setSuccess(
        `Refunded ${formatUsd(amount)} to ${customerLabel(profileMap.get(tx.user_id))} for "${tx.description ?? "Bill payment"}".`,
      );
    } catch (err) {
      setError(setupErrorMessage(err, "Could not refund this bill payment."));
    } finally {
      setRefundingId(null);
    }
  }

  return (
    <div>
      <AdminSectionHeader
        title="Bill payments"
        subtitle="The latest 1000 bill payments made by customers. Refunding credits the money back to the account it came from."
      >
        <CountBadge>
          {payments.length} {payments.length === 1 ? "payment" : "payments"}
        </CountBadge>
      </AdminSectionHeader>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search customer, bill, reference or account"
          label="Search bill payments"
        />
        <StatusFilter
          value={statusFilter}
          onChange={setStatusFilter}
          label="Filter bill payments by refund status"
          options={[
            { value: "all", label: "All payments" },
            { value: "not_refunded", label: "Not refunded" },
            { value: "refunded", label: "Refunded here" },
          ]}
        />
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : visiblePayments.length === 0 && !error ? (
        <EmptyState
          title={
            payments.length === 0 ? "No bill payments yet" : "No payments match"
          }
          body={
            payments.length === 0
              ? "When customers pay bills, the payments will appear here."
              : "Try a different search or refund filter."
          }
        />
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedPayments.map((tx) => {
              const customer = profileMap.get(tx.user_id);
              const amount = Math.abs(Number(tx.amount));
              const refunded = refundedIds.has(tx.id);
              return (
                <li key={tx.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 dark:text-white">
                        {tx.description ?? "Bill payment"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {customerName(customer)}
                        {customer && customer.full_name
                          ? ` (${customer.email})`
                          : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {refunded && <StatusPill status="refunded" />}
                      <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {formatUsd(amount)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
                    <DetailField label="Date">
                      {formatTxDateTime(tx.created_at)}
                    </DetailField>
                    <DetailField label="Reference">
                      {tx.reference?.trim() || "No reference"}
                    </DetailField>
                    <DetailField label="Account">
                      <span className="break-all font-mono text-xs">
                        {tx.account_id}
                      </span>
                    </DetailField>
                  </div>

                  <div className="mt-4">
                    {confirmRefundId === tx.id ? (
                      <ConfirmInline
                        busy={refundingId === tx.id}
                        confirmLabel={`Refund ${formatUsd(amount)}`}
                        message={`Credit ${formatUsd(amount)} back to the account this bill payment came from, for ${customerLabel(customer)}? The original bill payment stays on their history and a refund credit is added.`}
                        onConfirm={() => void handleRefund(tx)}
                        onCancel={() => setConfirmRefundId(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        disabled={refunded}
                        onClick={() => setConfirmRefundId(tx.id)}
                        className={smallButtonClass}
                      >
                        {refunded ? "Refunded" : "Refund"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Bill payments"
          />
        </div>
      )}

      <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
        Refunded marks on this screen reset when you leave the page. Before
        refunding, check the customer has not already been refunded for the
        same payment.
      </p>
    </div>
  );
}
