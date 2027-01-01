import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { handleApiError } from "@/lib/server/response";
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
      .select("user_id")
      .eq("vendor_id", vendorId)
      .maybeSingle();
    if (vendorError) {
      throw new AppError("Failed to retrieve vendor evidence.", 500, "INTERNAL_ERROR");
    }
    if (!vendor) {
      throw new AppError("Vendor registration not found.", 404, "NOT_FOUND");
    }

    const { data: enrollment, error: enrollmentError } =
      await createAdminSupabaseClient()
        .from("account_enrollment")
        .select("vendor_evidence")
        .eq("user_id", vendor.user_id)
        .maybeSingle();
    if (enrollmentError) {
      throw new AppError("Failed to retrieve vendor evidence.", 500, "INTERNAL_ERROR");
    }
    if (typeof enrollment?.vendor_evidence !== "string") {
      throw new AppError("Vendor evidence not found.", 404, "NOT_FOUND");
    }

    const document = decryptVendorEvidence(enrollment.vendor_evidence).document;
    if (!document) {
      throw new AppError("Vendor identity document not found.", 404, "NOT_FOUND");
    }

    return new Response(new Uint8Array(document.bytes), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'inline; filename="vendor-registration-evidence"',
        "Content-Type": document.contentType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
