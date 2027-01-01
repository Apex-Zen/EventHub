import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireNonEmptyString, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const MAX_REMARKS = 2000;
const actions = ["approve", "reject"] as const;

export async function POST(
  request: Request,
  context: { params: Promise<{ packageId: string }> },
) {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const url = new URL(request.url);
    if (request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    if (
      request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
      "application/json"
    ) {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }

    const { packageId: rawPackageId } = await context.params;
    const packageId = requireUuid(rawPackageId, "packageId").toLowerCase();
    const body = await parseJsonBody(request);
    if (
      Object.keys(body).some((key) => key !== "action" && key !== "remarks") ||
      !actions.includes(body.action as (typeof actions)[number])
    ) {
      throw new AppError("Invalid package review decision.", 400, "VALIDATION_ERROR");
    }

    const action = body.action as (typeof actions)[number];
    const remarks =
      body.remarks === undefined || body.remarks === null
        ? null
        : requireNonEmptyString(body.remarks, "remarks", MAX_REMARKS);
    if (action === "reject" && !remarks) {
      throw new AppError("A reason is required to reject this package.", 400, "VALIDATION_ERROR");
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("manager_review_package", {
      p_package_id: packageId,
      p_action: action,
      p_remarks: remarks,
    });
    if (error) {
      if (error.code === "42501") {
        throw new AppError("Package review access denied.", 403, "FORBIDDEN");
      }
      if (error.code === "22023") {
        throw new AppError("Invalid package review decision.", 400, "VALIDATION_ERROR");
      }
      if (error.code === "PT404") {
        throw new AppError("Package request not found.", 404, "NOT_FOUND");
      }
      if (error.code === "PT409") {
        throw new AppError("Package request is no longer awaiting review.", 409, "CONFLICT");
      }
      throw new AppError("Could not save the package review.", 500, "INTERNAL_ERROR");
    }
    const expectedStatus = action === "approve" ? "approved" : "rejected";
    if (
      !Array.isArray(data) ||
      data.length !== 1 ||
      data[0]?.package_id !== packageId ||
      data[0]?.package_status !== expectedStatus ||
      typeof data[0]?.review_action_id !== "string" ||
      typeof data[0]?.reviewed_at !== "string"
    ) {
      throw new AppError("Could not confirm the package review.", 500, "INTERNAL_ERROR");
    }
    return apiOk({ review: data[0] });
  } catch (error) {
    return handleApiError(error);
  }
}
