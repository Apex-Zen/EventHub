import { CHAT_PAGE_SIZE, MAX_CHAT_PAGE_SIZE, MAX_MESSAGE_LENGTH, MAX_READ_IDS } from "@/lib/vendor-limits";
import { AppError } from "@/lib/server/errors";
import { isRecord, requireUuid } from "@/lib/server/validation";

export function invalid(): never {
  throw new AppError("Invalid chat request.", 400, "VALIDATION_ERROR");
}

function timestamp(value: unknown): value is string {
  if (typeof value !== "string" ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(value)) return false;
  const day = value.slice(0, 10);
  return !day.startsWith("0000") && Number.isFinite(Date.parse(value)) &&
    new Date(day).toISOString().slice(0, 10) === day;
}

export function argsFor(action: "read" | "send" | "messages", body: Record<string, unknown>) {
  const fields = action === "read" ? ["message_ids"] : action === "send" ? ["message_text"]
    : ["limit", "before_sent_at", "before_message_id"];
  if (Object.keys(body).some(key => !fields.includes(key))) invalid();
  if (action === "read") {
    const ids = body.message_ids;
    if (!Array.isArray(ids) || !ids.length || ids.length > MAX_READ_IDS) invalid();
    return { p_message_ids: ids.map(id => requireUuid(id, "message_id")) };
  }
  if (action === "send") {
    const text = typeof body.message_text === "string" ? body.message_text.trim() : "";
    if (!text || text.includes("\0") || Array.from(text).length > MAX_MESSAGE_LENGTH) invalid();
    return { p_message_text: text };
  }
  const { limit = CHAT_PAGE_SIZE, before_sent_at: time, before_message_id: id } = body;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > MAX_CHAT_PAGE_SIZE) invalid();
  if (time === undefined && id === undefined) {
    return { p_limit: limit, p_before_sent_at: null, p_before_message_id: null };
  }
  if (!timestamp(time)) invalid();
  return { p_limit: limit, p_before_sent_at: time, p_before_message_id: requireUuid(id, "before_message_id") };
}

export function malformed(): never {
  throw new AppError("Could not confirm chat data.");
}

function databaseId(value: unknown) {
  try {
    return requireUuid(value, "id");
  } catch {
    malformed();
  }
}

export function conversation(row: unknown) {
  if (!isRecord(row)) malformed();
  const { conversation_id, conversation_type, participant_names, has_client, has_team,
    latest_preview, latest_sent_at, unread_count } = row;
  if (typeof conversation_type !== "string" || !["direct", "event_group", "support", "dispute"].includes(conversation_type)
      || !Array.isArray(participant_names) || !participant_names.every(name => typeof name === "string")
      || typeof has_client !== "boolean" || typeof has_team !== "boolean"
      || (latest_preview !== null && typeof latest_preview !== "string")
      || (latest_sent_at !== null && !timestamp(latest_sent_at))
      || (latest_preview === null) !== (latest_sent_at === null)
      || typeof unread_count !== "number" || !Number.isSafeInteger(unread_count) || unread_count < 0) malformed();
  return { conversation_id: databaseId(conversation_id), conversation_type, participant_names: participant_names as string[],
    has_client, has_team, latest_preview, latest_sent_at, unread_count };
}

export function message(row: unknown) {
  if (!isRecord(row)) malformed();
  const { message_id, message_text, sender_name, is_mine, sent_at } = row;
  if (typeof message_text !== "string" || typeof sender_name !== "string" ||
      typeof is_mine !== "boolean" || !timestamp(sent_at)) malformed();
  return { message_id: databaseId(message_id), message_text, sender_name, is_mine, sent_at };
}

export type Conversation = ReturnType<typeof conversation>;
export type Message = ReturnType<typeof message>;
