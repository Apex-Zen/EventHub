import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, "vendor");

    // The shared guard also permits pending accounts.
    if (user.account_status !== "active") {
      throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    }
    if (!user.vendor_id) {
      throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
    }

    // RLS also permits reading other verified vendors. Scope this to the owner.
    const supabase = await createServerSupabaseClient();
    const { data: vendor, error } = await supabase
      .from("vendors")
      .select(
        "vendor_id, business_name, category_id, district, description, verification_status",
      )
      .eq("vendor_id", user.vendor_id)
      .eq("user_id", user.user_id)
      .maybeSingle();

    if (error) {
      throw new AppError("Failed to retrieve vendor profile.", 500, "INTERNAL_ERROR");
    }
    if (!vendor) {
      throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
    }

    return apiOk({
      vendor_id: vendor.vendor_id,
      business_name: vendor.business_name,
      category_id: vendor.category_id,
      district: vendor.district,
      description: vendor.description,
      verification_status: vendor.verification_status,
      full_name: user.full_name,
      profile_image: user.profile_image,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
