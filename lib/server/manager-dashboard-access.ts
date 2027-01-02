import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

// Only the fixed dashboard queries may use this client. Check the same
// cross-event and review permissions as the corresponding row policies.
export async function managerDashboardReader() {
  const user = await requireAuth();
  requireRole(user, "event_manager");
  if (user.account_status !== "active") {
    throw new AppError("Account is inactive.", 403, "ACCOUNT_INACTIVE");
  }
  const db = createAdminSupabaseClient();
  const required = ["events.manage_all", "vendors.review", "disputes.manage"];
  const { data, error } = await db
    .from("role_permissions")
    .select("roles!inner(role_name),permissions!inner(permission_name)")
    .eq("roles.role_name", "event_manager")
    .in("permissions.permission_name", required);
  if (error) throw new AppError("Could not verify dashboard permissions.");
  const granted = new Set((data ?? []).flatMap(row =>
    [row.permissions].flat().map(permission => permission.permission_name)
  ));
  if (!required.every(name => granted.has(name))) {
    throw new AppError("Dashboard access is restricted.", 403, "FORBIDDEN");
  }
  return db;
}
