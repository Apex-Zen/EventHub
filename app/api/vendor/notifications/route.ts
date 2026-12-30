import { QUERY_PAGE_SIZE } from "@/lib/vendor-limits";
import { apiOk } from "@/lib/server/response";
import { isRecord, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { notificationError, notificationResponse } from "./shared";

function readRow(row: unknown) {
  if (!isRecord(row)) notificationError();
  const { notification_id, title, message, notification_type, is_read, created_at } = row;
  let id: string;
  try {
    id = requireUuid(notification_id, "notification_id");
  } catch {
    notificationError();
  }
  if (typeof title !== "string" || typeof message !== "string" || typeof notification_type !== "string" ||
      typeof is_read !== "boolean" || typeof created_at !== "string" || !Number.isFinite(Date.parse(created_at))) {
    notificationError();
  }
  return { notification_id: id, title, message, notification_type, is_read, created_at };
}

export function GET(request: Request) {
  return notificationResponse(request, async () => {
    const client = await createServerSupabaseClient();
    const rows = new Map<string, ReturnType<typeof readRow>>();
    let total: number | null = null;
    do {
      const offset = rows.size;
      const { data, count, error } = await client.rpc("vendor_notifications", {}, { count: "exact" })
        .order("created_at", { ascending: false }).order("notification_id", { ascending: false })
        .range(offset, offset + QUERY_PAGE_SIZE - 1);
      if (error) notificationError(error.code);
      if (!Array.isArray(data) || count === null || !Number.isSafeInteger(count)) notificationError();
      total ??= count;
      for (const raw of data) {
        const row = readRow(raw);
        rows.set(row.notification_id, row);
      }
      // Short pages can be legitimate. Reject count changes, duplicate rows and stalled reads.
      if (count !== total || rows.size > total || rows.size !== offset + data.length ||
          (rows.size < total && !data.length)) notificationError();
    } while (rows.size < total);

    const notifications = Array.from(rows.values());
    return apiOk({ notifications, unread_count: notifications.filter(row => !row.is_read).length });
  });
}
