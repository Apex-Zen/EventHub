import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseReviews } from "./validation";

async function readReviews(request: Request) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  if (new URL(request.url).searchParams.size) {
    throw new AppError("Reviews do not accept query parameters.", 400, "VALIDATION_ERROR");
  }
  const expected = request.headers.get("X-Expected-Vendor-Id");
  if (expected !== null && expected !== user.vendor_id) {
    throw new AppError("Vendor session changed. Reload reviews.", 409, "CONFLICT");
  }

  const client = await createServerSupabaseClient();
  const { data, error } = await client.rpc("vendor_reviews");
  if (error?.code === "42501") throw new AppError("Review access denied.", 403, "FORBIDDEN");
  if (error) throw new AppError("Could not retrieve reviews.");
  return apiOk(parseReviews(data));
}

export async function GET(request: Request) {
  const response = await readReviews(request).catch(error =>
    handleApiError(error instanceof AppError && error.status < 500
      ? error : new AppError("Could not retrieve reviews.")));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
