/**
 * Nova Bank email system (server side, Vercel functions).
 *
 * Sends through the Resend REST API. Until RESEND_API_KEY is set in
 * Vercel environment variables every send returns a clear
 * "not configured" result instead of failing, so the app keeps working
 * while John finishes creating his Resend account.
 *
 * Env vars:
 *   RESEND_API_KEY  Resend API key (secret, server only)
 *   EMAIL_FROM      Sender, default "Nova Bank <onboarding@resend.dev>".
 *                   Switch to e.g. "Nova Bank <support@yourdomain>"
 *                   once a domain is verified in Resend.
 *   EMAIL_REPLY_TO  Optional reply-to address.
 *   SUPABASE_URL / VITE_SUPABASE_URL
 *   SUPABASE_ANON_KEY / VITE_SUPABASE_PUBLISHABLE_KEY
 *                   Public Supabase values, used with the caller's JWT
 *                   so row level security decides what can be read.
 */

declare const process: { env: Record<string, string | undefined> };

export type EmailTemplate =
  | "welcome"
  | "deposit_approved"
  | "deposit_rejected"
  | "withdrawal"
  | "transfer_sent"
  | "transfer_received"
  | "transfer_failed"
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

export const EMAIL_TEMPLATES: EmailTemplate[] = [
  "welcome",
  "deposit_approved",
  "deposit_rejected",
  "withdrawal",
  "transfer_sent",
  "transfer_received",
  "transfer_failed",
  "conversion",
  "loan_approved",
  "loan_rejected",
  "kyc_approved",
  "kyc_rejected",
  "plan_payment_approved",
  "plan_payment_rejected",
  "support_reply",
  "greeting",
  "custom",
];

export interface EmailData {
  name?: string;
  amount?: string;
  currency?: string;
  reference?: string;
  detail?: string;
  recipient?: string;
  receiverBank?: string;
  accountNumber?: string;
  date?: string;
  reason?: string;
  subject?: string;
  message?: string;
  [key: string]: unknown;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const LOGO_URL =
  "https://res.cloudinary.com/icermkml/image/upload/f_auto,q_auto/1007111888";
const SITE_URL = "https://nova-bank-dusky.vercel.app";
const DISCLOSURE =
  "Nova Bank is a digital banking demonstration platform. Balances are simulated and no real funds are held or moved.";

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function emailFrom(): string {
  return process.env.EMAIL_FROM || "Nova Bank <onboarding@resend.dev>";
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function firstName(data: EmailData): string {
  const name = typeof data.name === "string" ? data.name.trim() : "";
  return name ? name.split(/\s+/)[0] : "there";
}

interface TemplateCopy {
  subject: string;
  heading: string;
  intro: string;
  rows: [string, string][];
  cta?: string;
  ctaPath?: string;
}

function copyFor(template: EmailTemplate, data: EmailData): TemplateCopy {
  const amount = data.amount ? String(data.amount) : "";
  const detail = data.detail ? String(data.detail) : "";
  const rows: [string, string][] = [];
  if (amount) rows.push(["Amount", amount]);
  if (detail) rows.push(["Details", detail]);
  if (data.reference) rows.push(["Reference", String(data.reference)]);

  switch (template) {
    case "welcome":
      return {
        subject: "Welcome to Nova Bank",
        heading: "Welcome to Nova Bank",
        intro:
          "Your Nova Bank account is ready. You can now add money, transfer, save with DPS and FDR, and apply for loans from your dashboard.",
        rows,
        cta: "Open your dashboard",
      };
    case "deposit_approved":
      return {
        subject: "Your deposit has been approved",
        heading: "Deposit approved",
        intro: "Good news, your deposit has been approved and credited to your wallet.",
        rows,
        cta: "View your wallet",
      };
    case "deposit_rejected":
      return {
        subject: "Your deposit could not be approved",
        heading: "Deposit not approved",
        intro:
          "We could not approve your deposit. Please check the amount and network, then try again or contact support.",
        rows,
      };
    case "withdrawal":
      return {
        subject: "Withdrawal successful",
        heading: "Withdrawal successful",
        intro: "Your withdrawal has been completed.",
        rows,
      };
    case "transfer_sent":
      return {
        subject: "Transfer successful",
        heading: "Transfer successful",
        intro: "Your transfer has been sent successfully.",
        rows,
        cta: "View transaction history",
      };
    case "transfer_received":
      return {
        subject: "You received money",
        heading: "Money received",
        intro: "Money has been credited to your Nova Bank account.",
        rows,
      };
    case "transfer_failed": {
      const failedRows: [string, string][] = [];
      if (amount) failedRows.push(["Amount", amount]);
      if (data.recipient) failedRows.push(["Recipient", String(data.recipient)]);
      if (data.receiverBank)
        failedRows.push(["Receiver bank", String(data.receiverBank)]);
      if (data.accountNumber)
        failedRows.push(["Account number", String(data.accountNumber)]);
      if (detail) failedRows.push(["Details", detail]);
      if (data.date) failedRows.push(["Date", String(data.date)]);
      if (data.reason) failedRows.push(["Reason", String(data.reason)]);
      if (data.reference) failedRows.push(["Reference", String(data.reference)]);
      return {
        subject: "Transfer failed",
        heading: "Transfer failed",
        intro:
          "Your transfer could not be completed. No money was debited or moved from your account. Please contact our customer support to resolve the issue on your account before trying again.",
        rows: failedRows,
        cta: "Contact support",
        ctaPath: "/app/support",
      };
    }
    case "conversion":
      return {
        subject: "Wallet conversion complete",
        heading: "Conversion complete",
        intro: "Your wallet conversion has been completed.",
        rows,
      };
    case "loan_approved":
      return {
        subject: "Your loan has been approved",
        heading: "Loan approved",
        intro:
          "Congratulations, your loan application has been approved and the money has been paid into your account. Repayments are shown in your dashboard.",
        rows,
        cta: "View your loan",
      };
    case "loan_rejected":
      return {
        subject: "Update on your loan application",
        heading: "Loan application update",
        intro:
          "We could not approve your loan application this time. You can review your details and apply again from your dashboard.",
        rows,
      };
    case "kyc_approved":
      return {
        subject: "Your ID verification is approved",
        heading: "KYC approved",
        intro:
          "Your identity verification has been approved. You now have full access to loans, DPS and FDR plans.",
        rows,
        cta: "Explore Grow plans",
      };
    case "kyc_rejected":
      return {
        subject: "Your ID verification needs attention",
        heading: "KYC not approved",
        intro:
          "We could not approve your ID verification. Please sign in, check your details and submit again.",
        rows,
      };
    case "plan_payment_approved":
      return {
        subject: "Your plan payment has been approved",
        heading: "Plan activated",
        intro:
          "Your payment has been approved and your savings plan is now active. You can track it in your dashboard.",
        rows,
        cta: "View your plans",
      };
    case "plan_payment_rejected":
      return {
        subject: "Your plan payment could not be approved",
        heading: "Plan payment not approved",
        intro:
          "We could not approve your plan payment, so the plan was not activated. Please contact support if you already sent the money.",
        rows,
      };
    case "support_reply":
      return {
        subject: data.subject
          ? `Re: ${String(data.subject)}`
          : "Reply from Nova Bank support",
        heading: "Support reply",
        intro: data.message
          ? String(data.message)
          : "Our support team has replied to your ticket. Sign in to read the full reply.",
        rows: [],
        cta: "Open support",
      };
    case "greeting":
      return {
        subject: "Season's Greetings from Nova Bank",
        heading: "Season's Greetings",
        intro:
          "Season's Greetings from all of us at Nova Bank. Thank you for being part of our journey this year. Wishing you a joyful season and a prosperous New Year.",
        rows: [],
      };
    case "custom":
      return {
        subject: data.subject ? String(data.subject) : "Message from Nova Bank",
        heading: data.subject ? String(data.subject) : "Nova Bank",
        intro: data.message ? String(data.message) : "",
        rows: [],
      };
  }
}

function layout(copy: TemplateCopy, data: EmailData, marketing: boolean): string {
  const rowsHtml = copy.rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">${copy.rows
        .map(
          ([label, value]) =>
            `<tr><td style="padding:14px 18px;background:#f8fafc;color:#64748b;font-size:14px;font-weight:600">${esc(label)}</td><td style="padding:14px 18px;color:#0f172a;font-size:15px;font-weight:700;text-align:right">${esc(value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";
  const greeting =
    copy.heading === "Season's Greetings"
      ? `<div style="background:linear-gradient(135deg,#13294b,#1d3a66);border-radius:20px;padding:36px 28px;text-align:center;margin-bottom:24px">
           <img src="${LOGO_URL}" alt="Nova Bank" width="72" height="72" style="border-radius:18px;margin-bottom:16px" />
           <div style="color:#c9a227;font-size:13px;font-weight:800;letter-spacing:3px">NOVA BANK</div>
           <h1 style="color:#ffffff;font-size:34px;margin:12px 0 0">Season's Greetings</h1>
           <div style="width:64px;height:4px;background:#c9a227;border-radius:2px;margin:18px auto 0"></div>
         </div>`
      : `<h1 style="color:#13294b;font-size:28px;margin:0 0 16px">${esc(copy.heading)}</h1>`;
  const paragraphs = copy.intro
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="color:#334155;font-size:16px;line-height:1.65;margin:0 0 16px">${esc(p).replaceAll("\n", "<br />")}</p>`,
    )
    .join("");
  const cta = copy.cta
    ? `<p style="margin:28px 0 8px"><a href="${SITE_URL}${copy.ctaPath ?? "/app"}" style="display:inline-block;background:#13294b;color:#ffffff;text-decoration:none;font-weight:800;font-size:16px;padding:14px 28px;border-radius:999px">${esc(copy.cta)}</a></p>`
    : "";
  const unsubscribe = marketing
    ? `<p style="color:#94a3b8;font-size:12px;line-height:1.6;margin:16px 0 0">You are receiving this because you have a Nova Bank account. To stop marketing emails, contact our support team from your dashboard.</p>`
    : "";

  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 8px 30px rgba(15,23,42,0.08)">
<tr><td style="background:#13294b;padding:22px 32px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td><img src="${LOGO_URL}" alt="" width="44" height="44" style="border-radius:12px;display:block" /></td>
    <td style="padding-left:14px;color:#ffffff;font-size:20px;font-weight:800;letter-spacing:1px">NOVA BANK</td>
  </tr></table>
</td></tr>
<tr><td style="height:5px;background:#c9a227"></td></tr>
<tr><td style="padding:36px 32px 32px">
  ${greeting}
  <p style="color:#334155;font-size:16px;line-height:1.65;margin:0 0 16px">Hello ${esc(firstName(data))},</p>
  ${paragraphs}
  ${rowsHtml}
  ${cta}
  <p style="color:#64748b;font-size:14px;line-height:1.6;margin:28px 0 0">Thank you for banking with Nova Bank.</p>
</td></tr>
<tr><td style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e2e8f0">
  <p style="color:#a8b3c0;font-size:10px;line-height:1.5;margin:0;opacity:0.35">${esc(DISCLOSURE)}</p>
  ${unsubscribe}
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export function renderEmail(
  template: EmailTemplate,
  data: EmailData,
  marketing = false,
): RenderedEmail {
  const copy = copyFor(template, data);
  const textLines = [
    copy.heading,
    "",
    `Hello ${firstName(data)},`,
    "",
    copy.intro,
    ...copy.rows.map(([label, value]) => `${label}: ${value}`),
    "",
    "Thank you for banking with Nova Bank.",
    SITE_URL,
    "",
    DISCLOSURE,
  ];
  return {
    subject: copy.subject,
    html: layout(copy, data, marketing),
    text: textLines.join("\n"),
  };
}

/** Basic HTML sanitising for admin custom broadcast bodies. */
export function sanitiseHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/\son\w+='[^']*'/gi, "")
    .replace(/javascript:/gi, "");
}

export interface SendResult {
  ok: boolean;
  configured: boolean;
  providerId?: string;
  error?: string;
}

async function resendPost(path: string, payload: unknown): Promise<Response> {
  return fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function sendEmail(
  to: string,
  rendered: RenderedEmail,
): Promise<SendResult> {
  if (!emailConfigured()) {
    return {
      ok: false,
      configured: false,
      error:
        "Email is not configured yet. Add RESEND_API_KEY (and EMAIL_FROM) in Vercel environment variables, then redeploy.",
    };
  }
  try {
    const response = await resendPost("/emails", {
      from: emailFrom(),
      to: [to],
      ...(process.env.EMAIL_REPLY_TO
        ? { reply_to: process.env.EMAIL_REPLY_TO }
        : {}),
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
    const body = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };
    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        error: body.message || `Resend error ${response.status}`,
      };
    }
    return { ok: true, configured: true, providerId: body.id };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      error: err instanceof Error ? err.message : "Email send failed",
    };
  }
}

export async function sendEmailBatch(
  messages: { to: string; rendered: RenderedEmail }[],
): Promise<{ sent: number; failed: number; error?: string }> {
  if (!emailConfigured()) {
    return {
      sent: 0,
      failed: messages.length,
      error:
        "Email is not configured yet. Add RESEND_API_KEY (and EMAIL_FROM) in Vercel environment variables, then redeploy.",
    };
  }
  let sent = 0;
  let failed = 0;
  let lastError: string | undefined;
  // Resend batch endpoint accepts up to 100 emails per call.
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const response = await resendPost(
        "/emails/batch",
        chunk.map((m) => ({
          from: emailFrom(),
          to: [m.to],
          ...(process.env.EMAIL_REPLY_TO
            ? { reply_to: process.env.EMAIL_REPLY_TO }
            : {}),
          subject: m.rendered.subject,
          html: m.rendered.html,
          text: m.rendered.text,
        })),
      );
      if (response.ok) {
        sent += chunk.length;
      } else {
        const body = (await response.json().catch(() => ({}))) as {
          message?: string;
        };
        failed += chunk.length;
        lastError = body.message || `Resend error ${response.status}`;
      }
    } catch (err) {
      failed += chunk.length;
      lastError = err instanceof Error ? err.message : "Email send failed";
    }
  }
  return { sent, failed, error: lastError };
}

/* ------------------------------------------------------------------ */
/* Supabase helpers using the caller's JWT, so RLS still applies.     */
/* ------------------------------------------------------------------ */

export function supabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return url && anonKey ? { url, anonKey } : null;
}

export interface Caller {
  id: string;
  email: string;
  token: string;
}

export async function verifyCaller(
  authHeader: string | undefined,
): Promise<Caller | null> {
  const config = supabaseConfig();
  if (!config || !authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) return null;
  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.anonKey, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const user = (await response.json().catch(() => null)) as {
    id?: string;
    email?: string;
  } | null;
  if (!user?.id || !user.email) return null;
  return { id: user.id, email: user.email, token };
}

export async function isAdmin(caller: Caller): Promise<boolean> {
  const config = supabaseConfig();
  if (!config) return false;
  const response = await fetch(`${config.url}/rest/v1/rpc/has_role`, {
    method: "POST",
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${caller.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ _user_id: caller.id, _role: "admin" }),
  });
  if (!response.ok) return false;
  return (await response.json().catch(() => false)) === true;
}

export async function supabaseRest(
  caller: Caller,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const config = supabaseConfig();
  if (!config) throw new Error("Supabase is not configured");
  return fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: config.anonKey,
      Authorization: `Bearer ${caller.token}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  });
}

/** Best-effort email log. Never fails the send if phase19 SQL is missing. */
export async function logEmail(
  caller: Caller,
  entry: {
    userId?: string | null;
    recipient: string;
    template: string;
    subject: string;
    status: "sent" | "failed" | "not_configured";
    providerId?: string;
    error?: string;
  },
): Promise<void> {
  try {
    await supabaseRest(caller, "email_logs", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        user_id: entry.userId ?? null,
        recipient: entry.recipient,
        template: entry.template,
        subject: entry.subject,
        status: entry.status,
        provider_id: entry.providerId ?? null,
        error: entry.error ?? null,
      }),
    });
  } catch {
    // Logging is optional until phase19 SQL runs.
  }
}

/* Basic in-memory rate limit per caller. */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

export function json(
  res: { status: (code: number) => { json: (body: unknown) => void } },
  code: number,
  body: unknown,
): void {
  res.status(code).json(body);
}
