import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function PATCH() {
  try {
    const user = await requireAuth();
    const supabase = await createServerSupabaseClient();

    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.user_id)
      .eq("is_read", false);

    if (error) {
      throw new AppError(
        "Failed to mark all notifications as read.",
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ updated: true, unreadCount: 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
