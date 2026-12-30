import { QUERY_PAGE_SIZE } from "@/lib/vendor-limits";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { assignment, confirmation, invalid, malformed, parseCheckin, type Assignment } from "./validation";

function checkError(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new AppError("Check-in access denied.", 403, "FORBIDDEN");
  if (error.code === "22023") invalid();
  malformed();
}

async function respond(request: Request, operation: () => Promise<Response>) {
  let response: Response;
  try {
    const user = await requireAuth();
    requireRole(user, "vendor");
    if (user.account_status !== "active" || !user.vendor_id) {
      throw new AppError("Active Vendor account required.", 403, "FORBIDDEN");
    }
    const url = new URL(request.url);
    if (url.searchParams.size) invalid();
    const write = request.method === "POST";
    const expected = request.headers.get("X-Expected-Vendor-Id");
    if (write && request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    if ((write || expected !== null) && expected !== user.vendor_id) {
      throw new AppError("Vendor session changed. Reload check-in.", 409, "CONFLICT");
    }
    if (write && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }
    response = await operation();
  } catch (error) {
    response = handleApiError(error instanceof AppError && error.status < 500
      ? error : new AppError("Could not confirm check-in data."));
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function GET(request: Request) {
  return respond(request, async () => {
    const client = await createServerSupabaseClient();
    const rows = new Map<string, Assignment>();
    let total: number | null = null;
    do {
      const offset = rows.size;
      const { data, error, count } = await client.rpc("vendor_checkin_assignments", {}, { count: "exact" })
        .order("event_date").order("start_time", { nullsFirst: false }).order("assignment_id")
        .range(offset, offset + QUERY_PAGE_SIZE - 1);
      checkError(error);
      if (!Array.isArray(data) || count === null || !Number.isSafeInteger(count)) malformed();
      total ??= count;
      for (const item of data) {
        const row = assignment(item);
        rows.set(row.assignment_id, row);
      }
      if (count !== total || rows.size !== offset + data.length || rows.size > total ||
          (!data.length && rows.size < total)) malformed();
    } while (rows.size < total);
    return apiOk({ assignments: Array.from(rows.values()) });
  });
}

export function POST(request: Request) {
  return respond(request, async () => {
    const args = parseCheckin(await parseJsonBody(request));
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_record_checkin", args);
    checkError(error);
    if (!Array.isArray(data) || data.length !== 1) malformed();
    return apiOk({ checkin: confirmation(data[0], args.p_assignment_id, args.p_method) });
  });
}
