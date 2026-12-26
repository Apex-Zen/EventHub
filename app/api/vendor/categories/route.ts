import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
    const categories: { category_id: string; category_name: string }[] = [];

    // Supabase may cap a single response. Continue in unique category-name order.
    let total: number | null = null;
    do {
      const query = supabase
        .from("service_categories")
        .select("category_id, category_name", { count: "exact" })
        .order("category_name", { ascending: true });
      if (total !== null) {
        query.range(categories.length, total - 1);
      }

      const { data, count, error } = await query;
      if (error || !data || (data.length === 0 && (count ?? 0) > categories.length)) {
        throw new AppError("Failed to retrieve service categories.", 500, "INTERNAL_ERROR");
      }
      for (const { category_id, category_name } of data) {
        categories.push({ category_id, category_name });
      }
      total = count;
    } while (total !== null && categories.length < total);

    return apiOk({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}
