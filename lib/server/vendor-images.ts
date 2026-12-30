import { AVATAR_SIDE, MAX_DECODED_PIXELS, MAX_OUTPUT_BYTES, PORTFOLIO_SIDE } from "@/lib/vendor-limits";
import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const PORTFOLIO_BUCKET = "vendor-portfolio";
export const PROFILE_IMAGE_BUCKET = "profile-images";
export const IMAGE_MAX_BYTES = MAX_OUTPUT_BYTES;
export const IMAGE_MIME = "image/webp";
const WEBP_QUALITY = 82;
const SIGNED_URL_SECONDS = 15 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function invalidImage() {
  return new AppError("Invalid WebP image.", 400, "VALIDATION_ERROR");
}

function tooLarge() {
  return new AppError(`Image exceeds ${IMAGE_MAX_BYTES} bytes.`, 413, "VALIDATION_ERROR");
}

// Only accept prepared still images. Re-encode decoded pixels without metadata.
async function prepareImage(file: Blob, maxSide: number) {
  if (file.size > IMAGE_MAX_BYTES) throw tooLarge();
  if (file.type !== IMAGE_MIME || file.size < 12) throw invalidImage();

  let output: Buffer;
  try {
    const input = Buffer.from(await file.arrayBuffer());
    if (input.length !== file.size || input.toString("latin1", 0, 4) !== "RIFF" ||
        input.readUInt32LE(4) !== input.length - 8 || input.toString("latin1", 8, 12) !== "WEBP") {
      throw invalidImage();
    }
    const image = sharp(input, { limitInputPixels: MAX_DECODED_PIXELS, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== "webp" || (meta.pages ?? 1) !== 1 ||
        !meta.width || !meta.height || meta.width > maxSide || meta.height > maxSide) {
      throw invalidImage();
    }
    output = await image.autoOrient().webp({ quality: WEBP_QUALITY }).toBuffer();
  } catch {
    throw invalidImage();
  }
  if (output.length > IMAGE_MAX_BYTES) throw tooLarge();
  return output;
}

type Storage = ReturnType<typeof createAdminSupabaseClient>["storage"];

// Never forward provider errors, which can contain signed URLs or request details.
async function withBucket<T>(
  bucketName: typeof PORTFOLIO_BUCKET | typeof PROFILE_IMAGE_BUCKET,
  operation: (bucket: ReturnType<Storage["from"]>) => Promise<T>,
) {
  try {
    return await operation(createAdminSupabaseClient().storage.from(bucketName));
  } catch {
    throw new AppError(bucketName === PORTFOLIO_BUCKET ? "Portfolio storage operation failed." : "Profile storage operation failed.", 500, "INTERNAL_ERROR");
  }
}

// Request-scoped only. The API must authorize the action first and pass its
// authenticated Vendor ID as a precondition. Never cache this across requests.
export async function authorizePortfolioStorage(expectedVendorId: string) {
  return authorizeImages(expectedVendorId, PORTFOLIO_BUCKET);
}

export async function authorizeAvatarStorage(expectedVendorId: string) {
  return authorizeImages(expectedVendorId, PROFILE_IMAGE_BUCKET);
}

async function authorizeImages(expectedVendorId: string, bucket: typeof PORTFOLIO_BUCKET | typeof PROFILE_IMAGE_BUCKET) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active") {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  const vendorId = user.vendor_id;
  if (!vendorId || !UUID.test(vendorId)) {
    throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  }
  if (expectedVendorId !== vendorId) {
    throw new AppError("Vendor session changed.", 409, "CONFLICT");
  }

  const avatar = bucket === PROFILE_IMAGE_BUCKET;
  const owner = avatar ? user.user_id : vendorId;
  if (!owner || !UUID.test(owner)) throw new AppError("Invalid image owner.", 403, "FORBIDDEN");
  const withOwnedBucket = <T>(operation: (client: ReturnType<Storage["from"]>) => Promise<T>) =>
    withBucket(bucket, operation);

  // Signing and removal accept only keys from owner-filtered records or
  // this request's own upload result. Never pass a request body or URL here.
  function requireOwnedKey(key: string) {
    const prefix = owner + "/";
    if (typeof key !== "string" || !key.startsWith(prefix) || !key.endsWith(".webp") ||
        !UUID.test(key.slice(prefix.length, -".webp".length))) {
      throw new AppError("Portfolio image not found.", 404, "NOT_FOUND");
    }
  }

  return {
    requireOwnedKey,
    // The caller can record the key before attempting a write whose outcome
    // may be unknown if Storage accepts it but the response is lost.
    async prepareUpload(file: Blob) {
      const bytes = await prepareImage(file, avatar ? AVATAR_SIDE : PORTFOLIO_SIDE);
      const key = owner + "/" + randomUUID() + ".webp";
      return Object.freeze({
        key,
        upload: () => withOwnedBucket(async (bucket) => {
          const { data, error } = await bucket.upload(key, bytes, {
            contentType: IMAGE_MIME, upsert: false,
          });
          if (error || data?.path !== key) throw new Error();
          return key;
        }),
      });
    },
    async sign(key: string) {
      requireOwnedKey(key);
      return withOwnedBucket(async (bucket) => {
        const { data, error } = await bucket.createSignedUrl(key, SIGNED_URL_SECONDS);
        if (error || !data?.signedUrl || new URL(data.signedUrl).protocol !== "https:") {
          throw new Error();
        }
        return data.signedUrl;
      });
    },
    async remove(key: string) {
      requireOwnedKey(key);
      return withOwnedBucket(async (bucket) => {
        const { data, error } = await bucket.remove([key]);
        if (error || data?.length !== 1 || data[0].name !== key) throw new Error();
      });
    },
  };
}
