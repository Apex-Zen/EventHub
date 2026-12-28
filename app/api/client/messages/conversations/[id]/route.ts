import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  parseJsonBody,
  requireNonEmptyString,
  requireUuid,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

async function verifyParticipant(
  admin: ReturnType<typeof createAdminSupabaseClient>,
  conversationId: string,
  userId: string,
) {
  const { data, error } = await admin
    .from("conversation_participants")
    .select("participant_id")
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new AppError("Failed to verify conversation access.", 500, "INTERNAL_ERROR");
  }
  if (!data) {
    throw new AppError(
      "You do not have permission to access this conversation.",
      403,
      "FORBIDDEN",
    );
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth();
    const { id: rawId } = await context.params;
    const conversationId = requireUuid(rawId, "conversationId");

    const admin = createAdminSupabaseClient();
    await verifyParticipant(admin, conversationId, user.user_id);

    const { data: messages, error: msgsError } = await admin
      .from("messages")
      .select("message_id, conversation_id, sender_id, message_text, sent_at")
      .eq("conversation_id", conversationId)
      .order("sent_at", { ascending: true });

    if (msgsError) {
      console.error("[GET /api/client/messages/conversations/[id]] error:", msgsError);
      throw new AppError("Failed to load messages.", 500, "INTERNAL_ERROR");
    }

    return apiOk({
      conversationId,
      currentUserId: user.user_id,
      messages: (messages ?? []).map((m) => ({
        id: m.message_id,
        senderId: m.sender_id,
        sender: m.sender_id === user.user_id ? "user" : "vendor",
        text: m.message_text,
        timestamp: m.sent_at,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireAuth();
    const { id: rawId } = await context.params;
    const conversationId = requireUuid(rawId, "conversationId");

    const body = await parseJsonBody(request);
    const text = requireNonEmptyString(
      body.message_text ?? body.text ?? body.message,
      "message",
      4000,
    );

    const admin = createAdminSupabaseClient();
    await verifyParticipant(admin, conversationId, user.user_id);

    const { data: created, error: insertError } = await admin
      .from("messages")
      .insert({
        conversation_id: conversationId,
        sender_id: user.user_id,
        message_text: text,
      })
      .select("message_id, conversation_id, sender_id, message_text, sent_at")
      .single();

    if (insertError || !created) {
      console.error("[POST /api/client/messages/conversations/[id]] error:", insertError);
      throw new AppError("Failed to send message.", 500, "INTERNAL_ERROR");
    }

    return apiOk(
      {
        message: {
          id: created.message_id,
          senderId: created.sender_id,
          sender: "user",
          text: created.message_text,
          timestamp: created.sent_at,
        },
      },
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
