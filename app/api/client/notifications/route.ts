import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

    const supabase = await createServerSupabaseClient();

    let query = supabase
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
      supabase
        .from("notifications")
        .select("notification_id", { count: "exact", head: true })
        .eq("user_id", user.user_id)
        .eq("is_read", false),
    ]);

    if (listRes.error || unreadRes.error) {
      throw new AppError(
        "Failed to load notifications.",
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
