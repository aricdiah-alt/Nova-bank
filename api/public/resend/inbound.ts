import { json, supabaseConfig } from "../../_lib/email.js";

/**
 * POST /api/public/resend/inbound
 * Resend inbound webhook (email.received). Verifies the Svix signature
 * with RESEND_WEBHOOK_SECRET over the raw body, fetches the full email
 * from the Resend Receiving API, and stores it in support_emails.
 * Inserts use SUPABASE_SERVICE_ROLE_KEY (server only) because the
 * webhook has no signed-in user and RLS allows admins only.
 */
export const config = { api: { bodyParser: false } };

declare const process: { env: Record<string, string | undefined> };

async function rawBody(req: any): Promise<string> {
  if (typeof req.body === "string" && req.body) return req.body;
  if (req.body && typeof req.body === "object" && Object.keys(req.body).length > 0) {
    // Vercel may parse JSON before the handler runs. Key order is
    // preserved, so this reproduces Resend's compact payload.
    return JSON.stringify(req.body);
  }
  const decoder = new TextDecoder();
  let text = "";
  const read = (async () => {
    for await (const chunk of req) {
      text += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    }
    return text + decoder.decode();
  })();
  const timeout = new Promise<string>((resolve) =>
    setTimeout(() => resolve(text), 3000),
  );
  return Promise.race([read, timeout]);
}

async function verifySignature(req: any, payload: string): Promise<boolean> {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  const id = req.headers?.["svix-id"];
  const timestamp = req.headers?.["svix-timestamp"];
  const signature = req.headers?.["svix-signature"];
  if (!secret || !id || !timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const keyText = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  let keyBytes: Uint8Array;
  try {
    keyBytes = Uint8Array.from(atob(keyText), (char) => char.charCodeAt(0));
  } catch {
    keyBytes = new TextEncoder().encode(secret);
  }
  const key = await crypto.subtle.importKey(
    "raw", keyBytes as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signed = await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${payload}`),
  );
  const expected = new Uint8Array(signed);
  return String(signature).split(" ").some((part) => {
    const value = part.includes(",") ? part.split(",")[1] : part;
    try {
      const given = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
      if (given.length !== expected.length) return false;
      let diff = 0;
      for (let i = 0; i < given.length; i++) diff |= given[i] ^ expected[i];
      return diff === 0;
    } catch {
      return false;
    }
  });
}

function parseAddress(value: unknown): { name: string | null; email: string } {
  const text = String(value ?? "").trim();
  const match = text.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^"|"$/g, "").trim() || null,
      email: match[2].trim().toLowerCase(),
    };
  }
  return { name: null, email: text.toLowerCase() };
}

function firstAddress(value: unknown): string {
  if (Array.isArray(value)) return String(value[0] ?? "");
  return String(value ?? "");
}

async function serviceRest(path: string, init: RequestInit = {}): Promise<Response> {
  const config = supabaseConfig();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !serviceKey) throw new Error("Support inbox is not configured");
  const headers: Record<string, string> = {
    apikey: serviceKey,
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  // New Supabase secret keys (sb_secret_...) are not JWTs and go in the
  // apikey header only. Legacy service_role JWTs also go in Authorization.
  if (!serviceKey.startsWith("sb_")) {
    headers.Authorization = `Bearer ${serviceKey}`;
  }
  return fetch(`${config.url}/rest/v1/${path}`, {
    ...init,
    headers,
  });
}

export default async function handler(req: any, res: any): Promise<void> {
  if (req.method !== "POST") {
    json(res, 405, { ok: false, error: "Method not allowed" });
    return;
  }
  let payload = "";
  try {
    payload = await rawBody(req);
  } catch {
    json(res, 400, { ok: false, error: "Invalid request body" });
    return;
  }
  if (!(await verifySignature(req, payload))) {
    json(res, 401, { ok: false, error: "Invalid signature" });
    return;
  }

  let event: any;
  try {
    event = JSON.parse(payload);
  } catch {
    json(res, 400, { ok: false, error: "Invalid JSON" });
    return;
  }
  if (event?.type !== "email.received") {
    json(res, 200, { ok: true, ignored: true });
    return;
  }
  const emailId = String(event?.data?.email_id ?? "").trim();
  if (!emailId) {
    json(res, 200, { ok: true, ignored: true });
    return;
  }

  try {
    // Idempotent: already stored means nothing more to do.
    const existing = await serviceRest(
      `support_emails?select=id&resend_email_id=eq.${encodeURIComponent(emailId)}&limit=1`,
    );
    if (existing.ok) {
      const rows = (await existing.json().catch(() => [])) as unknown[];
      if (Array.isArray(rows) && rows.length > 0) {
        json(res, 200, { ok: true, duplicate: true });
        return;
      }
    }

    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) throw new Error("RESEND_API_KEY is not configured");
    const fetched = await fetch(
      `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
    );
    if (!fetched.ok) {
      console.error("Resend receiving fetch failed", fetched.status);
      json(res, 502, { ok: false, error: "Could not fetch the email" });
      return;
    }
    const email = (await fetched.json().catch(() => ({}))) as any;
    const meta = event.data ?? {};
    const from = parseAddress(email.from ?? meta.from);
    const headers = (email.headers ?? {}) as Record<string, unknown>;
    const messageId =
      email.message_id ?? meta.message_id ?? headers["message-id"] ?? headers["Message-ID"] ?? null;

    const insert = await serviceRest("support_emails", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        resend_email_id: emailId,
        message_id: messageId ? String(messageId) : null,
        from_name: from.name,
        from_email: from.email,
        to_email: parseAddress(firstAddress(email.to ?? meta.to)).email ||
          "support@novaapaybanking.com",
        subject: String(email.subject ?? meta.subject ?? "(no subject)"),
        text_body: email.text ? String(email.text) : null,
        html_body: email.html ? String(email.html) : null,
        status: "unread",
        received_at: email.created_at ?? meta.created_at ?? new Date().toISOString(),
      }),
    });
    if (insert.status === 409) {
      json(res, 200, { ok: true, duplicate: true });
      return;
    }
    if (!insert.ok) {
      console.error("Support email insert failed", insert.status);
      json(res, 502, { ok: false, error: "Could not save the email" });
      return;
    }
    const saved = ((await insert.json().catch(() => [])) as any[])[0];

    const attachments = Array.isArray(email.attachments) ? email.attachments : [];
    if (saved?.id && attachments.length > 0) {
      // Metadata only. Resend download URLs expire, so they are not
      // stored as permanent links.
      await serviceRest("support_attachments", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify(
          attachments.map((file: any) => ({
            support_email_id: saved.id,
            filename: file?.filename ? String(file.filename) : null,
            content_type: file?.content_type ? String(file.content_type) : null,
            storage_path: null,
            download_url: null,
          })),
        ),
      }).catch(() => undefined);
    }
    json(res, 200, { ok: true });
  } catch (err) {
    console.error("Resend inbound webhook error", err);
    json(res, 500, { ok: false, error: "Webhook processing failed" });
  }
}
