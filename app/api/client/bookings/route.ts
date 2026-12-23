import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parsePagination } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { searchParams } = new URL(request.url);
    const { page, limit, offset } = parsePagination(searchParams);
    const statusParam = searchParams.get("status")?.trim().toLowerCase() ?? null;

    const isManager = user.roles.includes("event_manager");
    if (!isManager && !user.client_id) {
      throw new AppError("Client profile not found.", 404, "NOT_FOUND");
    }

    const supabase = await createServerSupabaseClient();

    let query = supabase
      .from("bookings")
      .select(
        "booking_id, package_id, client_id, booking_number, booking_status, confirmed_at, packages(event_id, package_name, total_amount, package_status)",
        { count: "exact" },
      )
      .order("confirmed_at", { ascending: false, nullsFirst: false })
      .range(offset, offset + limit - 1);

    if (!isManager && user.client_id) {
      query = query.eq("client_id", user.client_id);
    }

    if (statusParam) {
      switch (statusParam) {
        case "waiting_for_vendor":
          query = query.eq("booking_status", "pending");
          break;
        case "upcoming":
          query = query.in("booking_status", ["confirmed", "in_progress"]);
          break;
        case "past":
          query = query.eq("booking_status", "completed");
          break;
        case "cancelled":
          query = query.eq("booking_status", "cancelled");
          break;
        case "expired":
          query = query.eq("booking_status", "cancelled");
          break;
        default:
          throw new AppError("Invalid status filter.", 400, "VALIDATION_ERROR");
      }
    }

    const { data, count, error } = await query;
    if (error) {
      throw new AppError("Failed to retrieve bookings.", 500, "INTERNAL_ERROR");
    }

    return apiOk({
      bookings: data ?? [],
      pagination: {
        page,
        limit,
        total: count ?? 0,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
