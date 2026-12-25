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
    const vendorId = await requireActiveVendorId();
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
