import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ vendorId: string }> },
) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const { vendorId: rawVendorId } = await context.params;
    const vendorId = requireUuid(rawVendorId, "vendorId");

    const admin = createAdminSupabaseClient();

    const [vendorRes, servicesRes, portfolioRes, reviewsRes] = await Promise.all([
      admin
        .from("vendors")
        .select(
          "vendor_id, user_id, category_id, business_name, description, district, verification_status, created_at, service_categories(category_name), users(full_name, profile_image)",
        )
        .eq("vendor_id", vendorId)
        .maybeSingle(),
      admin
        .from("vendor_services")
        .select("service_id, service_name, description, base_price, is_active")
        .eq("vendor_id", vendorId)
        .eq("is_active", true)
        .order("base_price", { ascending: true }),
      admin
        .from("vendor_portfolio")
        .select("portfolio_id, image_url, description")
        .eq("vendor_id", vendorId),
      admin
        .from("reviews")
        .select("review_id, rating, comment, created_at, clients(users(full_name))")
        .eq("vendor_id", vendorId)
        .order("created_at", { ascending: false }),
    ]);

    if (vendorRes.error) {
      console.error("[GET /api/client/vendors/[vendorId]] vendor error:", {
        code: vendorRes.error.code,
        message: vendorRes.error.message,
        details: vendorRes.error.details,
        hint: vendorRes.error.hint,
      });
      throw new AppError(
        `Failed to load vendor (${vendorRes.error.code}: ${vendorRes.error.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    if (!vendorRes.data) {
      throw new AppError("Vendor not found.", 404, "NOT_FOUND");
    }

    const v = vendorRes.data;
    const catRef = v.service_categories as
      | { category_name?: string }
      | Array<{ category_name?: string }>
      | null;
    const categoryName = Array.isArray(catRef)
      ? catRef[0]?.category_name ?? "Other"
      : catRef?.category_name ?? "Other";

    const userRef = v.users as
      | { full_name?: string; profile_image?: string | null }
      | Array<{ full_name?: string; profile_image?: string | null }>
      | null;
    const ownerObj = Array.isArray(userRef) ? userRef[0] : userRef;

    const reviews = (reviewsRes.data ?? []).map((r) => {
      const clientRef = r.clients as
        | { users?: { full_name?: string } | Array<{ full_name?: string }> | null }
        | Array<{ users?: { full_name?: string } | Array<{ full_name?: string }> | null }>
        | null;
      const clientObj = Array.isArray(clientRef) ? clientRef[0] : clientRef;
      const uRef = clientObj?.users;
      const uObj = Array.isArray(uRef) ? uRef[0] : uRef;
      return {
        review_id: r.review_id,
        rating: r.rating,
        comment: r.comment,
        created_at: r.created_at,
        reviewer_name: uObj?.full_name ?? "Client",
      };
    });

    const reviewCount = reviews.length;
    const averageRating =
      reviewCount > 0
        ? Math.round(
            (reviews.reduce((sum, r) => sum + Number(r.rating), 0) / reviewCount) * 10,
          ) / 10
        : 0;

    return apiOk({
      vendor: {
        vendor_id: v.vendor_id,
        business_name: v.business_name,
        description: v.description,
        district: v.district,
        verification_status: v.verification_status,
        category_name: categoryName,
        owner_name: ownerObj?.full_name ?? null,
        profile_image: ownerObj?.profile_image ?? null,
        created_at: v.created_at,
      },
      services: servicesRes.data ?? [],
      portfolio: portfolioRes.data ?? [],
      reviews: {
        averageRating,
        reviewCount,
        items: reviews,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
