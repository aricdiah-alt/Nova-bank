import { supabase } from "./supabase";

/**
 * Fire-and-forget transactional email.
 *
 * Sends through the Vercel function at /api/email/send, which uses
 * Resend server side. This never blocks or fails the main action:
 * if email is not configured yet, or the request fails, the banking
 * action that already succeeded stays successful.
 */

export type EmailTemplate =
  | "welcome"
  | "deposit_approved"
  | "deposit_rejected"
  | "withdrawal"
  | "transfer_sent"
  | "transfer_received"
  | "conversion"
  | "loan_approved"
  | "loan_rejected"
  | "kyc_approved"
  | "kyc_rejected"
  | "plan_payment_approved"
  | "plan_payment_rejected"
  | "support_reply"
  | "greeting"
  | "custom";

export interface EmailData {
  name?: string;
  amount?: string;
  currency?: string;
  reference?: string;
  detail?: string;
  subject?: string;
  message?: string;
}

export interface EmailSendOptions {
  /** Admin only: email this customer instead of yourself. */
  recipientUserId?: string;
  recipientEmail?: string;
}

export async function sendTransactionalEmail(
  template: EmailTemplate,
  data: EmailData = {},
  options: EmailSendOptions = {},
): Promise<void> {
  try {
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) return;
    await fetch("/api/email/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ template, data, ...options }),
    });
  } catch {
    // Email is best effort and must never break a banking action.
  }
}

export interface BroadcastPayload {
  template: "greeting" | "custom";
  subject?: string;
  message?: string;
  audience: "all" | "selected" | "test";
  recipientUserIds?: string[];
  /** Test audience only: send the test to this email instead of the admin profile email. */
  testEmail?: string;
}

export interface BroadcastResult {
  ok: boolean;
  configured?: boolean;
  sent?: number;
  failed?: number;
  recipients?: number;
  error?: string;
}

export async function sendBroadcastEmail(
  payload: BroadcastPayload,
): Promise<BroadcastResult> {
  if (!supabase) return { ok: false, error: "Supabase is not configured." };
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { ok: false, error: "You must be signed in." };
  try {
    const response = await fetch("/api/email/broadcast", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const body = (await response.json().catch(() => ({}))) as BroadcastResult;
    if (!response.ok && !body.error) {
      return { ok: false, error: `Email request failed (${response.status}).` };
    }
    return body;
  } catch {
    return {
      ok: false,
      error:
        "Could not reach the email service. Make sure the site is deployed on Vercel with RESEND_API_KEY set.",
    };
  }
}
