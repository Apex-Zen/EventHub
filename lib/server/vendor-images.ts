import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const PORTFOLIO_BUCKET = "vendor-portfolio";
export const PROFILE_IMAGE_BUCKET = "profile-images";
export const IMAGE_MAX_BYTES = 1_000_000;
export const IMAGE_MIME = "image/webp";
const MAX_SIDE = 1_280;
const SIGNED_URL_SECONDS = 15 * 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function invalidImage() {
  return new AppError("Invalid portfolio WebP image.", 400, "VALIDATION_ERROR");
}

function tooLarge() {
  return new AppError("Image exceeds 1000000 bytes.", 413, "VALIDATION_ERROR");
}

// Only accept prepared still images. Re-encode decoded pixels without metadata.
async function preparePortfolioImage(file: Blob) {
  if (file.size > IMAGE_MAX_BYTES) throw tooLarge();
  if (file.type !== IMAGE_MIME || file.size < 12) throw invalidImage();

  let output: Buffer;
  try {
    const input = Buffer.from(await file.arrayBuffer());
    if (input.length !== file.size || input.toString("latin1", 0, 4) !== "RIFF" ||
        input.readUInt32LE(4) !== input.length - 8 || input.toString("latin1", 8, 12) !== "WEBP") {
      throw invalidImage();
    }
    const image = sharp(input, { limitInputPixels: 16_000_000, failOn: "warning" });
    const meta = await image.metadata();
    if (meta.format !== "webp" || (meta.pages ?? 1) !== 1 ||
        !meta.width || !meta.height || meta.width > MAX_SIDE || meta.height > MAX_SIDE) {
      throw invalidImage();
    }
    output = await image.autoOrient().webp({ quality: 82 }).toBuffer();
  } catch {
    throw invalidImage();
  }
  if (output.length > IMAGE_MAX_BYTES) throw tooLarge();
  return output;
}

type Storage = ReturnType<typeof createAdminSupabaseClient>["storage"];

// Never forward provider errors, which can contain signed URLs or request details.
async function withPortfolioBucket<T>(
  operation: (bucket: ReturnType<Storage["from"]>) => Promise<T>,
) {
  try {
    return await operation(createAdminSupabaseClient().storage.from(PORTFOLIO_BUCKET));
  } catch {
    throw new AppError("Portfolio storage operation failed.", 500, "INTERNAL_ERROR");
  }
}

// Request-scoped only. The API must authorize the action first and pass its
// authenticated Vendor ID as a precondition. Never cache this across requests.
export async function authorizePortfolioStorage(expectedVendorId: string) {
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

  // Signing and removal accept only keys from owner-filtered records or
  // this request's own upload result. Never pass a request body or URL here.
  function requireOwnedKey(key: string) {
    const prefix = vendorId + "/";
    if (typeof key !== "string" || !key.startsWith(prefix) || !key.endsWith(".webp") ||
        !UUID.test(key.slice(prefix.length, -".webp".length))) {
      throw new AppError("Portfolio image not found.", 404, "NOT_FOUND");
    }
  }

  return {
    // The caller can record the key before attempting a write whose outcome
    // may be unknown if Storage accepts it but the response is lost.
    async prepareUpload(file: Blob) {
      const bytes = await preparePortfolioImage(file);
      const key = vendorId + "/" + randomUUID() + ".webp";
      return Object.freeze({
        key,
        upload: () => withPortfolioBucket(async (bucket) => {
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
      return withPortfolioBucket(async (bucket) => {
        const { data, error } = await bucket.createSignedUrl(key, SIGNED_URL_SECONDS);
        if (error || !data?.signedUrl || new URL(data.signedUrl).protocol !== "https:") {
          throw new Error();
        }
        return data.signedUrl;
      });
    },
    async remove(key: string) {
      requireOwnedKey(key);
      return withPortfolioBucket(async (bucket) => {
        const { data, error } = await bucket.remove([key]);
        if (error || data?.length !== 1 || data[0].name !== key) throw new Error();
      });
    },
  };
}
