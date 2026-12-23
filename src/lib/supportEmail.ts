import { useEffect, useState } from "react";
import { requireSupabase } from "./supabase";

/**
 * Admin-set support email, stored in site_settings under the
 * 'support_email' key as { email: string }. Shown on the failed
 * transaction page and the frozen/suspended account page, where the
 * Contact support button opens the user's email app addressed to it.
 * Returns null when the admin has not set one (or the Phase 18 seed
 * has not run yet), so callers fall back to the in-app support page.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidSupportEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email.trim());
}

export async function fetchSupportEmail(): Promise<string | null> {
  try {
    const { data, error } = await requireSupabase()
      .from("site_settings")
      .select("value")
      .eq("key", "support_email")
      .maybeSingle();
    if (error) return null;
    const email = (data as { value?: { email?: unknown } } | null)?.value
      ?.email;
    if (typeof email !== "string") return null;
    const cleaned = email.trim();
    return cleaned && isValidSupportEmail(cleaned) ? cleaned : null;
  } catch {
    return null;
  }
}

export function supportMailto(
  email: string,
  subject: string,
  body: string,
): string {
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Loads the admin-set support email once; null until loaded or unset. */
export function useSupportEmail(): string | null {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchSupportEmail().then((value) => {
      if (!cancelled) setEmail(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return email;
}
