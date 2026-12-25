import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { isRecord, requireNonEmptyString } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const PAGE_SIZE = 100;

type VendorService = {
  service_id: string;
  service_name: string;
  duration: string | null;
  base_price: number;
  is_active: boolean;
};

async function requireActiveVendorId() {
  const user = await requireAuth();
  requireRole(user, "vendor");

  if (user.account_status !== "active") {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  if (!user.vendor_id) {
    throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  }
  return user.vendor_id;
}

export async function GET() {
  try {
    const vendorId = await requireActiveVendorId();
    const supabase = await createServerSupabaseClient();
    const services = new Map<string, VendorService>();
    let total: number | null = null;

    do {
      // RLS also allows reading other vendors' active listings.
      const offset = services.size;
      const { data, count, error } = await supabase
        .from("vendor_services")
        .select("service_id, service_name, duration, base_price, is_active", {
          count: "exact",
        })
        .eq("vendor_id", vendorId)
        .eq("is_active", true)
        .order("service_name", { ascending: true })
        .order("service_id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error || !data || count === null || !Number.isSafeInteger(count)) {
        throw new AppError("Failed to retrieve vendor services.", 500, "INTERNAL_ERROR");
      }
      total ??= count;
      for (const { service_id, service_name, duration, base_price, is_active } of data) {
        services.set(service_id, { service_id, service_name, duration, base_price, is_active });
      }

      // A capped page can be short. Reject repeated rows, stalled reads or count drift.
      if (
        count !== total ||
        services.size > total ||
        services.size !== offset + data.length ||
        (services.size < total && data.length === 0)
      ) {
        throw new AppError("Incomplete vendor service list.", 500, "INTERNAL_ERROR");
      }
    } while (services.size < total);

    return apiOk({ services: Array.from(services.values()) });
  } catch (error) {
    return handleApiError(error);
  }
}

// Check the original JSON token before floating-point conversion can hide
// fractional cents. Account for exponent notation and insignificant zeros.
function validatePrice(value: unknown, source: string) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 9_999_999_999.99) {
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

async function parseService(request: Request) {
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
  return {
    service_name: requireNonEmptyString(body.service_name, "service_name", 120),
    duration: body.duration == null ? null : requireNonEmptyString(body.duration, "duration", 80),
    base_price: validatePrice(body.base_price, priceSource),
  };
}

export async function POST(request: Request) {
  try {
    const vendorId = await requireActiveVendorId();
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

    const input = await parseService(request);
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase
      .from("vendor_services")
      .insert({
        vendor_id: vendorId,
        service_name: input.service_name,
        duration: input.duration,
        base_price: input.base_price,
      })
      .select("service_id, service_name, duration, base_price, is_active")
      .single();

    // The partial unique index also handles simultaneous creation requests.
    switch (error?.code) {
      case "23505":
        throw new AppError("An active service with this name already exists.", 409, "CONFLICT");
      case "42501":
        throw new AppError("Service creation denied.", 403, "FORBIDDEN");
      case "23503":
        throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
      case "23502":
      case "23514":
      case "22001":
      case "22003":
        throw new AppError("Invalid service details.", 400, "VALIDATION_ERROR");
    }
    if (
      error || !data?.service_id || data.is_active !== true ||
      data.service_name !== input.service_name || data.duration !== input.duration ||
      data.base_price !== input.base_price
    ) {
      throw new AppError("Failed to confirm service creation.", 500, "INTERNAL_ERROR");
    }
    const { service_id, service_name, duration, base_price, is_active } = data;
    return apiOk({ service: { service_id, service_name, duration, base_price, is_active } }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
