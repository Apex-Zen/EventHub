import { apiOk } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { notificationError, notificationResponse } from "../../shared";

type Context = { params: Promise<{ notificationId: string }> };

export function PATCH(request: Request, { params }: Context) {
  return notificationResponse(request, async () => {
    const id = requireUuid((await params).notificationId, "notificationId").toLowerCase();
    const client = await createServerSupabaseClient();
    const { data, error } = await client.rpc("vendor_mark_notification_read", { p_notification_id: id });
    if (error) notificationError(error.code);
    if (!Array.isArray(data) || data.length !== 1 || data[0]?.notification_id !== id || data[0].is_read !== true) {
      notificationError();
    }
    return apiOk({ notification_id: id, is_read: true });
  });
}
