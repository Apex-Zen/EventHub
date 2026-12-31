import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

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

    const body = await parseJsonBody(request);
    const supabase = createAdminSupabaseClient();
    const isManager = user.roles.includes("event_manager");
    const responseDeadline = new Date(
      Date.now() + FORTY_EIGHT_HOURS_MS,
    ).toISOString();

    // New flow from /client/events/[eventId]/package: { eventId, items[], message? }
    if (body.eventId !== undefined && Array.isArray(body.items)) {
      const eventId = requireUuid(body.eventId, "eventId");
      const rawItems = body.items as PackageItemInput[];
      if (rawItems.length === 0) {
        throw new AppError(
          "At least one vendor item is required.",
          400,
          "VALIDATION_ERROR",
        );
      }

      const { data: eventRow, error: eventError } = await supabase
        .from("events")
        .select("event_id, client_id, event_name")
        .eq("event_id", eventId)
        .maybeSingle();

      if (eventError) {
        console.error("[POST /api/client/package-requests] event error:", {
          code: eventError.code,
          message: eventError.message,
          details: eventError.details,
          hint: eventError.hint,
        });
        throw new AppError(
          `Failed to validate event (${eventError.code}: ${eventError.message}).`,
          500,
          "INTERNAL_ERROR",
        );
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

      const totalAmount = parsedItems.reduce(
        (sum, item) => sum + item.agreedPrice * item.quantity,
        0,
      );

      const { data: pkg, error: pkgInsertError } = await supabase
        .from("packages")
        .insert({
          event_id: eventId,
          created_by: user.user_id,
          package_name: `${eventRow.event_name} Package`,
          total_amount: totalAmount,
          package_status: "pending_review",
        })
        .select("package_id, event_id, package_name, total_amount, package_status, created_at")
        .single();

      if (pkgInsertError || !pkg) {
        throw new AppError("Failed to create package.", 500, "INTERNAL_ERROR");
      }

      // Resolve service_id when omitted (use first active service for vendor).
      const resolvedItems: Array<{
        package_id: string;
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
          const { data: svc } = await supabase
            .from("vendor_services")
            .select("service_id")
            .eq("vendor_id", item.vendorId)
            .eq("is_active", true)
            .limit(1)
            .maybeSingle();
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
          package_id: pkg.package_id,
          vendor_id: item.vendorId,
          service_id: resolvedServiceId,
          quantity: item.quantity,
          agreed_price: item.agreedPrice,
        });
      }

      const { error: itemsError } = await supabase
        .from("package_items")
        .insert(resolvedItems);

      if (itemsError) {
        throw new AppError(
          "Failed to create package items.",
          500,
          "INTERNAL_ERROR",
        );
      }

      const uniqueVendorIds = Array.from(
        new Set(resolvedItems.map((i) => i.vendor_id)),
      );
      const { data: createdRequests, error: reqError } = await supabase
        .from("package_requests")
        .insert(
          uniqueVendorIds.map((vendorId) => ({
            package_id: pkg.package_id,
            vendor_id: vendorId,
            request_status: "pending",
            response_deadline: responseDeadline,
          })),
        )
        .select(
          "request_id, package_id, vendor_id, request_status, response_deadline, responded_at",
        );

      if (reqError) {
        throw new AppError(
          "Failed to create package requests.",
          500,
          "INTERNAL_ERROR",
        );
      }

      // If client included an optional message, deliver it to each vendor's conversation.
      const optionalMessage =
        typeof body.message === "string" ? body.message.trim() : "";
      if (optionalMessage) {
        const { data: vendorRows } = await supabase
          .from("vendors")
          .select("vendor_id, user_id")
          .in("vendor_id", uniqueVendorIds);

        const { data: myConvs } = await supabase
          .from("conversation_participants")
          .select("conversation_id")
          .eq("user_id", user.user_id);
        const myConvIds = (myConvs ?? []).map((c) => c.conversation_id);

        for (const v of vendorRows ?? []) {
          if (!v.user_id) continue;
          try {
            let convId: string | null = null;
            if (myConvIds.length > 0) {
              const { data: shared } = await supabase
                .from("conversation_participants")
                .select("conversation_id")
                .eq("user_id", v.user_id)
                .in("conversation_id", myConvIds)
                .limit(1)
                .maybeSingle();
              convId = shared?.conversation_id ?? null;
            }
            if (!convId) {
              const { data: newConv } = await supabase
                .from("conversations")
                .insert({ conversation_type: "direct" })
                .select("conversation_id")
                .single();
              if (newConv?.conversation_id) {
                convId = newConv.conversation_id;
                await supabase.from("conversation_participants").insert([
                  { conversation_id: convId, user_id: user.user_id },
                  { conversation_id: convId, user_id: v.user_id },
                ]);
              }
            }
            if (convId) {
              await supabase.from("messages").insert({
                conversation_id: convId,
                sender_id: user.user_id,
                message_text: optionalMessage,
              });
            }
          } catch (msgErr) {
            console.error("[POST /api/client/package-requests] message delivery error:", msgErr);
          }
        }
      }

      return apiOk(
        {
          package: pkg,
          packageRequests: createdRequests ?? [],
          responseDeadline,
        },
        201,
      );
    }

    // Backward-compatible flow: { packageId, vendorId }
    const packageId = requireUuid(body.packageId, "packageId");
    const vendorId = requireUuid(body.vendorId, "vendorId");

    const { data: pkg, error: pkgError } = await supabase
      .from("packages")
      .select("package_id, event_id, events(client_id)")
      .eq("package_id", packageId)
      .maybeSingle();

    if (pkgError) {
      throw new AppError("Failed to validate package.", 500, "INTERNAL_ERROR");
    }
    if (!pkg) {
      throw new AppError("Package not found.", 404, "NOT_FOUND");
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

    const { data: createdRequest, error: insertError } = await supabase
      .from("package_requests")
      .insert({
        package_id: packageId,
        vendor_id: vendorId,
        request_status: "pending",
        response_deadline: responseDeadline,
      })
      .select(
        "request_id, package_id, vendor_id, request_status, response_deadline, responded_at",
      )
      .single();

    if (insertError || !createdRequest) {
      throw new AppError(
        "Failed to create package request.",
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ packageRequest: createdRequest }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
