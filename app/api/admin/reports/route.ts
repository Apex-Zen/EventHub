import { requireAuth, requireRole } from "@/lib/server/auth";
import { apiError, apiOk, handleApiError } from "@/lib/server/response";
import {
  parseJsonBody,
  requireUuid,
  requireNonEmptyString,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

async function report(request: Request) {
  try {
    const user = await requireAuth();
    requireRole(user, "event_manager");
    const args: Record<string, unknown> = { actor: user.user_id };
    if (request.method === "GET") {
      const op = new URL(request.url).searchParams.get("view") ?? "";
      if (!["events", "disputes", "audit"].includes(op))
        return apiError("Invalid report.");
      args.op = op;
    } else {
      const b = await parseJsonBody(request);
      const op = requireNonEmptyString(b.op, "Action", 15);
      if (
        !["request", "refund", "dismiss"].includes(op) ||
        typeof b.version !== "number" ||
        !Number.isSafeInteger(b.version)
      )
        return apiError("Invalid decision.");
      if (op === "refund") {
        if (
          typeof b.amount !== "string" ||
          !/^\d{1,10}(\.\d{1,2})?$/.test(b.amount) ||
          Number(b.amount) <= 0
        )
          return apiError("Invalid refund amount.");
        args.amount_lkr = b.amount;
      }
      Object.assign(args, {
        op,
        target: requireUuid(b.id, "Dispute"),
        party: requireUuid(b.vendor, "Vendor"),
        expected: b.version,
        reason: requireNonEmptyString(b.reason, "Reason", 1500),
      });
    }
    const { data, error } = await createAdminSupabaseClient().rpc(
      "manager_reports",
      args,
    );
    if (!error) return apiOk(data);
    if (error.code === "42501")
      return apiError("Manager access required.", 403, "FORBIDDEN");
    if (error.code === "22023")
      return apiError(
        "Check the held balance and any pending refund for this vendor.",
      );
    if (["40001", "P0002"].includes(error.code))
      return apiError(
        "Case or vendor changed. Refresh before continuing.",
        409,
      );
    return apiError("Manager reports unavailable. Check migration 026.", 503);
  } catch (error) {
    return handleApiError(error);
  }
}
export { report as GET, report as POST };
