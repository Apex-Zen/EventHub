import { createHash, randomBytes } from "node:crypto";
import { requireAuth, requireAnyRole, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  parseJsonBody,
  parsePagination,
  requireUuid,
  requireNonEmptyString,
  requireEmail,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

type Operation = "list" | "issue" | "cancel" | "read" | "respond" | "admit";
const digest = (code: string) =>
  createHash("sha256").update(code).digest("hex");
function bad(): never {
  throw new AppError("Invalid guest request.", 400, "VALIDATION_ERROR");
}
function timestamp(value: unknown) {
  const s = requireNonEmptyString(value, "timestamp", 40);
  if (
    !/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(s) ||
    !Number.isFinite(Date.parse(s))
  )
    bad();
  return new Date(s).toISOString();
}
async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await createAdminSupabaseClient().rpc(name, args);
  if (!error) return data;
  if (error.message === "missing")
    throw new AppError("Invitation or event unavailable.", 404, "NOT_FOUND");
  if (error.message === "forbidden")
    throw new AppError("Gate assignment required.", 403, "FORBIDDEN");
  if (error.message === "unavailable" || error.code === "23505")
    throw new AppError(
      "Check the gate, dates and invitation status.",
      409,
      "CONFLICT",
    );
  throw new AppError("Guest service unavailable.", 503);
}
export async function invitationState(code: string, answer?: "yes" | "no") {
  if (
    !/^[A-Za-z0-9_-]{32}$/.test(code) ||
    (answer !== undefined && answer !== "yes" && answer !== "no")
  )
    bad();
  return rpc("guest_reply", {
    digest: digest(code),
    reply: answer ?? null,
    new_pass: answer === "yes" ? randomBytes(12).toString("base64url") : null,
  });
}
async function run(
  op: Operation,
  req: Request,
  params: Record<string, string>,
) {
  if (
    req.method === "POST" &&
    req.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    bad();
  if (op === "read" || op === "respond") {
    const { code, answer } = await parseJsonBody(req);
    if (typeof code !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(code)) bad();
    if (op === "respond" && answer !== "yes" && answer !== "no") bad();
    return apiOk(
      await invitationState(
        code,
        op === "respond" ? (answer as "yes" | "no") : undefined,
      ),
    );
  }
  const user = await requireAuth();
  if (user.account_status !== "active")
    throw new AppError("Inactive account.", 403, "ACCOUNT_INACTIVE");
  const actor = user.user_id,
    ev = requireUuid(params.eventId, "eventId");
  if (op === "admit") {
    requireRole(user, "gate_staff");
    const { gateId, pass } = await parseJsonBody(req);
    if (typeof pass !== "string" || !/^[A-Za-z0-9_-]{16}$/.test(pass)) bad();
    const accepted = await rpc("guest_admit", {
      actor,
      ev,
      gate: requireUuid(gateId, "gateId"),
      entry_pass: pass,
    });
    return apiOk({ accepted });
  }
  requireAnyRole(user, ["client", "event_manager"]);
  const manage = (args: Record<string, unknown>) =>
    rpc("guest_manage", { actor, ev, op, args });
  if (op === "list") {
    const { page, limit, offset } = parsePagination(
      new URL(req.url).searchParams,
    );
    if (offset > 1000000) bad();
    return apiOk({
      items: await manage({ size: limit, skip: offset }),
      page,
      limit,
    });
  }
  if (op === "cancel")
    return apiOk(
      await manage({
        invitationId: requireUuid(params.invitationId, "invitationId"),
      }),
    );
  const b = await parseJsonBody(req);
  const code = randomBytes(24).toString("base64url");
  const phone =
    b.phone == null ? null : requireNonEmptyString(b.phone, "phone", 50);
  if (phone && !/^[+()0-9 -]{7,50}$/.test(phone)) bad();
  const result = await manage({
    guest: requireNonEmptyString(b.guest, "guest"),
    email: b.email == null ? null : requireEmail(b.email),
    phone,
    gateId: requireUuid(b.gateId, "gateId"),
    closesAt: timestamp(b.closesAt),
    expiresAt: timestamp(b.expiresAt),
    digest: digest(code),
  });
  return apiOk({ ...result, code, path: "/r/" + code }, 201);
}
export function guestEndpoint(op: Operation) {
  return async function handler(
    req: Request,
    ctx: { params: Promise<Record<string, string>> },
  ) {
    try {
      const response = await run(op, req, await ctx.params);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    } catch (e) {
      return handleApiError(
        e instanceof AppError
          ? e
          : new AppError("Guest service unavailable.", 503),
      );
    }
  };
}
