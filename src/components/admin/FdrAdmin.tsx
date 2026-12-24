import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { ErrorBanner, SkeletonRows, SuccessBanner } from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { sendTransactionalEmail } from "../../lib/email";
import { formatUsd } from "../../lib/format";
import { formatTxDate, formatTxDateTime } from "../../lib/banking";
import type { FdrDeposit, PaymentRequest } from "../../lib/types";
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
  smallDangerButtonClass,
  smallPrimaryButtonClass,
  useProfiles,
} from "./shared";

type FdrAction = "mature" | "break" | "cancel";

interface PendingAction {
  fdrId: string;
  action: FdrAction;
}

/**
 * Admin view of every customer's FDR (fixed deposit). Payouts go
 * through the admin_fdr_action RPC, which credits the customer's
 * account and closes the deposit together. Every action asks for
 * confirmation first and explains the money movement.
 */
export default function FdrAdmin() {
  const { profileMap } = useProfiles();
  const [deposits, setDeposits] = useState<FdrDeposit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [reviewPending, setReviewPending] = useState<{
    requestId: string;
    approve: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data, error: queryError } = await supabase
        .from("fdr_deposits")
        .select("*")
        .order("created_at", { ascending: false });
      if (queryError) throw queryError;
      setDeposits((data as FdrDeposit[] | null) ?? []);
      const { data: requestData } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("kind", "fdr")
        .order("created_at", { ascending: false });
      setPaymentRequests((requestData as PaymentRequest[] | null) ?? []);
    } catch (err) {
      setError(setupErrorMessage(err, "Could not load FDR deposits."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleDeposits = useMemo(() => {
    const term = search.trim().toLowerCase();
    return deposits.filter((deposit) => {
      if (statusFilter !== "all" && deposit.status !== statusFilter) {
        return false;
      }
      if (!term) return true;
      return customerLabel(profileMap.get(deposit.user_id))
        .toLowerCase()
        .includes(term);
    });
  }, [deposits, profileMap, search, statusFilter]);

  const {
    pageItems: pagedDeposits,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visibleDeposits, 10, `${search}|${statusFilter}`);

  async function runAction(deposit: FdrDeposit, action: FdrAction) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: rpcError } = await supabase.rpc("admin_fdr_action", {
        p_fdr_id: deposit.id,
        p_action: action,
      });
      if (rpcError) throw rpcError;
      const customer = customerLabel(profileMap.get(deposit.user_id));
      const messages: Record<FdrAction, string> = {
        mature: `Matured the FDR for ${customer} and paid out ${formatUsd(Number(deposit.maturity_value))} to their account.`,
        break: `Broke the FDR early for ${customer} and refunded the ${formatUsd(Number(deposit.principal))} principal to their account.`,
        cancel: `Cancelled the FDR for ${customer} and refunded the ${formatUsd(Number(deposit.principal))} principal to their account.`,
      };
      setPending(null);
      setSuccess(messages[action]);
      await load();
    } catch (err) {
      setError(setupErrorMessage(err, "Could not update this FDR deposit."));
    } finally {
      setBusy(false);
    }
  }

  async function reviewPayment(deposit: FdrDeposit, approve: boolean) {
    const request = paymentRequests.find(
      (row) => row.plan_id === deposit.id && row.status === "pending",
    );
    if (!request) {
      setError("No pending payment request was found for this deposit.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const { error: rpcError } = await requireSupabase().rpc(
        "admin_review_plan_payment",
        { p_request_id: request.id, p_approve: approve },
      );
      if (rpcError) throw rpcError;
      void sendTransactionalEmail(
        approve ? "plan_payment_approved" : "plan_payment_rejected",
        { amount: formatUsd(Number(deposit.principal)), reference: request.reference ?? undefined },
        { recipientUserId: deposit.user_id },
      );
      setReviewPending(null);
      setSuccess(
        approve
          ? `Payment approved. The fixed deposit for ${customerLabel(profileMap.get(deposit.user_id))} is now active and its term starts today.`
          : `Payment rejected. The fixed deposit for ${customerLabel(profileMap.get(deposit.user_id))} was closed and not activated.`,
      );
      await load();
    } catch (err) {
      setError(setupErrorMessage(err, "Could not review this payment."));
    } finally {
      setBusy(false);
    }
  }

  function confirmMessage(deposit: FdrDeposit, action: FdrAction): string {
    const customer = customerLabel(profileMap.get(deposit.user_id));
    switch (action) {
      case "mature":
        return `Mature this FDR now and pay the full maturity value of ${formatUsd(Number(deposit.maturity_value))} into ${customer}'s account? That is the ${formatUsd(Number(deposit.principal))} principal plus interest. The deposit then closes.`;
      case "break":
        return `Break this FDR early and refund only the ${formatUsd(Number(deposit.principal))} principal to ${customer}'s account? No interest is paid, and the deposit closes.`;
      case "cancel":
        return `Cancel this FDR and refund the ${formatUsd(Number(deposit.principal))} principal to ${customer}'s account? No interest is paid, and the deposit closes.`;
    }
  }

  const confirmLabels: Record<FdrAction, string> = {
    mature: "Mature and pay out",
    break: "Break early and refund",
    cancel: "Cancel and refund",
  };

  return (
    <div>
      <AdminSectionHeader
        title="FDR deposits"
        subtitle="Fixed deposits customers have opened. Mature one to pay principal plus interest, or break or cancel it to refund the principal only."
      >
        <CountBadge>
          {deposits.length} {deposits.length === 1 ? "deposit" : "deposits"}
        </CountBadge>
      </AdminSectionHeader>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search customer name or email"
          label="Search FDR deposits"
        />
        <StatusFilter
          value={statusFilter}
          onChange={setStatusFilter}
          label="Filter FDR deposits by status"
          options={[
            { value: "all", label: "All deposits" },
            { value: "pending_payment", label: "Pending payment" },
            { value: "active", label: "Active" },
            { value: "closed", label: "Closed" },
          ]}
        />
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : visibleDeposits.length === 0 && !error ? (
        <EmptyState
          title={
            deposits.length === 0 ? "No FDR deposits yet" : "No deposits match"
          }
          body={
            deposits.length === 0
              ? "When customers open fixed deposits, they will appear here."
              : "Try a different search or status filter."
          }
        />
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedDeposits.map((deposit) => {
              const customer = profileMap.get(deposit.user_id);
              const isPending = pending?.fdrId === deposit.id;
              return (
                <li key={deposit.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 dark:text-white">
                        {customerName(customer)}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {customer && customer.full_name
                          ? customer.email
                          : "Fixed deposit"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusPill status={deposit.status} />
                      <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {formatUsd(Number(deposit.principal))}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <DetailField label="Principal">
                      {formatUsd(Number(deposit.principal))}
                    </DetailField>
                    <DetailField label="Interest rate">
                      {Number(deposit.interest_rate)}% per year
                    </DetailField>
                    <DetailField label="Term">
                      {deposit.term_months} months
                    </DetailField>
                    <DetailField label="Maturity value">
                      {formatUsd(Number(deposit.maturity_value))}
                    </DetailField>
                    <DetailField label="Maturity date">
                      {formatTxDate(deposit.maturity_date)}
                    </DetailField>
                    <DetailField label="Opened">
                      {formatTxDateTime(deposit.created_at)}
                    </DetailField>
                    {deposit.closed_at && (
                      <DetailField label="Closed">
                        {formatTxDateTime(deposit.closed_at)}
                      </DetailField>
                    )}
                    {(() => {
                      const request = paymentRequests.find(
                        (row) => row.plan_id === deposit.id,
                      );
                      return request ? (
                        <>
                          <DetailField label="Payment method">
                            {request.method === "bank"
                              ? "Bank transfer"
                              : `Crypto${request.crypto_code ? ` (${request.crypto_code})` : ""}`}
                          </DetailField>
                          <DetailField label="Payment reference">
                            {request.reference}
                          </DetailField>
                          <DetailField label="Payment amount">
                            {formatUsd(Number(request.amount))}
                          </DetailField>
                          <DetailField label="Payment status">
                            {request.status}
                          </DetailField>
                        </>
                      ) : null;
                    })()}
                  </div>

                  {deposit.status === "pending_payment" && (
                    <div className="mt-4">
                      {reviewPending &&
                      paymentRequests.some(
                        (row) =>
                          row.id === reviewPending.requestId &&
                          row.plan_id === deposit.id,
                      ) ? (
                        <ConfirmInline
                          danger={!reviewPending.approve}
                          busy={busy}
                          confirmLabel={
                            reviewPending.approve
                              ? "Approve payment"
                              : "Reject payment"
                          }
                          message={
                            reviewPending.approve
                              ? `Approve this payment and activate the fixed deposit for ${customerLabel(profileMap.get(deposit.user_id))}? Its term and maturity date start today.`
                              : `Reject this payment? The fixed deposit for ${customerLabel(profileMap.get(deposit.user_id))} will be closed and not activated.`
                          }
                          onConfirm={() =>
                            void reviewPayment(deposit, reviewPending.approve)
                          }
                          onCancel={() => setReviewPending(null)}
                        />
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const request = paymentRequests.find(
                                (row) =>
                                  row.plan_id === deposit.id &&
                                  row.status === "pending",
                              );
                              if (request)
                                setReviewPending({
                                  requestId: request.id,
                                  approve: true,
                                });
                            }}
                            className={smallPrimaryButtonClass}
                          >
                            Approve payment
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const request = paymentRequests.find(
                                (row) =>
                                  row.plan_id === deposit.id &&
                                  row.status === "pending",
                              );
                              if (request)
                                setReviewPending({
                                  requestId: request.id,
                                  approve: false,
                                });
                            }}
                            className={smallDangerButtonClass}
                          >
                            Reject payment
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {deposit.status === "active" && (
                    <div className="mt-4">
                      {isPending && pending ? (
                        <ConfirmInline
                          danger={pending.action !== "mature"}
                          busy={busy}
                          confirmLabel={confirmLabels[pending.action]}
                          message={confirmMessage(deposit, pending.action)}
                          onConfirm={() =>
                            void runAction(deposit, pending.action)
                          }
                          onCancel={() => setPending(null)}
                        />
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPending({ fdrId: deposit.id, action: "mature" })
                            }
                            className={smallButtonClass}
                          >
                            Mature and pay out
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPending({ fdrId: deposit.id, action: "break" })
                            }
                            className={smallButtonClass}
                          >
                            Break early, refund principal
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPending({ fdrId: deposit.id, action: "cancel" })
                            }
                            className={smallDangerButtonClass}
                          >
                            Cancel, refund principal
                          </button>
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
            label="FDR deposits"
          />
        </div>
      )}
    </div>
  );
}
