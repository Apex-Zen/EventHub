import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  isRecord, parseJsonBody, parsePagination, requireEmail, requireNonEmptyString, requireUuid,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

function invalid(message: string): never {
  throw new AppError(message, 400, "VALIDATION_ERROR");
}

function missing(): never {
  throw new AppError("Staff resource not found.", 404, "NOT_FOUND");
}

function check(error: { code: string } | null) {
  if (!error) return;
  if (error.code === "P0002") missing();
  if (error.code === "42501") throw new AppError("Access denied.", 403, "FORBIDDEN");
  if (["P4090", "23505"].includes(error.code)) {
    throw new AppError("Operation conflicts with the current state.", 409, "CONFLICT");
  }
  throw new AppError("Staff operation failed.");
}

function phone(input: unknown) {
  const value = requireNonEmptyString(input, "phone", 32).replace(/[ ()-]/g, "");
  if (!/^\+?\d{7,15}$/.test(value)) invalid("Invalid phone number.");
  return value;
}

function batch(value: unknown): unknown[] {
  if (!Array.isArray(value) || !value.length || value.length > 100) invalid("Provide 1–100 entries.");
  return value;
}

function channel(input: Record<string, unknown>) {
  const name = input.channel;
  if (name === "vendor") return { channel: name, vendor_id: requireUuid(input.vendor_id, "vendor_id") };
  if (name === "client" || name === "staff") return { channel: name };
  invalid("Invalid chat channel.");
}

function eventPayload(op: string, input: Record<string, unknown>, userId: string) {
  const field = (key: string, max: number) => requireNonEmptyString(input[key], key, max);
  switch (op) {
    case "messages": return channel(input);
    case "write_messages": return { ...channel(input), body: field("body", 4000) };
    case "write_tasks": {
      const time = field("time", 5);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) invalid("Expected HH:mm.");
      return { time, task: field("task", 255), who: field("who", 150) };
    }
    case "write_task_status":
      if (typeof input.done !== "boolean") invalid("Expected a boolean done value.");
      return { id: requireUuid(input.id, "id"), done: input.done };
    case "write_guests":
      return { guests: batch(input.guests).map(g => {
        if (!isRecord(g)) invalid("Invalid guest.");
        return {
          name: requireNonEmptyString(g.name, "name", 255),
          phone: phone(g.phone ?? g.whatsapp),
          email: g.email == null ? null : requireEmail(g.email),
        };
      }) };
    case "write_invitations":
      if (input.channel !== "sms" && input.channel !== "whatsapp") invalid("Invalid delivery channel.");
      return {
        channel: input.channel, template: field("template", 1600),
        guest_ids: batch(input.guest_ids).map(id => requireUuid(id, "guest_id")),
      };
    case "write_incidents": {
      const attachment = input.attachment == null ? null : field("attachment", 200);
      if (attachment && (!attachment.startsWith(userId + "/") ||
        !/^[\da-f-]+\/[\w-]+\.(jpg|jpeg|png|mp4)$/i.test(attachment))) invalid("Invalid attachment path.");
      return { title: field("title", 100), detail: field("detail", 4000), attachment };
    }
    default: return {};
  }
}

const reads = ["dashboard", "tasks", "vendors", "activity", "guests", "invitations", "messages", "incidents"];
const creates = ["tasks", "guests", "invitations", "messages", "incidents", "completion"];

export async function staffRequest(request: Request, path: string[]) {
  try {
    const user = await requireAuth();
    requireRole(user, "office_staff");
    if (!user.staff_id || user.account_status !== "active") {
      throw new AppError("Inactive staff account.", 403, "ACCOUNT_INACTIVE");
    }
    const db = createAdminSupabaseClient();
    const params = new URL(request.url).searchParams;
    const { page, limit, offset } = parsePagination(params);
    if (offset > 2147483500) invalid("Page is too large.");
    const end = offset + limit - 1;
    const method = request.method;
    const [section, id, resource, taskId] = path;

    if (section === "events" && path.length >= 3) {
      const eid = requireUuid(id, "eventId");
      let op: string;
      let input: Record<string, unknown> = {};
      if (method === "GET" && path.length === 3 && reads.includes(resource)) {
        op = resource;
        input = Object.fromEntries(params);
      } else if (method === "POST" && path.length === 3 && creates.includes(resource)) {
        op = "write_" + resource;
        if (resource !== "completion") input = await parseJsonBody(request);
      } else if (method === "PATCH" && path.length === 4 && resource === "tasks") {
        op = "write_task_status";
        input = { ...await parseJsonBody(request), id: taskId };
      } else missing();

      const { data, error } = await db.rpc("staff_event", {
        actor: user.user_id, eid, op, payload: eventPayload(op, input, user.user_id),
        skip_rows: offset, page_size: limit,
      });
      check(error);
      return apiOk(Array.isArray(data) ? { [resource]: data, page, limit } : data,
        method === "POST" && resource !== "completion" ? 201 : 200);
    }

    const profile = await db.from("staff_profiles").select("staff_id,job_title,department")
      .eq("staff_id", user.staff_id).eq("user_id", user.user_id).eq("staff_status", "active").maybeSingle();
    check(profile.error);
    if (!profile.data) throw new AppError("Inactive staff profile.", 403, "ACCOUNT_INACTIVE");

    if (section === "uploads" && path.length === 1 && method === "POST") {
      const { purpose, extension } = await parseJsonBody(request);
      if (purpose !== "profile" && purpose !== "incident") invalid("Invalid upload purpose.");
      if (typeof extension !== "string" || !["jpg", "jpeg", "png", "mp4"].includes(extension)
        || (purpose === "profile" && extension === "mp4")) invalid("Invalid file type.");
      const key = user.user_id + "/" + crypto.randomUUID() + "." + extension;
      const { data, error } = await db.storage.from("staff-media").createSignedUploadUrl(key);
      if (error || !data) throw new AppError("Could not prepare upload.");
      return apiOk({ path: key, signedUrl: data.signedUrl }, 201);
    }
    if (section === "profile" && path.length === 1) {
      if (method === "GET") {
        const { full_name, phone, email, profile_image } = user;
        return apiOk({ ...profile.data, full_name, phone, email, profile_image });
      }
      if (method === "PATCH") {
        const body = await parseJsonBody(request);
        const patch: Record<string, string | null> = {};
        if ("phone" in body) patch.phone = phone(body.phone);
        if ("full_name" in body) patch.full_name = requireNonEmptyString(body.full_name, "full_name");
        if ("profile_image" in body) {
          const image = body.profile_image;
          if (image !== null && (typeof image !== "string" || !image.startsWith(user.user_id + "/")
            || !/^[\da-f-]+\/[\w-]+\.(jpg|jpeg|png)$/i.test(image))) invalid("Invalid profile image path.");
          patch.profile_image = image;
        }
        if (!Object.keys(patch).length) invalid("No editable fields supplied.");
        const { data, error } = await db.from("users").update(patch).eq("user_id", user.user_id)
          .select("full_name,phone,profile_image").single();
        check(error);
        return apiOk(data);
      }
    }
    if (section === "events" && path.length === 1 && method === "GET") {
      const { data, error } = await db.from("event_staff_assignments")
        .select("assignment_id,duty,assignment_status,events(event_id,event_name,event_date,start_time,end_time,venue,event_visibility,event_status)")
        .eq("staff_id", user.staff_id).neq("assignment_status", "cancelled")
        .order("assignment_id").range(offset, end);
      check(error);
      return apiOk({ assignments: data, page, limit });
    }
    if (section === "notifications") {
      if (method === "GET" && path.length === 1) {
        const { data, error } = await db.from("notifications")
          .select("notification_id,title,message,notification_type,is_read,created_at")
          .eq("user_id", user.user_id).order("created_at", { ascending: false })
          .order("notification_id").range(offset, end);
        check(error);
        return apiOk({ notifications: data, page, limit });
      }
      if (method === "PATCH" && path.length === 2) {
        let query = db.from("notifications").update({ is_read: true }, { count: "exact" }).eq("user_id", user.user_id);
        if (id !== "all") query = query.eq("notification_id", requireUuid(id, "notificationId"));
        const { count, error } = await query;
        check(error);
        if (id !== "all" && !count) missing();
        return apiOk({ updated: count });
      }
    }
    missing();
  } catch (error) {
    return handleApiError(error);
  }
}
