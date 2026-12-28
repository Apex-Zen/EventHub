import { requireAnyRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { optionalString, parseJsonBody } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const supabase = await createServerSupabaseClient();

    const [userRes, clientRes, eventCountRes] = await Promise.all([
      supabase
        .from("users")
        .select(
          "user_id, email, full_name, phone, profile_image, account_status, created_at",
        )
        .eq("user_id", user.user_id)
        .maybeSingle(),
      supabase
        .from("clients")
        .select("client_id, district, address")
        .eq("user_id", user.user_id)
        .maybeSingle(),
      user.client_id
        ? supabase
            .from("events")
            .select("event_id", { count: "exact", head: true })
            .eq("client_id", user.client_id)
        : Promise.resolve({ count: 0, error: null }),
    ]);

    if (userRes.error) {
      console.error("[GET /api/client/profile] users query error:", userRes.error);
    }
    if (clientRes.error) {
      console.error("[GET /api/client/profile] clients query error:", clientRes.error);
    }
    if (eventCountRes.error) {
      console.error("[GET /api/client/profile] events count error:", eventCountRes.error);
    }

    const userData = userRes.data;
    return apiOk({
      profile: {
        user_id: userData?.user_id ?? user.user_id,
        client_id: clientRes.data?.client_id ?? user.client_id ?? null,
        email: userData?.email ?? user.email,
        full_name: userData?.full_name ?? user.full_name,
        phone: userData?.phone ?? user.phone ?? null,
        profile_image: userData?.profile_image ?? user.profile_image ?? null,
        district: clientRes.data?.district ?? null,
        address: clientRes.data?.address ?? null,
        created_at: userData?.created_at ?? null,
        eventCount: eventCountRes.error ? 0 : (eventCountRes.count ?? 0),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const body = await parseJsonBody(request);
    // Only allow safe editable fields. Never allow updating auth_user_id, role,
    // account_status, or email via this endpoint.
    const fullName = optionalString(body.full_name ?? body.fullName, "full_name", 255);
    const phone = optionalString(body.phone ?? body.phone_number, "phone", 50);
    const district = optionalString(body.district, "district", 100);
    const address = optionalString(body.address, "address", 500);

    const userUpdates: Record<string, string | null> = {};
    if (fullName !== undefined) {
      if (!fullName) {
        throw new AppError("full_name cannot be empty.", 400, "VALIDATION_ERROR");
      }
      userUpdates.full_name = fullName;
    }
    if (phone !== undefined) userUpdates.phone = phone;

    const clientUpdates: Record<string, string | null> = {};
    if (district !== undefined) clientUpdates.district = district;
    if (address !== undefined) clientUpdates.address = address;

    if (
      Object.keys(userUpdates).length === 0 &&
      Object.keys(clientUpdates).length === 0
    ) {
      throw new AppError(
        "No valid fields provided for update.",
        400,
        "VALIDATION_ERROR",
      );
    }

    const admin = createAdminSupabaseClient();

    if (Object.keys(userUpdates).length > 0) {
      const { error: userUpdateError } = await admin
        .from("users")
        .update(userUpdates)
        .eq("user_id", user.user_id);

      if (userUpdateError) {
        console.error("[PATCH /api/client/profile] users update error:", {
          code: userUpdateError.code,
          message: userUpdateError.message,
          details: userUpdateError.details,
          hint: userUpdateError.hint,
        });
        throw new AppError(
          `Failed to update user profile (${userUpdateError.code ?? "DB_ERROR"}: ${userUpdateError.message}).`,
          500,
          "INTERNAL_ERROR",
        );
      }
    }

    if (Object.keys(clientUpdates).length > 0 && user.client_id) {
      const { error: clientUpdateError } = await admin
        .from("clients")
        .update(clientUpdates)
        .eq("client_id", user.client_id)
        .eq("user_id", user.user_id);

      if (clientUpdateError) {
        console.error("[PATCH /api/client/profile] clients update error:", {
          code: clientUpdateError.code,
          message: clientUpdateError.message,
          details: clientUpdateError.details,
          hint: clientUpdateError.hint,
        });
        throw new AppError(
          `Failed to update client profile (${clientUpdateError.code ?? "DB_ERROR"}: ${clientUpdateError.message}).`,
          500,
          "INTERNAL_ERROR",
        );
      }
    }

    return apiOk({ updated: true });
  } catch (error) {
    return handleApiError(error);
  }
}
