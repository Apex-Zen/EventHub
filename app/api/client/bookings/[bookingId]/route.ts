import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ bookingId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { bookingId: rawBookingId } = await context.params;
    const bookingId = requireUuid(rawBookingId, "bookingId");

    const supabase = await createServerSupabaseClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select(
        "booking_id, package_id, client_id, booking_number, booking_status, confirmed_at, packages(package_id, event_id, package_name, total_amount, package_status)",
      )
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (bookingError) {
      throw new AppError("Failed to retrieve booking.", 500, "INTERNAL_ERROR");
    }
    if (!booking) {
      throw new AppError("Booking not found.", 404, "NOT_FOUND");
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && booking.client_id !== user.client_id) {
      throw new AppError(
        "You do not have permission to access this booking.",
        403,
        "FORBIDDEN",
      );
    }

    const { data: dues } = await supabase
      .from("payment_dues")
      .select("due_id, due_type, amount, due_date, due_status")
      .eq("package_id", booking.package_id);

    const dueIds = (dues ?? []).map((d) => d.due_id);
    let receipts: Array<{
      receipt_id: string;
      payment_id: string;
      receipt_number: string;
      receipt_url: string | null;
      issued_at: string;
    }> = [];

    if (dueIds.length > 0) {
      const { data: payments } = await supabase
        .from("payments")
        .select("payment_id")
        .in("due_id", dueIds);
      const paymentIds = (payments ?? []).map((p) => p.payment_id);

      if (paymentIds.length > 0) {
        const { data: receiptRows } = await supabase
          .from("receipts")
          .select("receipt_id, payment_id, receipt_number, receipt_url, issued_at")
          .in("payment_id", paymentIds);
        receipts = receiptRows ?? [];
      }
    }

    return apiOk({
      booking,
      paymentDues: dues ?? [],
      receipts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
