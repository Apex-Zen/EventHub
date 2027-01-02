import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function rpcError(code?: string): never {
  switch (code) {
    case "42501": throw new AppError("Package request access denied.", 403, "FORBIDDEN");
    case "22023": throw new AppError("Invalid package request.", 400, "VALIDATION_ERROR");
    case "PT404": throw new AppError("Request not found.", 404, "NOT_FOUND");
    case "PT409": throw new AppError("Request no longer eligible or date unavailable.", 409, "CONFLICT");
    default: throw new AppError("Could not confirm package request.", 500, "INTERNAL_ERROR");
  }
}

async function execute(request: Request, id: string | null, write: boolean) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  const url = new URL(request.url);
  if (url.searchParams.size) rpcError("22023");
  if (write && request.headers.get("origin") !== url.origin) {
    throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
  }
  const expected = request.headers.get("X-Expected-Vendor-Id");
  if ((write || expected !== null) && expected !== user.vendor_id) {
    throw new AppError("Vendor session changed.", 409, "CONFLICT");
  }

  const requestId = id === null ? null : requireUuid(id, "requestId").toLowerCase();
  const args = { p_request_id: requestId };
  if (write) {
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }
    const body = await parseJsonBody(request);
    if (!requestId || Object.keys(body).length !== 1 || (body.action !== "accept" && body.action !== "reject")) {
      rpcError("22023");
    }
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_respond_package_request", { ...args, p_action: body.action });
    if (error) rpcError(error.code);
    const result = data?.[0];
    if (data?.length !== 1 || result?.request_id !== requestId || !result.responded_at ||
        result.request_status !== (body.action === "accept" ? "accepted" : "rejected")) rpcError();
    const { request_id, request_status, responded_at } = result;
    return apiOk({ request: { request_id, request_status, responded_at } });
  }

  const client = await createServerSupabaseClient();
  const { data, error } = await client.rpc("vendor_package_requests", args);
  if (error) rpcError(error.code);
  if (!Array.isArray(data)) rpcError();
  if (requestId === null) return apiOk({ requests: data });
  if (!data.length) rpcError("PT404");
  if (data.length !== 1 || data[0]?.request_id !== requestId) rpcError();
  return apiOk({ request: data[0] });
}

export async function packageResponse(request: Request, id: string | null, write = false) {
  const response = await execute(request, id, write).catch((error) =>
    handleApiError(error instanceof AppError && error.status < 500
      ? error : new AppError("Could not process package request.")));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
