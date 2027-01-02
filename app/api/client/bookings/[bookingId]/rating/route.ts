import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  optionalString,
  parseJsonBody,
  requireUuid,
} from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  context: { params: Promise<{ bookingId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client"]);

    if (!user.client_id) {
      throw new AppError("Client profile not found.", 404, "NOT_FOUND");
    }

    const { bookingId: rawBookingId } = await context.params;
    const bookingId = requireUuid(rawBookingId, "bookingId");

    const body = await parseJsonBody(request);
    const vendorId = requireUuid(body.vendorId, "vendorId");
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      throw new AppError(
        "rating must be an integer between 1 and 5.",
        400,
        "VALIDATION_ERROR",
      );
    }
    const comment = optionalString(body.comment, "comment", 2000) ?? null;

    const supabase = await createServerSupabaseClient();
    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select("booking_id, client_id, booking_status")
      .eq("booking_id", bookingId)
      .maybeSingle();

    if (bookingError) {
      throw new AppError("Failed to validate booking.", 500, "INTERNAL_ERROR");
    }
    if (!booking) {
      throw new AppError("Booking not found.", 404, "NOT_FOUND");
    }
    if (booking.client_id !== user.client_id) {
      throw new AppError(
        "You can only review vendors for your own bookings.",
        403,
        "FORBIDDEN",
      );
    }
    if (booking.booking_status !== "completed") {
      throw new AppError(
        "Vendor ratings can only be submitted after a booking is completed.",
        409,
        "CONFLICT",
      );
    }

    const { data: review, error: insertError } = await supabase
      .from("reviews")
      .insert({
        booking_id: bookingId,
        vendor_id: vendorId,
        client_id: user.client_id,
        rating,
        comment,
      })
      .select(
        "review_id, booking_id, vendor_id, client_id, rating, comment, created_at",
      )
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        throw new AppError(
          "You have already reviewed this vendor for this booking.",
          409,
          "CONFLICT",
        );
      }
      throw new AppError("Failed to submit review.", 500, "INTERNAL_ERROR");
    }

    return apiOk({ review }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
