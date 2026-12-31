import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function POST(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { eventId: rawEventId } = await context.params;
    const eventId = requireUuid(rawEventId, "eventId");

    const admin = createAdminSupabaseClient();

    const { data: event, error: eventError } = await admin
      .from("events")
      .select("event_id, client_id, event_status")
      .eq("event_id", eventId)
      .maybeSingle();

    if (eventError) {
      console.error("[POST /api/client/events/[eventId]/cancel] event error:", {
        code: eventError.code,
        message: eventError.message,
        details: eventError.details,
        hint: eventError.hint,
      });
      throw new AppError(
        `Failed to load event (${eventError.code}: ${eventError.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    if (!event) {
      throw new AppError("Event not found.", 404, "NOT_FOUND");
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && event.client_id !== user.client_id) {
      throw new AppError(
        "You do not have permission to cancel this event.",
        403,
        "FORBIDDEN",
      );
    }

    if (
      event.event_status === "cancelled" ||
      event.event_status === "completed"
    ) {
      throw new AppError(
        `Event cannot be cancelled while in '${event.event_status}' status.`,
        409,
        "CONFLICT",
      );
    }

    const { error: updateError } = await admin
      .from("events")
      .update({ event_status: "cancelled" })
      .eq("event_id", eventId);

    if (updateError) {
      console.error("[POST /api/client/events/[eventId]/cancel] update error:", {
        code: updateError.code,
        message: updateError.message,
        details: updateError.details,
        hint: updateError.hint,
      });
      throw new AppError(
        `Failed to cancel event (${updateError.code}: ${updateError.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    // Cancel any pending package requests for this event's packages.
    const { data: pkgs } = await admin
      .from("packages")
      .select("package_id")
      .eq("event_id", eventId);

    const packageIds = (pkgs ?? []).map((p) => p.package_id);
    if (packageIds.length > 0) {
      await admin
        .from("package_requests")
        .update({ request_status: "cancelled" })
        .in("package_id", packageIds)
        .eq("request_status", "pending");
    }

    return apiOk({
      eventId,
      eventStatus: "cancelled",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
