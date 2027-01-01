import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("manager_package_queue");
    if (error) {
      if (error.code === "42501") {
        throw new AppError("Package review access denied.", 403, "FORBIDDEN");
      }
      throw new AppError("Failed to retrieve package requests.", 500, "INTERNAL_ERROR");
    }
    if (!Array.isArray(data)) {
      throw new AppError("Could not confirm package requests.", 500, "INTERNAL_ERROR");
    }
    return apiOk({ packages: data });
  } catch (error) {
    return handleApiError(error);
  }
}
