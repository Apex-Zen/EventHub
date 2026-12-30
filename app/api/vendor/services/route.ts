import { QUERY_PAGE_SIZE } from "@/lib/vendor-limits";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseService, requireActiveVendorId } from "./validation";

type VendorService = {
  service_id: string;
  service_name: string;
  duration: string | null;
  base_price: number;
  is_active: boolean;
};

export async function GET(request: Request) {
  try {
    const vendorId = await requireActiveVendorId(request);
    const supabase = await createServerSupabaseClient();
    const services = new Map<string, VendorService>();
    let total: number | null = null;

    do {
      // RLS also allows reading other vendors' active listings.
      const offset = services.size;
      const { data, count, error } = await supabase
        .from("vendor_services")
        .select("service_id, service_name, duration, base_price, is_active", {
          count: "exact",
        })
        .eq("vendor_id", vendorId)
        .eq("is_active", true)
        .order("service_name", { ascending: true })
        .order("service_id", { ascending: true })
        .range(offset, offset + QUERY_PAGE_SIZE - 1);

      if (error || !data || count === null || !Number.isSafeInteger(count)) {
        throw new AppError("Failed to retrieve vendor services.", 500, "INTERNAL_ERROR");
      }
      total ??= count;
      for (const { service_id, service_name, duration, base_price, is_active } of data) {
        services.set(service_id, { service_id, service_name, duration, base_price, is_active });
      }

      // A capped page can be short. Reject repeated rows, stalled reads or count drift.
      if (
        count !== total ||
        services.size > total ||
        services.size !== offset + data.length ||
        (services.size < total && data.length === 0)
      ) {
        throw new AppError("Incomplete vendor service list.", 500, "INTERNAL_ERROR");
      }
    } while (services.size < total);

    return apiOk({ services: Array.from(services.values()) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const vendorId = await requireActiveVendorId(request);
    const input = await parseService(request);
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("vendor_services")
      .insert({
        vendor_id: vendorId,
        service_name: input.service_name,
        duration: input.duration,
        base_price: input.base_price,
      })
      .select("service_id, service_name, duration, base_price, is_active")
      .single();

    // The partial unique index also handles simultaneous creation requests.
    switch (error?.code) {
      case "23505":
        throw new AppError("An active service with this name already exists.", 409, "CONFLICT");
      case "42501":
        throw new AppError("Service creation denied.", 403, "FORBIDDEN");
      case "23503":
        throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
      case "23502":
      case "23514":
      case "22001":
      case "22003":
        throw new AppError("Invalid service details.", 400, "VALIDATION_ERROR");
    }
    if (
      error || !data?.service_id || data.is_active !== true ||
      data.service_name !== input.service_name || data.duration !== input.duration ||
      data.base_price !== input.base_price
    ) {
      throw new AppError("Failed to confirm service creation.", 500, "INTERNAL_ERROR");
    }
    const { service_id, service_name, duration, base_price, is_active } = data;
    return apiOk({ service: { service_id, service_name, duration, base_price, is_active } }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
