import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseService, requireActiveVendorId } from "../validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ serviceId: string }> },
) {
  try {
    const vendorId = await requireActiveVendorId(request);
    const { serviceId } = await context.params;
    const id = requireUuid(serviceId, "serviceId").toLowerCase();
    const changes = await parseService(request, "patch");
    const supabase = await createServerSupabaseClient();

    // Apply ownership and active status at write time, even for public listings.
    const { data, error } = await supabase
      .from("vendor_services")
      .update(changes)
      .eq("service_id", id)
      .eq("vendor_id", vendorId)
      .eq("is_active", true)
      .select("service_id, service_name, duration, base_price, is_active")
      .maybeSingle();

    if (error) {
      switch (error.code) {
        case "23505":
          throw new AppError("An active service with this name already exists.", 409, "CONFLICT");
        case "42501":
          throw new AppError("Service update denied.", 403, "FORBIDDEN");
        case "23502":
        case "23514":
        case "22001":
        case "22003":
          throw new AppError("Invalid service details.", 400, "VALIDATION_ERROR");
        default:
          throw new AppError("Failed to update service.", 500, "INTERNAL_ERROR");
      }
    }
    // Do not disclose whether a nonmatching service exists.
    if (!data) {
      throw new AppError("Service not found.", 404, "NOT_FOUND");
    }
    if (data.service_id !== id || data.is_active !== true) {
      throw new AppError("Failed to confirm service update.", 500, "INTERNAL_ERROR");
    }
    const { service_id, service_name, duration, base_price, is_active } = data;
    return apiOk({ service: { service_id, service_name, duration, base_price, is_active } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ serviceId: string }> },
) {
  try {
    const vendorId = await requireActiveVendorId(request);
    const { serviceId } = await context.params;
    const id = requireUuid(serviceId, "serviceId").toLowerCase();
    const url = new URL(request.url);
    if (request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    const identifiers = [
      "vendor_id", "vendorId", "user_id", "userId", "auth_user_id", "authUserId",
      "service_id", "serviceId",
    ];
    if (identifiers.some((key) => url.searchParams.has(key))) {
      throw new AppError("Use only the service ID in the path.", 400, "VALIDATION_ERROR");
    }
    if (request.body && (await request.arrayBuffer()).byteLength > 0) {
      throw new AppError("DELETE does not accept a request body.", 400, "BAD_REQUEST");
    }

    // Keep historical references intact and check ownership at write time.
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("vendor_services")
      .update({ is_active: false })
      .eq("service_id", id)
      .eq("vendor_id", vendorId)
      .eq("is_active", true)
      .select("service_id, service_name, duration, base_price, is_active")
      .maybeSingle();

    if (error?.code === "42501") {
      throw new AppError("Service deactivation denied.", 403, "FORBIDDEN");
    }
    if (error) {
      throw new AppError("Failed to deactivate service.", 500, "INTERNAL_ERROR");
    }
    if (!data) {
      throw new AppError("Service not found.", 404, "NOT_FOUND");
    }
    if (data.service_id !== id || data.is_active !== false) {
      throw new AppError("Failed to confirm service deactivation.", 500, "INTERNAL_ERROR");
    }
    const { service_id, service_name, duration, base_price, is_active } = data;
    return apiOk({ service: { service_id, service_name, duration, base_price, is_active } });
  } catch (error) {
    return handleApiError(error);
  }
}
