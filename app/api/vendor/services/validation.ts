import { MAX_DURATION_LENGTH, MAX_SERVICE_NAME_LENGTH, MAX_SERVICE_PRICE } from "@/lib/vendor-limits";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { isRecord, requireNonEmptyString } from "@/lib/server/validation";

export async function requireActiveVendorId(request: Request) {
  const user = await requireAuth();
  requireRole(user, "vendor");

  if (user.account_status !== "active") {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  if (!user.vendor_id) {
    throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  }
  // The header is only a precondition. Ownership always comes from the session.
  const expected = request.headers.get("X-Expected-Vendor-Id");
  if (expected !== null && expected !== user.vendor_id) {
    throw new AppError("Vendor session changed. Reload your services.", 409, "CONFLICT");
  }
  return user.vendor_id;
}

// Check the original JSON token before floating-point conversion can hide
// fractional cents. Account for exponent notation and insignificant zeros.
function validatePrice(value: unknown, source: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > MAX_SERVICE_PRICE) {
    throw new AppError("Invalid base_price.", 400, "VALIDATION_ERROR");
  }
  const [mantissa, exponent = "0"] = source.toLowerCase().split("e");
  const fraction = mantissa.split(".")[1] ?? "";
  const digits = mantissa.replace(".", "");
  const trailingZeros = digits.length - digits.replace(/0+$/, "").length;
  if (/[1-9]/.test(digits) && fraction.length - trailingZeros - Number(exponent) > 2) {
    throw new AppError("base_price allows at most two decimal places.", 400, "VALIDATION_ERROR");
  }
  return value;
}

type ServiceInput = {
  service_name: string;
  duration: string | null;
  base_price: number;
};

export function parseService(request: Request): Promise<ServiceInput>;
export function parseService(request: Request, mode: "patch"): Promise<Partial<ServiceInput>>;
export async function parseService(request: Request, mode?: "patch") {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) {
    throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
  }
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
  }
  if (["vendor_id", "user_id", "auth_user_id"].some((key) => url.searchParams.has(key))) {
    throw new AppError("Ownership is determined by the session.", 400, "VALIDATION_ERROR");
  }

  if (mode === "patch" && ["service_id", "serviceId"].some((key) => url.searchParams.has(key))) {
    throw new AppError("Use the service ID in the path.", 400, "VALIDATION_ERROR");
  }

  let body: unknown;
  let priceSource = "";
  try {
    body = JSON.parse(await request.text(), (key, value, context?: { source?: string }) => {
      if (key === "base_price" && typeof value === "number") {
        priceSource = context?.source ?? String(value);
      }
      return value;
    });
  } catch {
    throw new AppError("Invalid JSON request body.", 400, "INVALID_JSON");
  }
  if (!isRecord(body)) {
    throw new AppError("Request body must be a JSON object.", 400, "INVALID_JSON");
  }
  const allowed = ["service_name", "duration", "base_price"];
  if (Object.keys(body).some((field) => !allowed.includes(field))) {
    throw new AppError("Unsupported service field.", 400, "VALIDATION_ERROR");
  }
  const input: Partial<ServiceInput> = {};
  if (!mode || "service_name" in body) {
    input.service_name = requireNonEmptyString(body.service_name, "service_name", MAX_SERVICE_NAME_LENGTH);
  }
  // Only creation defaults an omitted duration to null.
  if (!mode || "duration" in body) {
    input.duration = body.duration == null ? null : requireNonEmptyString(body.duration, "duration", MAX_DURATION_LENGTH);
  }
  if (!mode || "base_price" in body) {
    input.base_price = validatePrice(body.base_price, priceSource);
  }
  if (!Object.keys(input).length) {
    throw new AppError("Supply at least one service field.", 400, "VALIDATION_ERROR");
  }
  return input;
}
