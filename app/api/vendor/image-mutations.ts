import "server-only";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { IMAGE_MAX_BYTES, IMAGE_MIME } from "@/lib/server/vendor-images";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function imageOwner(request: Request) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) throw new AppError("Invalid request origin.", 403, "FORBIDDEN");
  if (request.headers.get("X-Expected-Vendor-Id") !== user.vendor_id) {
    throw new AppError("Vendor session changed.", 409, "CONFLICT");
  }
  if (url.search || (request.method === "DELETE" && request.body)) {
    throw new AppError("Unexpected image parameters.", 400, "VALIDATION_ERROR");
  }
  return { vendorId: user.vendor_id, authId: user.auth_user_id, previous: user.profile_image };
}

// Raw WebP only. Bound the stream even when Content-Length is missing.
async function readImage(request: Request) {
  if (request.headers.get("content-type") !== IMAGE_MIME || !request.body) {
    throw new AppError("Expected a WebP image.", 415, "BAD_REQUEST");
  }
  const reader = request.body.getReader();
  const bytes = new Uint8Array(IMAGE_MAX_BYTES);
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > bytes.length) {
      await reader.cancel();
      throw new AppError("Image exceeds 1000000 bytes.", 413, "VALIDATION_ERROR");
    }
    bytes.set(value, size);
    size += value.length;
  }
  return new Blob([bytes.subarray(0, size)], { type: IMAGE_MIME });
}

type Owner = Awaited<ReturnType<typeof imageOwner>>;
type Storage = Awaited<ReturnType<typeof import("@/lib/server/vendor-images").authorizePortfolioStorage>>;

export async function imageRpc(owner: Owner, name: "vendor_add_photo" | "vendor_delete_photo" | "vendor_replace_avatar",
  args: Record<string, string | null>) {
  const unconfirmed = new AppError("Image change unconfirmed. Reload before retrying.", 503, "INTERNAL_ERROR");
  let result;
  try {
    result = await createAdminSupabaseClient().rpc(name, {
      ...args, p_auth: owner.authId, p_vendor: owner.vendorId,
    });
  } catch {
    throw unconfirmed;
  }
  if (!result?.error && typeof result?.data === "boolean") return result.data;
  // Only known permission, constraint and missing-function failures confirm rejection.
  // Connection errors, 08007, 40003 and unknown outcomes must preserve the object.
  if (result?.error && ["42501", "23502", "23503", "23505", "23514", "PGRST202"].includes(result.error.code)) {
    throw new AppError("Image change rejected.", 500, "INTERNAL_ERROR");
  }
  throw unconfirmed;
}

export async function cleanup(storage: Storage, key: string) {
  try {
    await storage.remove(key);
    return true;
  } catch {
    return false;
  }
}

export async function saveImage(request: Request, storage: Storage, commit: (key: string) => Promise<boolean>) {
  const prepared = await storage.prepareUpload(await readImage(request));
  // A failed upload may be ambiguous. Never delete a possibly pre-existing
  // object after an upload conflict, or a committed object after a lost RPC reply.
  await prepared.upload();
  let committing = false;
  try {
    const url = await storage.sign(prepared.key);
    committing = true;
    if (!await commit(prepared.key)) throw new AppError("Image changed. Reload before retrying.", 409, "CONFLICT");
    return url;
  } catch (error) {
    if (committing && (!(error instanceof AppError) || error.status === 503)) throw error;
    if (!await cleanup(storage, prepared.key)) {
      throw new AppError("Image was not saved. Storage cleanup failed.", 500, "INTERNAL_ERROR");
    }
    throw error;
  }
}
