import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function PATCH(
  _request: Request,
  context: { params: Promise<{ notificationId: string }> },
) {
  try {
    const user = await requireAuth();
    const { notificationId: rawId } = await context.params;
    const notificationId = requireUuid(rawId, "notificationId");

    const supabase = await createServerSupabaseClient();
    const { data: existing, error: fetchError } = await supabase
      .from("notifications")
      .select("notification_id, user_id")
      .eq("notification_id", notificationId)
      .maybeSingle();

    if (fetchError) {
      throw new AppError("Failed to load notification.", 500, "INTERNAL_ERROR");
    }
    if (!existing) {
      throw new AppError("Notification not found.", 404, "NOT_FOUND");
    }
    if (existing.user_id !== user.user_id) {
      throw new AppError(
        "You do not have permission to update this notification.",
        403,
        "FORBIDDEN",
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("notification_id", notificationId)
      .eq("user_id", user.user_id)
      .select("notification_id, is_read")
      .single();

    if (updateError || !updated) {
      throw new AppError(
        "Failed to mark notification as read.",
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ notification: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
