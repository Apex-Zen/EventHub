import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const body = await parseJsonBody(request);
    const packageId = requireUuid(body.packageId, "packageId");
    const vendorId = requireUuid(body.vendorId, "vendorId");

    const supabase = await createServerSupabaseClient();

    // Verify package exists and belongs to the authenticated client (unless event_manager).
    const { data: pkg, error: pkgError } = await supabase
      .from("packages")
      .select("package_id, event_id, events(client_id)")
      .eq("package_id", packageId)
      .maybeSingle();

    if (pkgError) {
      throw new AppError("Failed to validate package.", 500, "INTERNAL_ERROR");
    }
    if (!pkg) {
      throw new AppError("Package not found.", 404, "NOT_FOUND");
    }

    const eventRef = pkg.events as { client_id?: string } | Array<{ client_id?: string }> | null;
    const ownerClientId = Array.isArray(eventRef)
      ? eventRef[0]?.client_id
      : eventRef?.client_id;

    const isManager = user.roles.includes("event_manager");
    if (!isManager && ownerClientId !== user.client_id) {
      throw new AppError(
        "You do not have permission to create a request for this package.",
        403,
        "FORBIDDEN",
      );
    }

    // Server-computed 48-hour vendor response deadline (never trust client timestamp).
    const responseDeadline = new Date(
      Date.now() + FORTY_EIGHT_HOURS_MS,
    ).toISOString();

    const { data: createdRequest, error: insertError } = await supabase
      .from("package_requests")
      .insert({
        package_id: packageId,
        vendor_id: vendorId,
        request_status: "pending",
        response_deadline: responseDeadline,
      })
      .select(
        "request_id, package_id, vendor_id, request_status, response_deadline, responded_at",
      )
      .single();

    if (insertError || !createdRequest) {
      throw new AppError(
        "Failed to create package request.",
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ packageRequest: createdRequest }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
