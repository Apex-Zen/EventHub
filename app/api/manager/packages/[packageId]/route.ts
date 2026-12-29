import { getPackageManagerClient, mapPackageDetail, PACKAGE_MANAGER_SELECT, requirePackageId } from "@/lib/server/manager-packages";
import type { PackageDbRecord } from "@/lib/server/manager-packages";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ packageId: string }> },
) {
  try {
    const supabase = await getPackageManagerClient();
    const { packageId: rawPackageId } = await params;
    const packageId = requirePackageId(rawPackageId);
    const { data, error } = await supabase
      .from("packages")
      .select(PACKAGE_MANAGER_SELECT)
      .eq("package_id", packageId)
      .maybeSingle();

    if (error) {
      throw new AppError("Failed to retrieve package details.", 500, "INTERNAL_ERROR");
    }
    if (!data) {
      throw new AppError("Package not found.", 404, "NOT_FOUND");
    }
    return apiOk({ package: mapPackageDetail(data as unknown as PackageDbRecord) });
  } catch (error) {
    return handleApiError(error);
  }
}
