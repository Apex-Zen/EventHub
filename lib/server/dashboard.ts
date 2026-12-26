import type { createServerSupabaseClient } from "@/lib/supabase/server";
import type { SessionUser } from "./auth";
import { endpoint } from "./account";
import { requireAuth, requireRole } from "./auth";
import { AppError } from "./errors";
import { apiOk } from "./response";
import { requireNonEmptyString } from "./validation";

export function dashboard(role: "client" | "vendor") {
  return endpoint(async (client) => {
    const user = await requireAuth();
    return apiOk(await readDashboard(client,user,role));
  });
}

export async function readDashboard(
  client: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  user: SessionUser, role: "client" | "vendor",
) {
    requireRole(user, role);
    if (
      user.account_status !== "active" ||
      !(role === "client" ? user.client_id : user.vendor_id)
    )
      throw new AppError("Active profile required.", 403, "FORBIDDEN");
    const { data, error } = await client.rpc("account_dashboard", {
      p_role: role,
    });
    if (error || !data) throw new AppError("Dashboard unavailable.");
    return { userName: user.full_name, ...data };
}

export function profile(role: "client" | "vendor", update = false) {
  return endpoint(async (client, body) => {
    const user = await requireAuth();
    requireRole(user, role);
    const id = role === "client" ? user.client_id : user.vendor_id;
    if (user.account_status !== "active" || !id)
      throw new AppError("Active profile required.", 403, "FORBIDDEN");
    const fields =
      role === "client"
        ? ["district", "address"]
        : ["district", "business_name", "description"];
    const table = client.from(role + "s");
    const patch: Record<string, string> = {};
    if (update) {
      for (const [key, value] of Object.entries(body)) {
        if (!fields.includes(key))
          throw new AppError(
            "Unsupported profile field.",
            400,
            "VALIDATION_ERROR",
          );
        patch[key] = requireNonEmptyString(
          value,
          key,
          key === "district" ? 100 : key === "business_name" ? 255 : 2000,
        );
      }
      if (!Object.keys(patch).length)
        throw new AppError("No changes supplied.", 400, "BAD_REQUEST");
    }
    const query = update ? table.update(patch) : table;
    const { data, error } = await query
      .select("*")
      .eq(role + "_id", id)
      .eq("user_id", user.user_id)
      .single();
    if (error) throw new AppError("Profile unavailable.");
    return apiOk({ user, profile: data });
  });
}
