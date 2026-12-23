import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
  | string
  | undefined;

export const isSupabaseConfigured = Boolean(
  url && publishableKey && !url.includes("your-project-ref"),
);

/** Public project URL and publishable key, for a secondary client. */
export const supabaseUrl = isSupabaseConfigured ? (url as string) : null;
export const supabasePublishableKey = isSupabaseConfigured
  ? (publishableKey as string)
  : null;

/**
 * Null when env vars are missing, so the app can render a clear
 * "not configured yet" state instead of crashing.
 * Only the public publishable key is ever used in the browser.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url as string, publishableKey as string)
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env (see .env.example).",
    );
  }
  return supabase;
}
