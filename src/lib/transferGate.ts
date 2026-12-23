import { requireSupabase } from "./supabase";

/**
 * Admin transfer on/off switch (Phase 16). Every transfer submit checks
 * this first; when transfers are off the user is sent to the failed
 * page instead of the transfer running. The database triggers are a
 * backstop and raise TRANSFERS_DISABLED, which callers also catch.
 */
export const TRANSFER_FAILED_PATH = "/app/transfer-failed";

export function isTransfersDisabledError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  return message.includes("TRANSFERS_DISABLED");
}

/**
 * True when this user may transfer. Reads the live profile row so an
 * admin toggle applies without the user signing in again. Any error
 * (for example Phase 16 SQL not run yet) means transfers stay on.
 */
export async function transfersAllowed(
  userId: string | undefined,
): Promise<boolean> {
  if (!userId) return true;
  try {
    const { data, error } = await requireSupabase()
      .from("profiles")
      .select("transfers_enabled")
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return true;
    return (data as { transfers_enabled: boolean | null })
      .transfers_enabled !== false;
  } catch {
    return true;
  }
}
