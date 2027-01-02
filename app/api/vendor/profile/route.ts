import {
  MAX_DESCRIPTION_LENGTH,
  MAX_DISTRICT_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  MIN_BUSINESS_NAME_LENGTH,
} from "@/lib/vendor-limits";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { authorizeAvatarStorage } from "@/lib/server/vendor-images";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  optionalString,
  parseJsonBody,
  requireNonEmptyString,
  requireUuid,
} from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function requireActiveVendor() {
  const user = await requireAuth();
  requireRole(user, "vendor");

  // The shared guard also permits pending accounts.
  if (user.account_status !== "active") {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  if (!user.vendor_id) {
    throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  }
  return user;
}

export async function GET() {
  try {
    const user = await requireActiveVendor();

    // RLS also permits reading other verified vendors. Scope this to the owner.
    const supabase = await createServerSupabaseClient();
    const { data: vendor, error } = await supabase
      .from("vendors")
      .select(
        "vendor_id, business_name, category_id, district, description, verification_status",
      )
      .eq("vendor_id", user.vendor_id)
      .eq("user_id", user.user_id)
      .maybeSingle();

    if (error) {
      throw new AppError("Failed to retrieve vendor profile.", 500, "INTERNAL_ERROR");
    }
    if (!vendor) {
      throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
    }

    let photo = user.profile_image;
    if (photo && !/^(https:\/\/|\/)/i.test(photo)) {
      const storage = await authorizeAvatarStorage(vendor.vendor_id);
      // A missing object must not lock the owner out of profile editing.
      photo = await storage.sign(photo).catch(() => null);
    }
    const response = apiOk({
      vendor_id: vendor.vendor_id,
      business_name: vendor.business_name,
      category_id: vendor.category_id,
      district: vendor.district,
      description: vendor.description,
      verification_status: vendor.verification_status,
      full_name: user.full_name,
      profile_image: photo,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

function validateUpdate(body: Record<string, unknown>) {
  const fields = Object.keys(body);
  const changes: Record<string, string | null> = {};
  if (!fields.length) {
    throw new AppError("Supply at least one profile field.", 400, "VALIDATION_ERROR");
  }
  for (const field of fields) {
    const value = body[field];
    switch (field) {
      case "full_name":
        if (fields.length !== 1) {
          throw new AppError("Update full_name separately.", 400, "VALIDATION_ERROR");
        }
        changes.full_name = requireNonEmptyString(value, field, MAX_PROFILE_NAME_LENGTH);
        break;
      case "business_name":
        changes.business_name = requireNonEmptyString(value, field, MAX_PROFILE_NAME_LENGTH);
        if (changes.business_name.length < MIN_BUSINESS_NAME_LENGTH) {
          throw new AppError("Business name is too short.", 400, "VALIDATION_ERROR");
        }
        break;
      case "category_id":
        changes.category_id = requireUuid(value, field);
        break;
      case "district":
        changes.district = optionalString(value, field, MAX_DISTRICT_LENGTH) ?? null;
        break;
      case "description":
        changes.description = value === null ? null : requireNonEmptyString(value, field, MAX_DESCRIPTION_LENGTH);
        break;
      default:
        throw new AppError("Unsupported profile field.", 400, "VALIDATION_ERROR");
    }
  }
  return changes;
}

function profileWriteError(code: string) {
  if (code === "42501") {
    return new AppError("Profile access denied.", 403, "FORBIDDEN");
  }
  if (code === "23503") {
    return new AppError("Invalid service category.", 400, "VALIDATION_ERROR");
  }
  return new AppError("Failed to update vendor profile.", 500, "INTERNAL_ERROR");
}

/**
 * Send full_name alone or a subset of business_name, category_id, district
 * and description. One table per request keeps each PATCH a single write.
 * Only supplied fields are returned. Explicit null clears nullable fields.
 */
export async function PATCH(request: Request) {
  try {
    const user = await requireActiveVendor();
    const url = new URL(request.url);
    if (request.headers.get("origin") !== url.origin) {
      throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
    }
    // Older clients omit this precondition. Only the session supplies ownership filters.
    const expectedVendor = request.headers.get("X-Expected-Vendor-Id");
    if (expectedVendor !== null && expectedVendor !== user.vendor_id) {
      throw new AppError("Vendor session changed. Reload the profile.", 409, "CONFLICT");
    }
    const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (mediaType !== "application/json") {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }
    if (["user_id", "auth_user_id", "vendor_id"].some((key) => url.searchParams.has(key))) {
      throw new AppError("Ownership is determined by the session.", 400, "VALIDATION_ERROR");
    }

    const changes = validateUpdate(await parseJsonBody(request));
    const supabase = await createServerSupabaseClient();
    if (changes.category_id) {
      const { data, error } = await supabase
        .from("service_categories")
        .select("category_id")
        .eq("category_id", changes.category_id)
        .maybeSingle();
      if (error) throw profileWriteError(error.code);
      if (!data) {
        throw new AppError("Invalid service category.", 400, "VALIDATION_ERROR");
      }
    }

    const update = changes.full_name
      ? supabase.from("users").update(changes)
          .eq("user_id", user.user_id)
          .eq("auth_user_id", user.auth_user_id)
      : supabase.from("vendors").update(changes)
          .eq("vendor_id", user.vendor_id)
          .eq("user_id", user.user_id);

    const fields = Object.keys(changes);
    const { data, error } = await update.select(fields.join(", ")).maybeSingle();
    if (error) throw profileWriteError(error.code);
    if (!data) {
      throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
    }
    const updatedFields = Object.entries(data).filter(([field]) => fields.includes(field));
    return apiOk(Object.fromEntries(updatedFields));
  } catch (error) {
    return handleApiError(error);
  }
}
