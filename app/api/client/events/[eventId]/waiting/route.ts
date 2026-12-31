import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { eventId: rawEventId } = await context.params;
    const eventId = requireUuid(rawEventId, "eventId");

    const supabase = createAdminSupabaseClient();
    const { data: event, error: eventError } = await supabase
      .from("events")
      .select(
        "event_id, client_id, event_name, event_type, event_date, district, expected_attendees, total_budget, event_status",
      )
      .eq("event_id", eventId)
      .maybeSingle();

    if (eventError) {
      console.error("[GET /api/client/events/[eventId]/waiting] event error:", {
        code: eventError.code,
        message: eventError.message,
        details: eventError.details,
        hint: eventError.hint,
      });
      throw new AppError(
        `Failed to retrieve event (${eventError.code}: ${eventError.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }
    if (!event) {
      throw new AppError("Event not found.", 404, "NOT_FOUND");
    }

    const isManager = user.roles.includes("event_manager");
    if (!isManager && event.client_id !== user.client_id) {
      throw new AppError(
        "You do not have permission to access this event.",
        403,
        "FORBIDDEN",
      );
    }

    const { data: latestPackage } = await supabase
      .from("packages")
      .select("package_id, package_name, total_amount, package_status, created_at")
      .eq("event_id", eventId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!latestPackage) {
      return apiOk({
        event,
        sentAt: null,
        responseDeadline: null,
        vendors: [],
        acceptedTotal: 0,
        deposit20: 0,
      });
    }

    const [requestsRes, itemsRes] = await Promise.all([
      supabase
        .from("package_requests")
        .select(
          "request_id, vendor_id, request_status, response_deadline, responded_at, vendors(business_name, service_categories(category_name))",
        )
        .eq("package_id", latestPackage.package_id),
      supabase
        .from("package_items")
        .select("vendor_id, quantity, agreed_price")
        .eq("package_id", latestPackage.package_id),
    ]);

    if (requestsRes.error || itemsRes.error) {
      console.error("[GET /api/client/events/[eventId]/waiting] query error:", {
        requestsError: requestsRes.error,
        itemsError: itemsRes.error,
      });
    }

    console.info("[GET /api/client/events/[eventId]/waiting]", {
      eventId,
      packageId: latestPackage.package_id,
      requestCount: requestsRes.data?.length ?? 0,
    });

    const itemsByVendor = new Map<string, number>();
    for (const item of itemsRes.data ?? []) {
      const prev = itemsByVendor.get(item.vendor_id) ?? 0;
      itemsByVendor.set(
        item.vendor_id,
        prev + Number(item.agreed_price) * Number(item.quantity),
      );
    }

    const now = Date.now();
    let earliestDeadline: string | null = null;
    let acceptedTotal = 0;

    const vendors = (requestsRes.data ?? []).map((req) => {
      const deadlineMs = req.response_deadline
        ? new Date(req.response_deadline).getTime()
        : null;
      if (req.response_deadline) {
        if (
          !earliestDeadline ||
          new Date(req.response_deadline).getTime() <
            new Date(earliestDeadline).getTime()
        ) {
          earliestDeadline = req.response_deadline;
        }
      }

      let mappedStatus: "Waiting" | "Accepted" | "Rejected" | "Expired" =
        "Waiting";
      if (req.request_status === "accepted") {
        mappedStatus = "Accepted";
      } else if (req.request_status === "rejected") {
        mappedStatus = "Rejected";
      } else if (
        req.request_status === "expired" ||
        (req.request_status === "pending" && deadlineMs !== null && deadlineMs <= now)
      ) {
        mappedStatus = "Expired";
      }

      const priceValue = itemsByVendor.get(req.vendor_id) ?? 0;
      if (mappedStatus === "Accepted") {
        acceptedTotal += priceValue;
      }

      const vendorRef = req.vendors as
        | {
            business_name?: string;
            service_categories?:
              | { category_name?: string }
              | Array<{ category_name?: string }>
              | null;
          }
        | Array<{
            business_name?: string;
            service_categories?:
              | { category_name?: string }
              | Array<{ category_name?: string }>
              | null;
          }>
        | null;
      const vendorObj = Array.isArray(vendorRef) ? vendorRef[0] : vendorRef;
      const catRef = vendorObj?.service_categories;
      const categoryName = Array.isArray(catRef)
        ? catRef[0]?.category_name ?? "Other"
        : catRef?.category_name ?? "Other";

      return {
        id: req.vendor_id,
        requestId: req.request_id,
        name: vendorObj?.business_name ?? "Vendor",
        category: categoryName,
        priceValue,
        priceFormatted: `LKR ${priceValue.toLocaleString()}`,
        status: mappedStatus,
        image: "/vendor-images/placeholder.jpg",
      };
    });

    const deposit20 = Math.round(acceptedTotal * 0.2);
    const fallbackDeadline = latestPackage.created_at
      ? new Date(
          new Date(latestPackage.created_at).getTime() + 48 * 60 * 60 * 1000,
        ).toISOString()
      : null;

    return apiOk({
      event,
      sentAt: latestPackage.created_at,
      responseDeadline: earliestDeadline ?? fallbackDeadline,
      vendors,
      acceptedTotal,
      deposit20,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
