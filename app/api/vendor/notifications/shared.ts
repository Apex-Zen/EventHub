import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { handleApiError } from "@/lib/server/response";

export function notificationError(code?: string): never {
  switch (code) {
    case "42501": throw new AppError("Notification access denied.", 403, "FORBIDDEN");
    case "22023": throw new AppError("Invalid notification request.", 400, "VALIDATION_ERROR");
    case "PT404": throw new AppError("Notification not found.", 404, "NOT_FOUND");
    case "PT409": throw new AppError("Reload notifications and try again.", 409, "CONFLICT");
    default: throw new AppError("Could not confirm notifications.");
  }
}

export async function notificationResponse(request: Request, operation: () => Promise<Response>) {
  let response: Response;
  try {
    const user = await requireAuth();
    requireRole(user, "vendor");
    if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");

    const url = new URL(request.url);
    if (url.searchParams.size) notificationError("22023");
    const write = request.method !== "GET";
    if (write && request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    const expected = request.headers.get("X-Expected-Vendor-Id");
    if ((write || expected !== null) && expected !== user.vendor_id) {
      throw new AppError("Vendor session changed. Reload notifications.", 409, "CONFLICT");
    }
    // Both actions are fully specified by the path. No ownership or state overrides.
    if (write && (await request.arrayBuffer()).byteLength) notificationError("22023");
    response = await operation();
  } catch (error) {
    response = handleApiError(error instanceof AppError && error.status < 500
      ? error : new AppError("Could not confirm notifications."));
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
