import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const PAGE_SIZE = 100;

type VendorService = {
  service_id: string;
  service_name: string;
  duration: string | null;
  base_price: number;
  is_active: boolean;
};

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, "vendor");

    if (user.account_status !== "active") {
      throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    }
    if (!user.vendor_id) {
      throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
    }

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
        .eq("vendor_id", user.vendor_id)
        .eq("is_active", true)
        .order("service_name", { ascending: true })
        .order("service_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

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
