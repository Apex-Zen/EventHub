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
      .select("booking_id, package_id, client_id, booking_number, booking_status")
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
        "You do not have permission to view payments for this booking.",
        403,
        "FORBIDDEN",
      );
    }

    const { data: dues, error: duesError } = await supabase
      .from("payment_dues")
      .select("due_id, due_type, amount, due_date, due_status")
      .eq("package_id", booking.package_id)
      .order("due_date", { ascending: true });

    if (duesError) {
      throw new AppError(
        "Failed to retrieve payment dues.",
        500,
        "INTERNAL_ERROR",
      );
    }

    const dueIds = (dues ?? []).map((d) => d.due_id);
    let payments: Array<{
      payment_id: string;
      due_id: string;
      amount: number;
      currency: string;
      payment_status: string;
      paid_at: string | null;
    }> = [];
    let receipts: Array<{
      receipt_id: string;
      payment_id: string;
      receipt_number: string;
      receipt_url: string | null;
      issued_at: string;
    }> = [];

    if (dueIds.length > 0) {
      const { data: paymentRows } = await supabase
        .from("payments")
        .select("payment_id, due_id, amount, currency, payment_status, paid_at")
        .in("due_id", dueIds);
      payments = paymentRows ?? [];

      const paymentIds = payments.map((p) => p.payment_id);
      if (paymentIds.length > 0) {
        const { data: receiptRows } = await supabase
          .from("receipts")
          .select("receipt_id, payment_id, receipt_number, receipt_url, issued_at")
          .in("payment_id", paymentIds);
        receipts = receiptRows ?? [];
      }
    }

    const depositDue = (dues ?? []).find((d) => d.due_type === "deposit_20") ?? null;
    const balanceDue = (dues ?? []).find((d) => d.due_type === "balance_80") ?? null;

    return apiOk({
      bookingId: booking.booking_id,
      bookingNumber: booking.booking_number,
      stages: {
        deposit20: depositDue,
        balance80: balanceDue,
      },
      allDues: dues ?? [],
      payments,
      receipts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
