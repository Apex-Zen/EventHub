import { CHAT_PAGE_SIZE, QUERY_PAGE_SIZE } from "@/lib/vendor-limits";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { argsFor, conversation, invalid, malformed, message, type Conversation } from "./validation";

export type ChatContext = { params: Promise<{ conversationId: string }> };
type Action = "list" | "messages" | "send" | "read";

function checkError(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "42501") throw new AppError("Chat access denied.", 403, "FORBIDDEN");
  if (error.code === "22023") invalid();
  malformed();
}

async function run(request: Request, action: Action, context?: ChatContext) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active" || !user.vendor_id) {
    throw new AppError("Active Vendor account required.", 403, "FORBIDDEN");
  }
  const url = new URL(request.url);
  if (url.searchParams.size) invalid();
  const expected = request.headers.get("X-Expected-Vendor-Id");
  if (action !== "list" && request.headers.get("origin") !== url.origin) {
    throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
  }
  if ((action !== "list" || expected !== null) && expected !== user.vendor_id) {
    throw new AppError("Vendor session changed. Reload chat.", 409, "CONFLICT");
  }

  if (action === "list") {
    const client = await createServerSupabaseClient();
    const rows = new Map<string, Conversation>();
    let total: number | null = null;
    do {
      const offset = rows.size;
      const { data, count, error } = await client.rpc("vendor_conversations", {}, { count: "exact" })
        .order("latest_sent_at", { ascending: false, nullsFirst: false })
        .order("conversation_id").range(offset, offset + QUERY_PAGE_SIZE - 1);
      checkError(error);
      if (!Array.isArray(data) || count === null || !Number.isSafeInteger(count)) malformed();
      total ??= count;
      for (const item of data) {
        const row = conversation(item);
        rows.set(row.conversation_id, row);
      }
      if (total !== count || rows.size !== offset + data.length || rows.size > total ||
          (!data.length && rows.size < total)) malformed();
    } while (rows.size < total);
    return apiOk({ conversations: Array.from(rows.values()) });
  }

  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
  }
  const id = requireUuid((await context?.params)?.conversationId, "conversationId");
  const args = argsFor(action, await parseJsonBody(request));
  const client = await createServerSupabaseClient();
  const params = { p_conversation_id: id, ...args };
  if (args.p_message_ids) {
    const { data, error } = await client.rpc("vendor_mark_conversation_read", params);
    checkError(error);
    if (!Number.isSafeInteger(data) || data < 0 || data > args.p_message_ids.length) malformed();
    return apiOk({ changed: data });
  }
  if (args.p_message_text) {
    const { data, error } = await client.rpc("vendor_send_message", params);
    checkError(error);
    if (!Array.isArray(data) || data.length !== 1) malformed();
    const sent = message(data[0]);
    if (!sent.is_mine || sent.message_text !== args.p_message_text) malformed();
    return apiOk({ message: sent }, 201);
  }
  const { data, error, count } = await client.rpc("vendor_conversation_messages", params, { count: "exact" })
    .order("sent_at", { ascending: false }).order("message_id", { ascending: false });
  checkError(error);
  if (!Array.isArray(data) || count !== data.length || data.length > (args.p_limit ?? CHAT_PAGE_SIZE)) malformed();
  return apiOk({ messages: data.map(message) });
}

export async function chatResponse(request: Request, action: Action, context?: ChatContext) {
  const response = await run(request, action, context).catch(error =>
    handleApiError(error instanceof AppError && error.status < 500 ? error : new AppError("Could not confirm chat data.")));
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
