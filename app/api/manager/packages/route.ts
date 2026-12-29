import { getPackageManagerClient, mapPackageListItem, PACKAGE_MANAGER_SELECT, parsePackageListQuery } from "@/lib/server/manager-packages";
import type { PackageDbRecord } from "@/lib/server/manager-packages";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";

export async function GET(request: Request) {
  try {
    const supabase = await getPackageManagerClient();
    const query = parsePackageListQuery(new URL(request.url).searchParams);
    let requestQuery = supabase
      .from("packages")
      .select(PACKAGE_MANAGER_SELECT, { count: "exact" })
      .order("created_at", { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);

    if (query.status) requestQuery = requestQuery.eq("package_status", query.status);
    if (query.eventId) requestQuery = requestQuery.eq("event_id", query.eventId);
    if (query.search) requestQuery = requestQuery.ilike("package_name", `%${query.search}%`);

    const { data, count, error } = await requestQuery;
    if (error) {
      throw new AppError("Failed to retrieve packages.", 500, "INTERNAL_ERROR");
    }
    const total = count ?? 0;
    return apiOk({
      packages: ((data ?? []) as unknown as PackageDbRecord[]).map(mapPackageListItem),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
