import { apiOk } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { notificationError, notificationResponse } from "../shared";

export function PATCH(request: Request) {
  return notificationResponse(request, async () => {
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_mark_all_notifications_read");
    if (error) notificationError(error.code);
    if (!Number.isSafeInteger(data) || data < 0) notificationError();
    return apiOk({ updated_count: data });
  });
}
