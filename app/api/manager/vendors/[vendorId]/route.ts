import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { decryptVendorEvidence } from "@/lib/server/vendor-evidence";

export async function GET(
  _request: Request,
  context: { params: Promise<{ vendorId: string }> },
) {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");
    const { vendorId: rawVendorId } = await context.params;
    const vendorId = requireUuid(rawVendorId, "vendorId").toLowerCase();

    const supabase = await createServerSupabaseClient();
    const { data: vendor, error: vendorError } = await supabase
      .from("vendors")
      .select(
        "vendor_id, user_id, business_name, district, description, verification_status, created_at, service_categories(category_name), users(full_name)",
      )
      .eq("vendor_id", vendorId)
      .maybeSingle();
    if (vendorError) {
      throw new AppError("Failed to retrieve vendor registration.", 500, "INTERNAL_ERROR");
    }
    if (!vendor) {
      throw new AppError("Vendor registration not found.", 404, "NOT_FOUND");
    }

    const [{ data: enrollment, error: enrollmentError }, { data: reviews, error: reviewsError }] =
      await Promise.all([
        createAdminSupabaseClient()
          .from("account_enrollment")
          .select("vendor_evidence")
          .eq("user_id", vendor.user_id)
          .maybeSingle(),
        supabase
          .from("vendor_review_actions")
          .select("action, remarks, created_at")
          .eq("vendor_id", vendorId)
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
    if (enrollmentError || reviewsError) {
      throw new AppError("Failed to retrieve vendor review details.", 500, "INTERNAL_ERROR");
    }
    if (typeof enrollment?.vendor_evidence !== "string") {
      throw new AppError("Vendor registration evidence not found.", 404, "NOT_FOUND");
    }

    const evidence = decryptVendorEvidence(enrollment.vendor_evidence);
    return apiOk({
      vendor: {
        ...vendor,
        business_registration_number: evidence.businessRegistrationNumber,
        masked_nic_number: evidence.maskedNicNumber,
        identity_document_available: Boolean(evidence.document),
      },
      reviewHistory: reviews ?? [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}
