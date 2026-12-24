import {
  emailConfigured,
  isAdmin,
  json,
  logEmail,
  rateLimited,
  renderEmail,
  sanitiseHtml,
  sendEmailBatch,
  supabaseRest,
  verifyCaller,
  type EmailTemplate,
} from "../_lib/email.js";

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  marketing_opt_out?: boolean | null;
}

/**
 * POST /api/email/broadcast  (admin only)
 * Body: {
 *   template: "greeting" | "custom",
 *   subject?, message?, html?,
 *   audience: "all" | "selected" | "test",
 *   recipientUserIds?: string[], testEmail?: string
 * }
 * "test" sends only to testEmail when given (validated), otherwise to
 * the admin's own email. Resend's test sender only delivers to the
 * Resend account owner's email until a domain is verified.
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
  if (!(await isAdmin(caller))) {
    json(res, 403, { ok: false, error: "Only an admin can broadcast email." });
    return;
  }
  if (rateLimited(`broadcast:${caller.id}`, 5, 60_000)) {
    json(res, 429, { ok: false, error: "Too many broadcasts. Try again shortly." });
    return;
  }

  const body = (req.body ?? {}) as {
    template?: string;
    subject?: string;
    message?: string;
    html?: string;
    audience?: string;
    recipientUserIds?: string[];
    testEmail?: string;
  };
  const template: EmailTemplate =
    body.template === "greeting" ? "greeting" : "custom";
  const audience =
    body.audience === "selected" || body.audience === "test"
      ? body.audience
      : "all";
  const subject =
    (body.subject ?? "").trim() ||
    (template === "greeting"
      ? "Season's Greetings from Nova Bank"
      : "Message from Nova Bank");
  const message = (body.message ?? "").trim();
  if (template === "custom" && !message && !body.html) {
    json(res, 400, { ok: false, error: "Write a message first." });
    return;
  }

  let recipients: ProfileRow[] = [];
  if (audience === "test") {
    const testEmail = (body.testEmail ?? "").trim().toLowerCase();
    if (testEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail)) {
      json(res, 400, {
        ok: false,
        error: "Enter a valid test recipient email address.",
      });
      return;
    }
    recipients = [
      { id: caller.id, email: testEmail || caller.email, full_name: null },
    ];
  } else {
    const select = "id,email,full_name,marketing_opt_out";
    let path = `profiles?select=${select}&limit=5000`;
    if (audience === "selected") {
      const ids = (body.recipientUserIds ?? []).filter(
        (id) => typeof id === "string" && id.length > 0,
      );
      if (ids.length === 0) {
        json(res, 400, { ok: false, error: "Select at least one customer." });
        return;
      }
      path = `profiles?select=${select}&id=in.(${ids
        .map((id) => encodeURIComponent(id))
        .join(",")})`;
    }
    let response = await supabaseRest(caller, path);
    if (!response.ok) {
      // marketing_opt_out column may not exist until phase19 SQL runs.
      response = await supabaseRest(
        caller,
        path.replace(",marketing_opt_out", ""),
      );
    }
    if (!response.ok) {
      json(res, 502, {
        ok: false,
        error: "Could not load customer emails. Check admin access.",
      });
      return;
    }
    recipients = ((await response.json().catch(() => [])) as ProfileRow[])
      .filter((row) => row.email && !row.marketing_opt_out);
  }

  const customHtml = body.html ? sanitiseHtml(String(body.html)) : null;
  const messages = recipients.map((row) => {
    const rendered = renderEmail(
      template,
      { name: row.full_name ?? undefined, subject, message },
      true,
    );
    if (customHtml) rendered.html = customHtml;
    return { to: row.email, rendered, userId: row.id };
  });

  if (!emailConfigured()) {
    json(res, 200, {
      ok: false,
      configured: false,
      sent: 0,
      failed: messages.length,
      recipients: messages.length,
      error:
        "Email is not configured yet. Add RESEND_API_KEY (and EMAIL_FROM) in Vercel environment variables, then redeploy.",
    });
    return;
  }

  const result = await sendEmailBatch(messages);
  await logEmail(caller, {
    userId: null,
    recipient: `broadcast:${audience} (${messages.length} recipients)`,
    template,
    subject,
    status: result.failed === 0 ? "sent" : "failed",
    error:
      result.failed > 0
        ? `${result.sent} sent, ${result.failed} failed. ${result.error ?? ""}`.trim()
        : undefined,
  });
  json(res, 200, {
    ok: result.failed === 0,
    configured: true,
    sent: result.sent,
    failed: result.failed,
    recipients: messages.length,
    error: result.error,
  });
}
