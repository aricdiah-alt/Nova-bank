import {
  isAdmin,
  json,
  rateLimited,
  supabaseRest,
  verifyCaller,
} from "../_lib/email.js";

/**
 * POST /api/support/reply  (admin only)
 * Body: { supportEmailId: string, body: string }
 * Sends the reply through Resend from support@novaapaybanking.com,
 * saves it in support_replies and marks the email replied.
 */
declare const process: { env: Record<string, string | undefined> };

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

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
    json(res, 403, { ok: false, error: "Only an admin can reply." });
    return;
  }
  if (rateLimited(`support-reply:${caller.id}`, 30, 60_000)) {
    json(res, 429, { ok: false, error: "Too many replies. Try again shortly." });
    return;
  }
  const supportEmailId = String(req.body?.supportEmailId ?? "").trim();
  const body = String(req.body?.body ?? "").trim();
  if (!supportEmailId || !body) {
    json(res, 400, { ok: false, error: "Write a reply first." });
    return;
  }
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    json(res, 200, {
      ok: false,
      error: "Email is not configured yet. Add RESEND_API_KEY in Vercel, then redeploy.",
    });
    return;
  }

  const lookup = await supabaseRest(
    caller,
    `support_emails?select=id,from_email,subject,message_id&id=eq.${encodeURIComponent(supportEmailId)}&limit=1`,
  );
  if (!lookup.ok) {
    json(res, 502, { ok: false, error: "Could not load the email. Check the support inbox SQL has run." });
    return;
  }
  const email = ((await lookup.json().catch(() => [])) as any[])[0];
  if (!email) {
    json(res, 404, { ok: false, error: "That email was not found." });
    return;
  }

  const subject = /^re:/i.test(email.subject)
    ? email.subject
    : `Re: ${email.subject}`;
  const html = body
    .split(/\n{2,}/)
    .map((part: string) => `<p>${esc(part).replaceAll("\n", "<br>")}</p>`)
    .join("");
  const headers: Record<string, string> = {};
  if (email.message_id) {
    const messageId = String(email.message_id).startsWith("<")
      ? String(email.message_id)
      : `<${email.message_id}>`;
    headers["In-Reply-To"] = messageId;
    headers.References = messageId;
  }

  let providerId: string | null = null;
  try {
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Nova Bank Support <support@novaapaybanking.com>",
        to: [email.from_email],
        reply_to: "support@novaapaybanking.com",
        subject,
        text: body,
        html: `${html}<p style="font-size:10px;color:#94a3b8;opacity:0.35">Nova Bank is a digital banking demonstration platform. Balances are simulated and no real funds are held or moved.</p>`,
        ...(Object.keys(headers).length ? { headers } : {}),
      }),
    });
    const result = (await sent.json().catch(() => ({}))) as any;
    if (!sent.ok) {
      json(res, 200, {
        ok: false,
        error: result?.message || `Resend could not send the reply (${sent.status}).`,
      });
      return;
    }
    providerId = result?.id ? String(result.id) : null;
  } catch (err) {
    console.error("Support reply send failed", err);
    json(res, 200, { ok: false, error: "The reply could not be sent. Try again." });
    return;
  }

  await supabaseRest(caller, "support_replies", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      support_email_id: email.id,
      body,
      sent_by: caller.id,
      resend_id: providerId,
    }),
  }).catch(() => undefined);
  await supabaseRest(
    caller,
    `support_emails?id=eq.${encodeURIComponent(email.id)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ status: "replied" }),
    },
  ).catch(() => undefined);

  json(res, 200, { ok: true, id: providerId });
}
