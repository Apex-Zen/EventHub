import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

interface PackageItemInput {
  vendorId: string;
  serviceId?: string;
  quantity?: number;
  agreedPrice?: number;
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);
    if (user.account_status !== "active") {
      throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    }

    const body = await parseJsonBody(request);
    const supabase = await createServerSupabaseClient();
    const isManager = user.roles.includes("event_manager");

    // New flow from /client/events/[eventId]/package: { eventId, items[], message? }
    if (body.eventId !== undefined && Array.isArray(body.items)) {
      const eventId = requireUuid(body.eventId, "eventId");
      const rawItems = body.items as PackageItemInput[];
      if (rawItems.length === 0 || rawItems.length > 100) {
        throw new AppError(
          "Include between 1 and 100 vendor items.",
          400,
          "VALIDATION_ERROR",
        );
      }
      if (
        rawItems.some(
          (item) =>
            typeof item !== "object" ||
            item === null ||
            Array.isArray(item),
        )
      ) {
        throw new AppError("Invalid vendor item.", 400, "VALIDATION_ERROR");
      }

      const { data: eventRow, error: eventError } = await supabase
        .from("events")
        .select("event_id, client_id, event_name")
        .eq("event_id", eventId)
        .maybeSingle();

      if (eventError) {
        throw new AppError("Failed to validate event.", 500, "INTERNAL_ERROR");
      }
      if (!eventRow) {
        throw new AppError("Event not found.", 404, "NOT_FOUND");
      }
      if (!isManager && eventRow.client_id !== user.client_id) {
        throw new AppError(
          "You do not have permission to create a package request for this event.",
          403,
          "FORBIDDEN",
        );
      }

      const parsedItems = rawItems.map((item) => {
        const vendorId = requireUuid(item.vendorId, "items.vendorId");
        const quantity =
          item.quantity === undefined ? 1 : Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new AppError(
            "items.quantity must be a positive integer.",
            400,
            "VALIDATION_ERROR",
          );
        }
        const agreedPrice =
          item.agreedPrice === undefined ? 0 : Number(item.agreedPrice);
        if (!Number.isFinite(agreedPrice) || agreedPrice < 0) {
          throw new AppError(
            "items.agreedPrice must be a non-negative number.",
            400,
            "VALIDATION_ERROR",
          );
        }
        return {
          vendorId,
          serviceId:
            item.serviceId !== undefined
              ? requireUuid(item.serviceId, "items.serviceId")
              : null,
          quantity,
          agreedPrice,
        };
      });

      const resolvedItems: Array<{
        vendor_id: string;
        service_id: string;
        quantity: number;
        agreed_price: number;
      }> = [];

      for (const item of parsedItems) {
        let resolvedServiceId: string;
        if (item.serviceId) {
          resolvedServiceId = item.serviceId;
        } else {
          const { data: svc, error: serviceError } = await supabase
            .from("vendor_services")
            .select("service_id")
            .eq("vendor_id", item.vendorId)
            .eq("is_active", true)
            .limit(1)
            .maybeSingle();
          if (serviceError) {
            throw new AppError(
              "Failed to validate vendor service.",
              500,
              "INTERNAL_ERROR",
            );
          }
          if (!svc?.service_id) {
            throw new AppError(
              "Selected vendor does not have an active service.",
              400,
              "VALIDATION_ERROR",
            );
          }
          resolvedServiceId = svc.service_id;
        }
        resolvedItems.push({
          vendor_id: item.vendorId,
          service_id: resolvedServiceId,
          quantity: item.quantity,
          agreed_price: item.agreedPrice,
        });
      }

      const { data: submission, error: submissionError } = await supabase.rpc(
        "client_submit_package_request",
        {
          p_event_id: eventId,
          p_vendor_ids: resolvedItems.map((item) => item.vendor_id),
          p_service_ids: resolvedItems.map((item) => item.service_id),
          p_quantities: resolvedItems.map((item) => item.quantity),
          p_prices: resolvedItems.map((item) => item.agreed_price),
        },
      );

      if (submissionError) {
        if (submissionError.code === "42501") {
          throw new AppError("You do not have permission to submit this package.", 403, "FORBIDDEN");
        }
        if (submissionError.code === "22023") {
          throw new AppError("One or more selected vendor items are invalid.", 400, "VALIDATION_ERROR");
        }
        if (submissionError.code === "PT404") {
          throw new AppError("Event not found.", 404, "NOT_FOUND");
        }
        if (submissionError.code === "PT409") {
          throw new AppError("This event is no longer accepting package requests.", 409, "CONFLICT");
        }
        throw new AppError("Failed to submit package request.", 500, "INTERNAL_ERROR");
      }

      if (
        typeof submission !== "object" ||
        submission === null ||
        !("package" in submission) ||
        !("packageRequests" in submission) ||
        !("responseDeadline" in submission)
      ) {
        throw new AppError("Could not confirm package submission.", 500, "INTERNAL_ERROR");
      }
      return apiOk(submission, 201);
    }

    // Backward-compatible flow: { packageId, vendorId }
    const packageId = requireUuid(body.packageId, "packageId");
    const vendorId = requireUuid(body.vendorId, "vendorId");

    const { data: pkg, error: pkgError } = await supabase
      .from("packages")
      .select("package_id, event_id, package_status, events(client_id)")
      .eq("package_id", packageId)
      .maybeSingle();

    if (pkgError) {
      throw new AppError("Failed to validate package.", 500, "INTERNAL_ERROR");
    }
    if (!pkg) {
      throw new AppError("Package not found.", 404, "NOT_FOUND");
    }
    if (pkg.package_status !== "pending_review") {
      throw new AppError(
        "Additional vendors can only be added before Manager approval.",
        409,
        "CONFLICT",
      );
    }

    const eventRef = pkg.events as
      | { client_id?: string }
      | Array<{ client_id?: string }>
      | null;
    const ownerClientId = Array.isArray(eventRef)
      ? eventRef[0]?.client_id
      : eventRef?.client_id;

    if (!isManager && ownerClientId !== user.client_id) {
      throw new AppError(
        "You do not have permission to create a request for this package.",
        403,
        "FORBIDDEN",
      );
    }

    const { data: createdRequest, error: insertError } = await supabase.rpc(
      "client_add_package_request",
      { p_package_id: packageId, p_vendor_id: vendorId },
    );
    if (insertError) {
      if (insertError.code === "42501") {
        throw new AppError("You do not have permission to add this vendor.", 403, "FORBIDDEN");
      }
      if (insertError.code === "22023") {
        throw new AppError("The vendor must be included in the package.", 400, "VALIDATION_ERROR");
      }
      if (insertError.code === "PT404") {
        throw new AppError("Package or vendor not found.", 404, "NOT_FOUND");
      }
      if (insertError.code === "PT409") {
        throw new AppError("The package request is no longer editable.", 409, "CONFLICT");
      }
      throw new AppError("Failed to create package request.", 500, "INTERNAL_ERROR");
    }

    return apiOk({ packageRequest: createdRequest }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
