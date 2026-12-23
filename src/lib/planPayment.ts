/**
 * Draft DPS/FDR plan carried across the payment pages:
 * plan form, choose payment method, bank or crypto details, success.
 * Kept in sessionStorage so a refresh mid-payment does not lose it.
 */
export interface PlanPaymentDraft {
  kind: "dps" | "fdr";
  accountId: string;
  /** Amount due now: first DPS installment, or the FDR principal. */
  amountDue: number;
  termMonths: number;
  interestRate: number;
  title: string;
  summary: string;
  reference: string;
}

const DRAFT_KEY = "nova-plan-payment-draft";
const RESULT_KEY = "nova-plan-payment-result";

export interface PlanPaymentResult {
  kind: "dps" | "fdr";
  amount: number;
  reference: string;
  method: "bank" | "crypto";
}

export function newPaymentReference(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `NB-${random.slice(0, 10).toUpperCase()}`;
}

export function savePlanDraft(
  draft: Omit<PlanPaymentDraft, "reference">,
): PlanPaymentDraft {
  const full: PlanPaymentDraft = {
    ...draft,
    reference: newPaymentReference(),
  };
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(full));
  } catch {
    // Navigation state still carries the draft if storage is blocked.
  }
  return full;
}

export function loadPlanDraft(): PlanPaymentDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlanPaymentDraft;
    if (
      (parsed.kind !== "dps" && parsed.kind !== "fdr") ||
      !parsed.accountId ||
      !(parsed.amountDue > 0) ||
      !parsed.reference
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPlanDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

export function savePlanResult(result: PlanPaymentResult): void {
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
  } catch {
    // Success page falls back to a generic message.
  }
}

export function loadPlanResult(): PlanPaymentResult | null {
  try {
    const raw = sessionStorage.getItem(RESULT_KEY);
    return raw ? (JSON.parse(raw) as PlanPaymentResult) : null;
  } catch {
    return null;
  }
}

/** True when an error means Phase 17 SQL has not run yet. */
export function isPlanPaymentSetupError(err: unknown): boolean {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code: unknown }).code)
      : "";
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42P01" ||
    code === "42883" ||
    /create_plan_payment_request|payment_requests|site_settings|schema cache|could not find/i.test(
      message,
    )
  );
}

export const PLAN_PAYMENT_SETUP_MESSAGE =
  "Plan payments are not switched on yet. A database update is needed before you can pay for a plan here. Please contact support if this message stays.";
