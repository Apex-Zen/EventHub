import { requireAuth, requireRole } from "@/lib/server/auth";
import { apiError, apiOk, handleApiError } from "@/lib/server/response";
import {
  parseJsonBody,
  requireUuid,
  requireNonEmptyString,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

async function incidents(request?: Request) {
  try {
    const user = await requireAuth();
    requireRole(user, "event_manager");
    const args: Record<string, unknown> = { actor: user.user_id, op: "list" };
    if (request) {
      const body = await parseJsonBody(request);
      const op = requireNonEmptyString(body.op, "Action", 20);
      if (
        !["backup", "update", "escalate", "resolve"].includes(op) ||
        typeof body.version !== "number" ||
        !Number.isSafeInteger(body.version) ||
        body.version < 0
      )
        return apiError("Invalid action or version.");
      args.op = op;
      args.target = requireUuid(body.id, "Incident");
      args.expected = body.version;
      if (op === "backup") {
        if (typeof body.price !== "number" || !Number.isFinite(body.price))
          return apiError("Confirm the backup price.");
        args.quoted = body.price;
        args.service = requireUuid(body.service, "Backup service");
      }
      if (op === "update" || body.note)
        args.note = requireNonEmptyString(body.note, "Message", 1000);
    }
    const { data, error } = await createAdminSupabaseClient().rpc(
      "manager_incidents",
      args,
    );
    if (error) {
      if (error.code === "42501")
        return apiError("Manager access required.", 403, "FORBIDDEN");
      if (["40001", "23505", "P0002"].includes(error.code))
        return apiError(
          "The incident or vendor changed. Refresh and try again.",
          409,
        );
      return apiError(
        "Incident service unavailable. Check the manager incidents migration.",
        503,
      );
    }
    return apiOk(data);
  } catch (error) {
    return handleApiError(error);
  }
}
export function GET() {
  return incidents();
}
export function POST(request: Request) {
  return incidents(request);
}
