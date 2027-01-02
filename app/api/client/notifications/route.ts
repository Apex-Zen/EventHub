import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const CATEGORY_TYPE_MAP: Record<string, string[]> = {
  package_responses: [
    "package_accepted",
    "package_rejected",
    "package_expired",
    "package_request",
    "package",
    "warning",
    "accepted",
    "rejected",
  ],
  package: [
    "package_accepted",
    "package_rejected",
    "package_expired",
    "package_request",
    "package",
    "warning",
    "accepted",
    "rejected",
  ],
  payments: ["payment", "payment_due", "deposit", "balance", "refund", "receipt"],
  payment: ["payment", "payment_due", "deposit", "balance", "refund", "receipt"],
  messages: ["message", "chat", "new_message"],
  message: ["message", "chat", "new_message"],
};

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const filter = searchParams.get("filter")?.trim().toLowerCase() ?? "all";

    const admin = createAdminSupabaseClient();

    let query = admin
      .from("notifications")
      .select(
        "notification_id, user_id, title, message, notification_type, is_read, created_at",
      )
      .eq("user_id", user.user_id)
      .order("created_at", { ascending: false });

    if (filter !== "all") {
      const mappedTypes = CATEGORY_TYPE_MAP[filter];
      if (!mappedTypes) {
        throw new AppError("Invalid notification filter.", 400, "VALIDATION_ERROR");
      }
      query = query.in("notification_type", mappedTypes);
    }

    const [listRes, unreadRes] = await Promise.all([
      query,
      admin
        .from("notifications")
        .select("notification_id", { count: "exact", head: true })
        .eq("user_id", user.user_id)
        .eq("is_read", false),
    ]);

    if (listRes.error || unreadRes.error) {
      const err = listRes.error ?? unreadRes.error;
      console.error("[GET /api/client/notifications] query error:", {
        code: err?.code,
        message: err?.message,
        details: err?.details,
        hint: err?.hint,
      });
      throw new AppError(
        `Failed to load notifications (${err?.code ?? "DB_ERROR"}: ${err?.message ?? "Unknown error"}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({
      notifications: listRes.data ?? [],
      unreadCount: unreadRes.count ?? 0,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
