import {
  EMAIL_TEMPLATES,
  emailConfigured,
  isAdmin,
  json,
  logEmail,
  rateLimited,
  renderEmail,
  sendEmail,
  supabaseRest,
  verifyCaller,
  type EmailData,
  type EmailTemplate,
} from "../_lib/email.js";

/**
 * POST /api/email/send
 * Body: { template, data?, recipientEmail?, recipientUserId? }
 * A signed-in user can only email themselves. An admin can email a
 * specified customer (loan/KYC/deposit decisions and similar).
 */
export default async function handler(req: any, res: any): Promise<void> {
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  const caller = await verifyCaller(req.headers?.authorization);
  if (!caller) {
    json(res, 401, { ok: false, error: "You must be signed in." });
    return;
  }
  if (rateLimited(`send:${caller.id}`, 30, 60_000)) {
    json(res, 429, { ok: false, error: "Too many emails. Try again shortly." });
    return;
  }

  const body = (req.body ?? {}) as {
    template?: string;
    data?: EmailData;
    recipientEmail?: string;
    recipientUserId?: string;
  };
  const template = body.template as EmailTemplate;
  if (!EMAIL_TEMPLATES.includes(template)) {
    json(res, 400, { ok: false, error: "Unknown email template." });
    return;
  }
  const data: EmailData =
    body.data && typeof body.data === "object" ? body.data : {};

  let recipient = caller.email;
  let recipientUserId: string | null = caller.id;
  const wantsOther =
    (body.recipientEmail && body.recipientEmail !== caller.email) ||
    (body.recipientUserId && body.recipientUserId !== caller.id);
  if (wantsOther) {
    if (!(await isAdmin(caller))) {
      json(res, 403, {
        ok: false,
        error: "Only an admin can email another customer.",
      });
      return;
    }
    if (body.recipientUserId) {
      const response = await supabaseRest(
        caller,
        `profiles?id=eq.${encodeURIComponent(body.recipientUserId)}&select=id,email,full_name`,
      );
      const rows = response.ok
        ? ((await response.json().catch(() => [])) as {
            id: string;
            email: string;
            full_name: string | null;
          }[])
        : [];
      if (!rows[0]?.email) {
        json(res, 404, { ok: false, error: "Customer not found." });
        return;
      }
      recipient = rows[0].email;
      recipientUserId = rows[0].id;
      if (!data.name && rows[0].full_name) data.name = rows[0].full_name;
    } else if (body.recipientEmail) {
      recipient = String(body.recipientEmail).trim();
      recipientUserId = null;
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    json(res, 400, { ok: false, error: "Invalid recipient email." });
    return;
  }

  const rendered = renderEmail(template, data);
  if (!emailConfigured()) {
    await logEmail(caller, {
      userId: recipientUserId,
      recipient,
      template,
      subject: rendered.subject,
      status: "not_configured",
      error: "RESEND_API_KEY is not set in Vercel environment variables.",
    });
    json(res, 200, {
      ok: false,
      configured: false,
      error:
        "Email is not configured yet. Add RESEND_API_KEY (and EMAIL_FROM) in Vercel environment variables, then redeploy.",
    });
    return;
  }

  const result = await sendEmail(recipient, rendered);
  await logEmail(caller, {
    userId: recipientUserId,
    recipient,
    template,
    subject: rendered.subject,
    status: result.ok ? "sent" : "failed",
    providerId: result.providerId,
    error: result.error,
  });
  json(res, result.ok ? 200 : 502, {
    ok: result.ok,
    configured: true,
    providerId: result.providerId,
    error: result.error,
  });
}
