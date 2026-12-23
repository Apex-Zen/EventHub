import { createClient } from "@supabase/supabase-js";
import { getSupabaseUrl } from "@/lib/supabase/env";

/**
 * Server-only privileged Supabase client using SUPABASE_SERVICE_ROLE_KEY
 * (or SUPABASE_SECRET_KEY).
 *
 * Guarded against accidental client-side execution. Use strictly inside
 * trusted backend API routes/RPCs (e.g., signup bootstrap, webhooks, or
 * authorized conversation/participant creation where conv_participants_insert
 * RLS is intentionally disabled).
 */
export function createAdminSupabaseClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "createAdminSupabaseClient must never be imported or called in client code.",
    );
  }

  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

  if (!serviceKey) {
    throw new Error(
      "Missing server environment variable: SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return createClient(getSupabaseUrl(), serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
