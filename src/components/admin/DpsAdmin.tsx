import { useCallback, useEffect, useMemo, useState } from "react";
import { Pagination, usePagination } from "../Pagination";
import { ErrorBanner, SkeletonRows, SuccessBanner } from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { sendTransactionalEmail } from "../../lib/email";
import { formatUsd } from "../../lib/format";
import { formatTxDate, formatTxDateTime } from "../../lib/banking";
import type { DpsPlan, PaymentRequest } from "../../lib/types";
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
  inputClass,
  labelClass,
  setupErrorMessage,
  smallButtonClass,
  smallDangerButtonClass,
  smallPrimaryButtonClass,
  useProfiles,
} from "./shared";

type DpsAction = "installment" | "complete" | "cancel" | "adjust";

interface PendingAction {
  dpsId: string;
  action: DpsAction;
  amount: number | null;
}

/**
 * Admin view of every customer's DPS (monthly savings) plan. Money
 * movements go through the admin_dps_action RPC, which debits or
 * credits the customer's account and updates the plan together.
 * Every action asks for confirmation first and explains the movement.
 */
export default function DpsAdmin() {
  const { profileMap } = useProfiles();
  const [plans, setPlans] = useState<DpsPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [adjustForId, setAdjustForId] = useState<string | null>(null);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [reviewPending, setReviewPending] = useState<{
    requestId: string;
    approve: boolean;
  } | null>(null);
  const [adjustAmount, setAdjustAmount] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = requireSupabase();
      const { data, error: queryError } = await supabase
        .from("dps_plans")
        .select("*")
        .order("created_at", { ascending: false });
      if (queryError) throw queryError;
      setPlans((data as DpsPlan[] | null) ?? []);
      const { data: requestData } = await supabase
        .from("payment_requests")
        .select("*")
        .eq("kind", "dps")
        .order("created_at", { ascending: false });
      setPaymentRequests((requestData as PaymentRequest[] | null) ?? []);
    } catch (err) {
      setError(setupErrorMessage(err, "Could not load DPS plans."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visiblePlans = useMemo(() => {
    const term = search.trim().toLowerCase();
    return plans.filter((plan) => {
      if (statusFilter !== "all" && plan.status !== statusFilter) {
        return false;
      }
      if (!term) return true;
      return customerLabel(profileMap.get(plan.user_id))
        .toLowerCase()
        .includes(term);
    });
  }, [plans, profileMap, search, statusFilter]);

  const {
    pageItems: pagedPlans,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(visiblePlans, 10, `${search}|${statusFilter}`);

  function startAdjust(plan: DpsPlan) {
    setPending(null);
    setAdjustForId(plan.id);
    setAdjustAmount("");
    setError(null);
  }

  function reviewAdjust(plan: DpsPlan) {
    const cleaned = adjustAmount.replace(/[$,\s]/g, "");
    if (!/^[+-]?\d+(\.\d{1,2})?$/.test(cleaned) || Number(cleaned) === 0) {
      setError(
        "Enter an adjustment amount, for example 50 to add or -20 to take away. It cannot be zero.",
      );
      return;
    }
    setError(null);
    setAdjustForId(null);
    setPending({
      dpsId: plan.id,
      action: "adjust",
      amount: Math.round(Number(cleaned) * 100) / 100,
    });
  }

  async function runAction(plan: DpsPlan, action: PendingAction) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      const { error: rpcError } = await supabase.rpc("admin_dps_action", {
        p_dps_id: plan.id,
        p_action: action.action,
        p_amount: action.amount,
      });
      if (rpcError) throw rpcError;
      const customer = customerLabel(profileMap.get(plan.user_id));
      const messages: Record<DpsAction, string> = {
        installment: `Marked one installment paid for ${customer}. ${formatUsd(Number(plan.monthly_amount))} was taken from their account into the DPS plan.`,
        complete: `Completed the DPS plan for ${customer} and paid out ${formatUsd(Number(plan.accumulated))} to their account.`,
        cancel: `Cancelled the DPS plan for ${customer} and refunded ${formatUsd(Number(plan.accumulated))} to their account.`,
        adjust: `Adjusted the DPS accumulated amount for ${customer} by ${formatUsd(action.amount ?? 0)}.`,
      };
      setPending(null);
      setSuccess(messages[action.action]);
      await load();
    } catch (err) {
      setError(setupErrorMessage(err, "Could not update this DPS plan."));
    } finally {
      setBusy(false);
    }
  }

  async function reviewPayment(plan: DpsPlan, approve: boolean) {
    const request = paymentRequests.find(
      (row) => row.plan_id === plan.id && row.status === "pending",
    );
    if (!request) {
      setError("No pending payment request was found for this plan.");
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
        { amount: formatUsd(Number(plan.monthly_amount)), reference: request.reference ?? undefined },
        { recipientUserId: plan.user_id },
      );
      setReviewPending(null);
      setSuccess(
        approve
          ? `Payment approved. The DPS plan for ${customerLabel(profileMap.get(plan.user_id))} is now active with the first installment paid.`
          : `Payment rejected. The DPS plan for ${customerLabel(profileMap.get(plan.user_id))} was cancelled and not activated.`,
      );
      await load();
    } catch (err) {
      setError(setupErrorMessage(err, "Could not review this payment."));
    } finally {
      setBusy(false);
    }
  }

  function confirmMessage(plan: DpsPlan, action: PendingAction): string {
    const customer = customerLabel(profileMap.get(plan.user_id));
    switch (action.action) {
      case "installment":
        return `Take one installment of ${formatUsd(Number(plan.monthly_amount))} from ${customer}'s account and add it to this DPS plan? Their paid count goes from ${plan.installments_paid} to ${plan.installments_paid + 1} of ${plan.tenure_months}.`;
      case "complete":
        return `Complete this DPS plan and pay the accumulated ${formatUsd(Number(plan.accumulated))} into ${customer}'s account? The plan closes and no more installments are taken.`;
      case "cancel":
        return `Cancel this DPS plan and refund the accumulated ${formatUsd(Number(plan.accumulated))} to ${customer}'s account? The plan closes straight away.`;
      case "adjust": {
        const amount = action.amount ?? 0;
        const next = Number(plan.accumulated) + amount;
        return amount >= 0
          ? `Add ${formatUsd(amount)} to the accumulated amount for ${customer}, taking it from ${formatUsd(Number(plan.accumulated))} to ${formatUsd(next)}? No money moves from their account for this correction.`
          : `Take ${formatUsd(Math.abs(amount))} off the accumulated amount for ${customer}, taking it from ${formatUsd(Number(plan.accumulated))} to ${formatUsd(next)}? No money moves into their account for this correction.`;
      }
    }
  }

  const confirmLabels: Record<DpsAction, string> = {
    installment: "Mark installment paid",
    complete: "Complete and pay out",
    cancel: "Cancel and refund",
    adjust: "Apply adjustment",
  };

  return (
    <div>
      <AdminSectionHeader
        title="DPS plans"
        subtitle="Monthly savings plans customers have opened. Mark installments paid, complete or cancel a plan with its payout, or correct the accumulated amount."
      >
        <CountBadge>
          {plans.length} {plans.length === 1 ? "plan" : "plans"}
        </CountBadge>
      </AdminSectionHeader>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search customer name or email"
          label="Search DPS plans"
        />
        <StatusFilter
          value={statusFilter}
          onChange={setStatusFilter}
          label="Filter DPS plans by status"
          options={[
            { value: "all", label: "All plans" },
            { value: "pending_payment", label: "Pending payment" },
            { value: "active", label: "Active" },
            { value: "completed", label: "Completed" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
      </div>

      {success && <SuccessBanner>{success}</SuccessBanner>}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : visiblePlans.length === 0 && !error ? (
        <EmptyState
          title={plans.length === 0 ? "No DPS plans yet" : "No plans match"}
          body={
            plans.length === 0
              ? "When customers open DPS plans, they will appear here."
              : "Try a different search or status filter."
          }
        />
      ) : (
        <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 space-y-3">
            {pagedPlans.map((plan) => {
              const customer = profileMap.get(plan.user_id);
              const progress =
                plan.tenure_months > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (plan.installments_paid / plan.tenure_months) * 100,
                      ),
                    )
                  : 0;
              const isPending = pending?.dpsId === plan.id;
              return (
                <li key={plan.id} className={cardClass}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900 dark:text-white">
                        {customerName(customer)}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {customer && customer.full_name
                          ? customer.email
                          : "DPS monthly savings plan"}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <StatusPill status={plan.status} />
                      <span className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {formatUsd(Number(plan.accumulated))}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400">
                      <span>
                        {plan.installments_paid} of {plan.tenure_months}{" "}
                        installments paid
                      </span>
                      <span>{progress}%</span>
                    </div>
                    <div
                      className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                      role="progressbar"
                      aria-valuenow={progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Installments paid"
                    >
                      <div
                        className="nova-gradient h-full rounded-full"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <DetailField label="Monthly amount">
                      {formatUsd(Number(plan.monthly_amount))}
                    </DetailField>
                    <DetailField label="Tenure">
                      {plan.tenure_months} months
                    </DetailField>
                    <DetailField label="Interest rate">
                      {Number(plan.interest_rate)}% per year
                    </DetailField>
                    <DetailField label="Next due">
                      {plan.next_due_date
                        ? formatTxDate(plan.next_due_date)
                        : "Not set"}
                    </DetailField>
                    <DetailField label="Accumulated">
                      {formatUsd(Number(plan.accumulated))}
                    </DetailField>
                    <DetailField label="Opened">
                      {formatTxDateTime(plan.created_at)}
                    </DetailField>
                    {(() => {
                      const request = paymentRequests.find(
                        (row) => row.plan_id === plan.id,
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

                  {plan.status === "pending_payment" && (
                    <div className="mt-4">
                      {reviewPending &&
                      paymentRequests.some(
                        (row) =>
                          row.id === reviewPending.requestId &&
                          row.plan_id === plan.id,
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
                              ? `Approve this payment and activate the DPS plan for ${customerLabel(profileMap.get(plan.user_id))}? The first installment counts as paid and the next is due in one month.`
                              : `Reject this payment? The DPS plan for ${customerLabel(profileMap.get(plan.user_id))} will be cancelled and not activated.`
                          }
                          onConfirm={() =>
                            void reviewPayment(plan, reviewPending.approve)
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
                                  row.plan_id === plan.id &&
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
                                  row.plan_id === plan.id &&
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

                  {plan.status === "active" && (
                    <div className="mt-4">
                      {isPending && pending ? (
                        <ConfirmInline
                          danger={pending.action === "cancel"}
                          busy={busy}
                          confirmLabel={confirmLabels[pending.action]}
                          message={confirmMessage(plan, pending)}
                          onConfirm={() => void runAction(plan, pending)}
                          onCancel={() => setPending(null)}
                        />
                      ) : adjustForId === plan.id ? (
                        <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
                          <label
                            htmlFor={`dps-adjust-${plan.id}`}
                            className={labelClass}
                          >
                            Adjustment amount (use a minus sign to take away)
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <input
                              id={`dps-adjust-${plan.id}`}
                              type="text"
                              inputMode="decimal"
                              value={adjustAmount}
                              onChange={(event) =>
                                setAdjustAmount(event.target.value)
                              }
                              placeholder="For example 50 or -20"
                              className={`${inputClass} min-h-11 w-full sm:w-56`}
                            />
                            <button
                              type="button"
                              onClick={() => reviewAdjust(plan)}
                              className={smallPrimaryButtonClass}
                            >
                              Review adjustment
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjustForId(null)}
                              className={smallButtonClass}
                            >
                              Cancel
                            </button>
                          </div>
                          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                            This corrects the accumulated amount only. It does
                            not take money from or pay money into the
                            customer account.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPending({
                                dpsId: plan.id,
                                action: "installment",
                                amount: null,
                              })
                            }
                            className={smallButtonClass}
                          >
                            Mark installment paid
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPending({
                                dpsId: plan.id,
                                action: "complete",
                                amount: null,
                              })
                            }
                            className={smallButtonClass}
                          >
                            Complete with payout
                          </button>
                          <button
                            type="button"
                            onClick={() => startAdjust(plan)}
                            className={smallButtonClass}
                          >
                            Adjust accumulated
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPending({
                                dpsId: plan.id,
                                action: "cancel",
                                amount: null,
                              })
                            }
                            className={smallDangerButtonClass}
                          >
                            Cancel with refund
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
            label="DPS plans"
          />
        </div>
      )}
    </div>
  );
}
