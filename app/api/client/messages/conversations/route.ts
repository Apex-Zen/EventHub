import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { parseJsonBody, requireUuid } from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

type ParticipantCategory = "vendor" | "team" | "client";

function inferCategory(roles: string[]): ParticipantCategory {
  if (roles.includes("vendor")) return "vendor";
  if (
    roles.includes("event_manager") ||
    roles.includes("office_staff") ||
    roles.includes("gate_staff")
  ) {
    return "team";
  }
  return "client";
}

function formatRoleLabel(roles: string[], jobTitle: string | null): string {
  if (roles.includes("event_manager")) return "Event Manager";
  if (roles.includes("office_staff")) return jobTitle || "EventHub staff";
  if (roles.includes("gate_staff")) return jobTitle || "Gate staff";
  if (roles.includes("vendor")) return "Vendor";
  return "Client";
}

export async function GET(request: Request) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(request.url);
    const filter = (searchParams.get("filter") ?? "all").trim().toLowerCase();
    const search = (searchParams.get("search") ?? "").trim().toLowerCase();

    const admin = createAdminSupabaseClient();

    // 1. Find all conversations where the authenticated user is a participant.
    const { data: myParticipations, error: partError } = await admin
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", user.user_id);

    if (partError) {
      console.error("[GET /api/client/messages/conversations] participations error:", partError);
      throw new AppError("Failed to load conversations.", 500, "INTERNAL_ERROR");
    }

    const conversationIds = (myParticipations ?? []).map((p) => p.conversation_id);
    if (conversationIds.length === 0) {
      return apiOk({ conversations: [], unreadTotal: 0 });
    }

    // 2. Load conversations, all participants, and messages in parallel.
    const [convRes, allPartsRes, msgsRes] = await Promise.all([
      admin
        .from("conversations")
        .select("conversation_id, conversation_type, created_at")
        .in("conversation_id", conversationIds),
      admin
        .from("conversation_participants")
        .select("conversation_id, user_id")
        .in("conversation_id", conversationIds),
      admin
        .from("messages")
        .select("message_id, conversation_id, sender_id, message_text, sent_at")
        .in("conversation_id", conversationIds)
        .order("sent_at", { ascending: false }),
    ]);

    if (convRes.error || allPartsRes.error || msgsRes.error) {
      console.error("[GET /api/client/messages/conversations] query error:", {
        convError: convRes.error,
        partsError: allPartsRes.error,
        msgsError: msgsRes.error,
      });
      throw new AppError("Failed to load conversations.", 500, "INTERNAL_ERROR");
    }

    const otherUserIds = Array.from(
      new Set(
        (allPartsRes.data ?? [])
          .map((p) => p.user_id)
          .filter((uid) => uid !== user.user_id),
      ),
    );

    const userMap = new Map<
      string,
      {
        full_name: string;
        profile_image: string | null;
        roles: string[];
        vendor_id: string | null;
        business_name: string | null;
        job_title: string | null;
      }
    >();

    if (otherUserIds.length > 0) {
      const [usersRes, rolesRes, vendorsRes, staffRes] = await Promise.all([
        admin
          .from("users")
          .select("user_id, full_name, profile_image")
          .in("user_id", otherUserIds),
        admin
          .from("user_roles")
          .select("user_id, roles(role_name)")
          .in("user_id", otherUserIds),
        admin
          .from("vendors")
          .select("vendor_id, user_id, business_name")
          .in("user_id", otherUserIds),
        admin
          .from("staff_profiles")
          .select("user_id, job_title")
          .in("user_id", otherUserIds),
      ]);

      const rolesByUser = new Map<string, string[]>();
      for (const r of (rolesRes.data ?? []) as Array<{
        user_id: string;
        roles?: { role_name?: string } | Array<{ role_name?: string }> | null;
      }>) {
        const list = rolesByUser.get(r.user_id) ?? [];
        if (Array.isArray(r.roles)) {
          for (const item of r.roles) {
            if (item?.role_name) list.push(item.role_name);
          }
        } else if (r.roles?.role_name) {
          list.push(r.roles.role_name);
        }
        rolesByUser.set(r.user_id, list);
      }

      const vendorByUser = new Map<string, { vendor_id: string; business_name: string }>();
      for (const v of vendorsRes.data ?? []) {
        vendorByUser.set(v.user_id, {
          vendor_id: v.vendor_id,
          business_name: v.business_name,
        });
      }

      const staffByUser = new Map<string, string>();
      for (const s of staffRes.data ?? []) {
        staffByUser.set(s.user_id, s.job_title);
      }

      for (const u of usersRes.data ?? []) {
        const vInfo = vendorByUser.get(u.user_id);
        userMap.set(u.user_id, {
          full_name: u.full_name,
          profile_image: u.profile_image,
          roles: rolesByUser.get(u.user_id) ?? [],
          vendor_id: vInfo?.vendor_id ?? null,
          business_name: vInfo?.business_name ?? null,
          job_title: staffByUser.get(u.user_id) ?? null,
        });
      }
    }

    const lastMsgByConv = new Map<
      string,
      { message_text: string; sent_at: string; sender_id: string }
    >();
    for (const m of msgsRes.data ?? []) {
      if (!lastMsgByConv.has(m.conversation_id)) {
        lastMsgByConv.set(m.conversation_id, m);
      }
    }

    let items = (convRes.data ?? []).map((conv) => {
      const otherIds = (allPartsRes.data ?? [])
        .filter((p) => p.conversation_id === conv.conversation_id && p.user_id !== user.user_id)
        .map((p) => p.user_id);
      const primaryOther = otherIds.length > 0 ? userMap.get(otherIds[0]) : undefined;
      const roles = primaryOther?.roles ?? [];
      const category = inferCategory(roles);
      const displayName =
        primaryOther?.business_name || primaryOther?.full_name || "EventHub User";
      const lastMsg = lastMsgByConv.get(conv.conversation_id);

      return {
        id: conv.conversation_id,
        conversationType: conv.conversation_type,
        participantUserId: otherIds[0] ?? null,
        vendorId: primaryOther?.vendor_id ?? null,
        name: displayName,
        roleOrCategory: primaryOther?.vendor_id
          ? "Vendor"
          : formatRoleLabel(roles, primaryOther?.job_title ?? null),
        avatarSrc: primaryOther?.profile_image ?? null,
        category: primaryOther?.vendor_id ? "vendor" : category,
        lastMessage: lastMsg?.message_text ?? "No messages yet.",
        lastMessageAt: lastMsg?.sent_at ?? conv.created_at,
        unreadCount: 0,
      };
    });

    // Sort newest first and deduplicate by participantUserId
    items.sort(
      (a, b) =>
        new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime(),
    );
    const seenParticipants = new Set<string>();
    items = items.filter((item) => {
      if (!item.participantUserId) return true;
      if (seenParticipants.has(item.participantUserId)) return false;
      seenParticipants.add(item.participantUserId);
      return true;
    });

    if (filter === "vendors") {
      items = items.filter((item) => item.category === "vendor");
    } else if (filter === "team") {
      items = items.filter((item) => item.category === "team");
    } else if (filter === "unread") {
      items = items.filter((item) => item.unreadCount > 0);
    }

    if (search) {
      items = items.filter(
        (item) =>
          item.name.toLowerCase().includes(search) ||
          item.lastMessage.toLowerCase().includes(search) ||
          item.roleOrCategory.toLowerCase().includes(search),
      );
    }

    return apiOk({
      conversations: items,
      unreadTotal: 0,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth();
    const body = await parseJsonBody(request);
    const admin = createAdminSupabaseClient();

    let recipientUserId: string | null = null;
    if (typeof body.recipientUserId === "string" && body.recipientUserId.trim()) {
      recipientUserId = requireUuid(body.recipientUserId, "recipientUserId");
    } else if (typeof body.vendorId === "string" && body.vendorId.trim()) {
      const vendorId = requireUuid(body.vendorId, "vendorId");
      const { data: vendor } = await admin
        .from("vendors")
        .select("user_id")
        .eq("vendor_id", vendorId)
        .maybeSingle();
      if (!vendor?.user_id) {
        throw new AppError("Vendor not found.", 404, "NOT_FOUND");
      }
      recipientUserId = vendor.user_id;
    }

    if (!recipientUserId) {
      throw new AppError(
        "recipientUserId or vendorId is required.",
        400,
        "VALIDATION_ERROR",
      );
    }

    if (recipientUserId === user.user_id) {
      throw new AppError(
        "You cannot start a conversation with yourself.",
        400,
        "VALIDATION_ERROR",
      );
    }

    // Check if recipient user exists
    const { data: recipient } = await admin
      .from("users")
      .select("user_id")
      .eq("user_id", recipientUserId)
      .maybeSingle();
    if (!recipient) {
      throw new AppError("Recipient user not found.", 404, "NOT_FOUND");
    }

    // Check if a direct conversation already exists between both users.
    const { data: myConvs } = await admin
      .from("conversation_participants")
      .select("conversation_id")
      .eq("user_id", user.user_id);
    const myConvIds = (myConvs ?? []).map((c) => c.conversation_id);

    if (myConvIds.length > 0) {
      const { data: shared } = await admin
        .from("conversation_participants")
        .select("conversation_id")
        .eq("user_id", recipientUserId)
        .in("conversation_id", myConvIds)
        .limit(1)
        .maybeSingle();

      if (shared?.conversation_id) {
        return apiOk({ conversationId: shared.conversation_id, existing: true });
      }
    }

    // Create new conversation and add both participants server-side
    // (conv_participants_insert RLS policy is intentionally disabled).
    const { data: conv, error: convError } = await admin
      .from("conversations")
      .insert({ conversation_type: "direct" })
      .select("conversation_id")
      .single();

    if (convError || !conv) {
      console.error("[POST /api/client/messages/conversations] conv error:", convError);
      throw new AppError("Failed to create conversation.", 500, "INTERNAL_ERROR");
    }

    const { error: partError } = await admin
      .from("conversation_participants")
      .insert([
        { conversation_id: conv.conversation_id, user_id: user.user_id },
        { conversation_id: conv.conversation_id, user_id: recipientUserId },
      ]);

    if (partError) {
      console.error("[POST /api/client/messages/conversations] participants error:", partError);
      await admin.from("conversations").delete().eq("conversation_id", conv.conversation_id);
      throw new AppError("Failed to add participants.", 500, "INTERNAL_ERROR");
    }

    return apiOk({ conversationId: conv.conversation_id, existing: false }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
