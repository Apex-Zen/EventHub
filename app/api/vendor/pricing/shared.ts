import { MAX_DECREASE_PERCENT, MAX_INCREASE_PERCENT, MAX_RULE_NAME_LENGTH } from "@/lib/vendor-limits";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { handleApiError } from "@/lib/server/response";
import { isRecord, requireUuid } from "@/lib/server/validation";

export function invalid(): never {
  throw new AppError("Invalid seasonal pricing input.", 400, "VALIDATION_ERROR");
}

export function pricingError(code?: string): never {
  switch (code) {
    case "42501": throw new AppError("Pricing access denied.", 403, "FORBIDDEN");
    case "22023": invalid();
    case "PT404": throw new AppError("Pricing rule not found.", 404, "NOT_FOUND");
    case "PT409": throw new AppError("Duplicate rule or unavailable service.", 409, "CONFLICT");
    default: throw new AppError("Could not confirm pricing data.");
  }
}

export async function pricingResponse(request: Request, operation: () => Promise<Response>) {
  let response: Response;
  try {
    const user = await requireAuth();
    requireRole(user, "vendor");
    if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
    if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");

    const url = new URL(request.url);
    if (url.searchParams.size) invalid();
    const write = request.method !== "GET";
    const expected = request.headers.get("X-Expected-Vendor-Id");
    if (write && request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    if ((write || expected !== null) && expected !== user.vendor_id) {
      throw new AppError("Vendor session changed. Reload pricing.", 409, "CONFLICT");
    }
    if (write && request.method !== "DELETE" && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }
    response = await operation();
  } catch (error) {
    response = handleApiError(error instanceof AppError && error.status < 500
      ? error : new AppError("Could not confirm pricing data."));
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) invalid();
  return value;
}

export async function parseRule(request: Request) {
  // Inspect the original token so floating-point rounding cannot hide excess precision.
  let source = "";
  let body: unknown;
  try {
    body = JSON.parse(await request.text(), (key, value, context?: { source?: string }) => {
      if (key === "adjustment_percent" && typeof value === "number") source = context?.source ?? String(value);
      return value;
    });
  } catch {
    throw new AppError("Invalid JSON request body.", 400, "INVALID_JSON");
  }
  if (!isRecord(body) || Object.keys(body).length !== 6) invalid();
  const name = typeof body.rule_name === "string" ? body.rule_name.trim() : "";
  if (!name || [...name].length > MAX_RULE_NAME_LENGTH || name.includes("\0")) invalid();
  const start = calendarDate(body.start_date);
  const end = calendarDate(body.end_date);
  const { direction, adjustment_percent: amount } = body;
  if (start > end || (direction !== "increase" && direction !== "decrease")) invalid();
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 ||
      amount > (direction === "increase" ? MAX_INCREASE_PERCENT : MAX_DECREASE_PERCENT)) invalid();
  const [mantissa, exponent = "0"] = source.toLowerCase().split("e");
  const fraction = mantissa.split(".")[1] ?? "";
  const zeros = mantissa.replace(".", "").match(/0+$/)?.[0].length ?? 0;
  if (fraction.length - zeros - Number(exponent) > 2) invalid();

  return {
    p_rule_name: name,
    p_service_id: body.service_id === null ? null : requireUuid(body.service_id, "service_id"),
    p_start_date: start, p_end_date: end, p_direction: direction, p_adjustment_percent: amount,
  };
}
