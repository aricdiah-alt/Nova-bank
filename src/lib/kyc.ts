import { requireSupabase } from "./supabase";

/**
 * KYC status from the customer's latest ID verification record.
 * "none" means they have never submitted; "unknown" means the check
 * itself failed, which must never be treated as approved.
 */
export type KycStatus =
  | "none"
  | "pending"
  | "approved"
  | "rejected"
  | "unknown";

export async function fetchKycStatus(userId: string): Promise<KycStatus> {
  const { data, error } = await requireSupabase()
    .from("id_verifications")
    .select("status")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return "none";
  const status = String(
    (data as { status: string }).status,
  ).toLowerCase();
  if (status === "approved" || status === "verified") return "approved";
  if (status === "rejected" || status === "declined") return "rejected";
  return "pending";
}

export const KYC_ID_VERIFICATION_PATH = "/app/settings/id-verification";
