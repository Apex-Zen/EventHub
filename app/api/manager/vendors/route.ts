import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("vendors")
      .select(
        "vendor_id, business_name, district, verification_status, created_at, service_categories(category_name), users(full_name)",
      )
      .in("verification_status", ["pending", "under_review", "verified", "rejected"])
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      throw new AppError("Failed to retrieve vendor registrations.", 500, "INTERNAL_ERROR");
    }

    return apiOk({ vendors: data ?? [] });
  } catch (error) {
    return handleApiError(error);
  }
}
