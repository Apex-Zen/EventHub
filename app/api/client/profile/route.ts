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

    const [userRes, clientRes, eventCountRes, authRes] = await Promise.all([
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
      supabase.auth.getUser(),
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

    const authUser = authRes.data?.user ?? null;
    const identities = authUser?.identities ?? [];
    const googleConnected = identities.some((id) => id.provider === "google");
    const hasPassword = identities.some((id) => id.provider === "email");
    const passwordUpdatedAt =
      typeof authUser?.user_metadata?.password_updated_at === "string"
        ? authUser.user_metadata.password_updated_at
        : null;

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
        security: {
          googleConnected,
          hasPassword,
          passwordUpdatedAt,
        },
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

    const supabase = await createServerSupabaseClient();

    if (Object.keys(userUpdates).length > 0) {
      const { data: updatedUser, error: userUpdateError } = await supabase
        .from("users")
        .update(userUpdates)
        .eq("user_id", user.user_id)
        .select("user_id")
        .maybeSingle();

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
      if (!updatedUser) {
        throw new AppError(
          "Unable to update the authenticated user's profile.",
          403,
          "FORBIDDEN",
        );
      }
    }

    if (Object.keys(clientUpdates).length > 0 && user.client_id) {
      const { error: clientUpdateError } = await supabase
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

export async function DELETE(request: Request) {
  try {
    const user = await requireAuth();
    requireAnyRole(user, ["client", "event_manager"]);

    const body = await parseJsonBody(request);
    const supabase = await createServerSupabaseClient();
    const { data: authData } = await supabase.auth.getUser();
    const identities = authData?.user?.identities ?? [];
    const hasPasswordIdentity = identities.some((id) => id.provider === "email");

    if (hasPasswordIdentity) {
      const password =
        typeof body.password === "string" ? body.password : "";
      if (!password) {
        throw new AppError(
          "Please enter your current password to delete your account.",
          400,
          "VALIDATION_ERROR",
        );
      }
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password,
      });
      if (reauthError) {
        throw new AppError(
          "Incorrect password. Account deletion cancelled.",
          401,
          "UNAUTHENTICATED",
        );
      }
    } else {
      const confirmation =
        typeof body.confirmation === "string" ? body.confirmation.trim() : "";
      if (
        confirmation !== "DELETE" &&
        confirmation.toLowerCase() !== user.email.toLowerCase()
      ) {
        throw new AppError(
          `Please type "DELETE" or your email (${user.email}) to confirm account deletion.`,
          400,
          "VALIDATION_ERROR",
        );
      }
    }

    const admin = createAdminSupabaseClient();

    // 1. Best-effort cleanup of uploaded avatar files in profile-images bucket.
    const { data: files } = await admin.storage
      .from("profile-images")
      .list(user.user_id);
    if (Array.isArray(files) && files.length > 0) {
      const paths = files.map((f) => `${user.user_id}/${f.name}`);
      await admin.storage.from("profile-images").remove(paths);
    }

    // 2. Try hard-deleting public.clients and public.users.
    //    If FK constraints (e.g., existing events/bookings) block deletion,
    //    safely deactivate the account instead.
    let deactivatedOnly = false;
    if (user.client_id) {
      const { error: clientDelErr } = await admin
        .from("clients")
        .delete()
        .eq("client_id", user.client_id)
        .eq("user_id", user.user_id);
      if (clientDelErr) {
        if (clientDelErr.code === "23503") {
          deactivatedOnly = true;
        } else {
          console.error("[DELETE /api/client/profile] clients delete error:", clientDelErr);
          throw new AppError("Failed to delete client record.", 500, "INTERNAL_ERROR");
        }
      }
    }

    if (deactivatedOnly) {
      const { error: deactivateErr } = await admin
        .from("users")
        .update({ account_status: "deactivated", profile_image: null })
        .eq("user_id", user.user_id);
      if (deactivateErr) {
        console.error("[DELETE /api/client/profile] deactivate error:", deactivateErr);
        throw new AppError("Failed to deactivate account.", 500, "INTERNAL_ERROR");
      }
    } else {
      const { error: userDelErr } = await admin
        .from("users")
        .delete()
        .eq("user_id", user.user_id);
      if (userDelErr) {
        if (userDelErr.code === "23503") {
          deactivatedOnly = true;
          await admin
            .from("users")
            .update({ account_status: "deactivated", profile_image: null })
            .eq("user_id", user.user_id);
        } else {
          console.error("[DELETE /api/client/profile] users delete error:", userDelErr);
          throw new AppError("Failed to delete user record.", 500, "INTERNAL_ERROR");
        }
      }
    }

    // 3. Delete Supabase Auth user if not deactivated-only.
    if (!deactivatedOnly && user.auth_user_id) {
      const { error: authDelErr } = await admin.auth.admin.deleteUser(
        user.auth_user_id,
      );
      if (authDelErr) {
        console.error("[DELETE /api/client/profile] auth delete error:", authDelErr);
      }
    }

    // 4. Sign out current session cookie.
    await supabase.auth.signOut();

    return apiOk({ deleted: true, deactivatedOnly });
  } catch (error) {
    return handleApiError(error);
  }
}
