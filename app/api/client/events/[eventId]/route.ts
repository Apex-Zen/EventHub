import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { eventId: rawEventId } = await context.params;
    const eventId = requireUuid(rawEventId, "eventId");

    const supabase = await createServerSupabaseClient();
    const { data: event, error: eventError } = await supabase
      .from("events")
      .select(
        "event_id, client_id, event_name, event_type, event_visibility, event_date, start_time, end_time, district, venue, expected_attendees, total_budget, event_status, created_at",
      )
      .eq("event_id", eventId)
      .maybeSingle();

    if (eventError) {
      throw new AppError("Failed to retrieve event.", 500, "INTERNAL_ERROR");
    }
    if (!event) {
      throw new AppError("Event not found.", 404, "NOT_FOUND");
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && event.client_id !== user.client_id) {
      throw new AppError(
        "You do not have permission to access this event.",
        403,
        "FORBIDDEN",
      );
    }

    const [tiersRes, packagesRes] = await Promise.all([
      supabase
        .from("ticket_tiers")
        .select(
          "tier_id, tier_name, description, price, capacity, sold_count, is_active",
        )
        .eq("event_id", eventId),
      supabase
        .from("packages")
        .select("package_id, package_name, total_amount, package_status, created_at")
        .eq("event_id", eventId),
    ]);

    return apiOk({
      event,
      ticketTiers: tiersRes.data ?? [],
      packages: packagesRes.data ?? [],
    });
  } catch (error) {
    return handleApiError(error);
  }
}
