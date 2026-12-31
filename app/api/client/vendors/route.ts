import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parsePagination } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { searchParams } = new URL(request.url);
    const { page, limit, offset } = parsePagination(searchParams);
    const district = searchParams.get("district")?.trim() || null;
    const eventDate = searchParams.get("date")?.trim() || null;
    const categoryId = searchParams.get("categoryId")?.trim() || null;
    const rawBudget = searchParams.get("budget");
    const maxBudget =
      rawBudget !== null && rawBudget.trim() !== "" ? Number(rawBudget) : null;

    if (eventDate && !DATE_RE.test(eventDate)) {
      throw new AppError(
        "date must be in YYYY-MM-DD format.",
        400,
        "VALIDATION_ERROR",
      );
    }
    if (maxBudget !== null && (!Number.isFinite(maxBudget) || maxBudget < 0)) {
      throw new AppError(
        "budget must be a non-negative number.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const admin = createAdminSupabaseClient();

    // Exclude vendors explicitly marked booked/unavailable on eventDate.
    let unavailableVendorIds: string[] = [];
    if (eventDate) {
      const { data: unavailRows } = await admin
        .from("vendor_availability")
        .select("vendor_id")
        .eq("available_date", eventDate)
        .in("availability_status", ["booked", "unavailable", "reserved"]);
      unavailableVendorIds = (unavailRows ?? []).map((r) => r.vendor_id);
    }

    const verifiedOnly = searchParams.get("verifiedOnly") === "true";
    let query = admin
      .from("vendors")
      .select(
        "vendor_id, category_id, business_name, description, district, verification_status, service_categories(category_name), vendor_services(service_id, service_name, base_price, is_active)",
        { count: "exact" },
      )
      .order("business_name", { ascending: true })
      .range(offset, offset + limit - 1);

    if (verifiedOnly) {
      query = query.eq("verification_status", "verified");
    } else {
      query = query.not("verification_status", "in", "(rejected,blacklisted)");
    }

    if (district) {
      query = query.ilike("district", district);
    }
    if (categoryId) {
      query = query.eq("category_id", categoryId);
    }
    if (unavailableVendorIds.length > 0) {
      query = query.not(
        "vendor_id",
        "in",
        `(${unavailableVendorIds.join(",")})`,
      );
    }

    const { data, count, error } = await query;
    if (error) {
      console.error("[GET /api/client/vendors] query error:", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      throw new AppError(
        `Failed to fetch vendors (${error.code}: ${error.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    const vendors = (data ?? []).filter((vendor) => {
      if (maxBudget === null) return true;
      const services = Array.isArray(vendor.vendor_services)
        ? vendor.vendor_services
        : [];
      const activePrices = services
        .filter((s) => s.is_active)
        .map((s) => Number(s.base_price));
      if (activePrices.length === 0) return true;
      return Math.min(...activePrices) <= maxBudget;
    });

    return apiOk({
      vendors,
      pagination: {
        page,
        limit,
        total: count ?? vendors.length,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
