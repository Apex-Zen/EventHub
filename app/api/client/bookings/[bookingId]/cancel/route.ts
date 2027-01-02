import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  parseJsonBody,
  requireNonEmptyString,
  requireUuid,
} from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ bookingId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { bookingId: rawBookingId } = await context.params;
    const bookingId = requireUuid(rawBookingId, "bookingId");

    const body = await parseJsonBody(request);
    const reason = requireNonEmptyString(body.reason, "reason", 1000);

    const supabase = await createServerSupabaseClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("booking_id, package_id, client_id, booking_status")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (bookingError) {
      throw new AppError("Failed to load booking.", 500, "INTERNAL_ERROR");
    }
    if (!booking) {
      throw new AppError("Booking not found.", 404, "NOT_FOUND");
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && booking.client_id !== user.client_id) {
      throw new AppError(
        "You do not have permission to cancel this booking.",
        403,
        "FORBIDDEN",
      );
    }

    if (
      booking.booking_status === "cancelled" ||
      booking.booking_status === "completed"
    ) {
      throw new AppError(
        `Booking cannot be cancelled while in '${booking.booking_status}' status.`,
        409,
        "CONFLICT",
      );
    }

    const { error: updateError } = await supabase
      .from("bookings")
      .update({ booking_status: "cancelled" })
      .eq("booking_id", bookingId);

    if (updateError) {
      throw new AppError("Failed to cancel booking.", 500, "INTERNAL_ERROR");
    }

    // Create a refund REQUEST record if a succeeded/held payment exists.
    // Never triggers a direct bank transfer; approval & payout remain separate.
    let refundRequest = null;
    const { data: dues } = await supabase
      .from("payment_dues")
      .select("due_id")
      .eq("package_id", booking.package_id);

    const dueIds = (dues ?? []).map((d) => d.due_id);
    if (dueIds.length > 0) {
      const { data: latestPayment } = await supabase
        .from("payments")
        .select("payment_id, amount")
        .in("due_id", dueIds)
        .in("payment_status", ["succeeded", "held"])
        .eq("payer_user_id", user.user_id)
        .order("paid_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (latestPayment) {
        const { data: createdRefund } = await supabase
          .from("refunds")
          .insert({
            payment_id: latestPayment.payment_id,
            requested_by: user.user_id,
            amount: latestPayment.amount,
            reason,
            refund_status: "requested",
          })
          .select("refund_id, payment_id, amount, reason, refund_status")
          .single();
        refundRequest = createdRefund ?? null;
      }
    }

    return apiOk({
      bookingId,
      bookingStatus: "cancelled",
      reason,
      refundRequest,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
