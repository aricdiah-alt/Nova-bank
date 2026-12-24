import { requireSupabase } from "./supabase";

/**
 * Transaction PIN helpers. The PIN is set in Security settings and
 * stored as a client-side SHA-256 hash on profiles.transaction_pin_hash
 * (existing scheme). The PIN itself is never stored anywhere.
 */
export const SECURITY_SETTINGS_PATH = "/app/settings/security";

export async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** Stored PIN hash for the user, or null when no PIN has been set. */
export async function fetchPinHash(
  userId: string | undefined,
): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await requireSupabase()
    .from("profiles")
    .select("transaction_pin_hash")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  const row = data as { transaction_pin_hash: string | null } | null;
  return row?.transaction_pin_hash ?? null;
}

export async function hasPin(userId: string | undefined): Promise<boolean> {
  return Boolean(await fetchPinHash(userId));
}

export async function verifyPinAgainstHash(
  pin: string,
  storedHash: string,
): Promise<boolean> {
  if (!/^\d{4}$/.test(pin) || !storedHash) return false;
  return (await hashPin(pin)) === storedHash;
}

export async function verifyPin(
  userId: string | undefined,
  pin: string,
): Promise<boolean> {
  const storedHash = await fetchPinHash(userId);
  if (!storedHash) return false;
  return verifyPinAgainstHash(pin, storedHash);
}
