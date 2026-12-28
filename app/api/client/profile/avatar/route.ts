import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const AVATAR_BUCKET = "profile-images";
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB (bucket limit)
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      throw new AppError("Image file is required.", 400, "VALIDATION_ERROR");
    }

    const ext = ALLOWED_TYPES[file.type];
    if (!ext) {
      throw new AppError(
        "Only JPEG, PNG, and WebP images are allowed in the 'profile-images' bucket.",
        400,
        "VALIDATION_ERROR",
      );
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw new AppError(
        "Image must be between 1 byte and 5 MB.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const storagePath = `${user.user_id}/${Date.now()}.${ext}`;

    const admin = createAdminSupabaseClient();
    const { error: uploadError } = await admin.storage
      .from(AVATAR_BUCKET)
      .upload(storagePath, bytes, {
        contentType: file.type,
        upsert: true,
      });

    if (uploadError) {
      console.error("[POST /api/client/profile/avatar] upload error:", uploadError);
      const errMsg = uploadError.message.toLowerCase();
      if (errMsg.includes("mime") || errMsg.includes("content-type")) {
        throw new AppError(
          "Only JPEG, PNG, and WebP images are accepted by the 'profile-images' bucket.",
          400,
          "VALIDATION_ERROR",
        );
      }
      if (errMsg.includes("size") || errMsg.includes("exceeded") || errMsg.includes("payload")) {
        throw new AppError(
          "Image exceeds the 'profile-images' bucket size limit (5 MB).",
          400,
          "VALIDATION_ERROR",
        );
      }
      throw new AppError(
        "Failed to upload profile photo to the 'profile-images' storage bucket.",
        500,
        "INTERNAL_ERROR",
      );
    }

    const { data: urlData } = admin.storage
      .from(AVATAR_BUCKET)
      .getPublicUrl(storagePath);

    const publicUrl = urlData.publicUrl;

    const { error: dbError } = await admin
      .from("users")
      .update({ profile_image: publicUrl })
      .eq("user_id", user.user_id);

    if (dbError) {
      console.error("[POST /api/client/profile/avatar] db error:", {
        code: dbError.code,
        message: dbError.message,
        details: dbError.details,
        hint: dbError.hint,
      });
      throw new AppError(
        `Failed to save profile photo URL (${dbError.code ?? "DB_ERROR"}: ${dbError.message}).`,
        500,
        "INTERNAL_ERROR",
      );
    }

    return apiOk({ profile_image: publicUrl });
  } catch (error) {
    return handleApiError(error);
  }
}
