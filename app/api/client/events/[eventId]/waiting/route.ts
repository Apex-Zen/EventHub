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
    if (user.account_status !== "active") {
      throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    }

    const { eventId: rawEventId } = await context.params;
    const eventId = requireUuid(rawEventId, "eventId").toLowerCase();
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("client_package_status", {
      p_event_id: eventId,
    });

    if (error) {
      if (error.code === "42501") {
        throw new AppError("You do not have permission to view this package.", 403, "FORBIDDEN");
      }
      if (error.code === "22023") {
        throw new AppError("Invalid event.", 400, "VALIDATION_ERROR");
      }
      if (error.code === "PT404") {
        throw new AppError("Event not found.", 404, "NOT_FOUND");
      }
      throw new AppError("Failed to retrieve package status.", 500, "INTERNAL_ERROR");
    }
    if (
      typeof data !== "object" ||
      data === null ||
      Array.isArray(data) ||
      !("event" in data) ||
      !("package" in data) ||
      !("requests" in data) ||
      !("review_history" in data)
    ) {
      throw new AppError("Could not confirm package status.", 500, "INTERNAL_ERROR");
    }

    const response = apiOk(data);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
