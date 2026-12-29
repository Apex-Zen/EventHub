import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import {
  LIVE_EVENT_STATUS,
  PACKAGE_REVIEW_STATUS,
  PENDING_VENDOR_VERIFICATION_STATUSES,
  ACTIVE_DISPUTE_STATUSES,
  getDashboardDateBounds,
  mapPackageReviewQueue,
  mapTodayEvents,
  unavailableCommissionStats,
  type PackageReviewRecord,
  type TodayEventRecord,
} from "@/lib/server/event-manager-dashboard";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const { today, weekStart, weekEnd, dateLabel } = getDashboardDateBounds();
    const [events, packages, vendors, disputes, packageQueue, todayEvents, weekEvents] = await Promise.all([
      supabase
        .from("events")
        .select("event_id", { count: "exact", head: true })
        .eq("event_status", LIVE_EVENT_STATUS),
      supabase
        .from("packages")
        .select("package_id", { count: "exact", head: true })
        .eq("package_status", PACKAGE_REVIEW_STATUS),
      supabase
        .from("vendors")
        .select("vendor_id", { count: "exact", head: true })
        .in("verification_status", [...PENDING_VENDOR_VERIFICATION_STATUSES]),
      supabase
        .from("disputes")
        .select("dispute_id", { count: "exact", head: true })
        .in("dispute_status", [...ACTIVE_DISPUTE_STATUSES]),
      supabase
        .from("packages")
        .select("package_id, package_name, events(event_name, event_date), package_items(vendor_id)")
        .eq("package_status", PACKAGE_REVIEW_STATUS)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase
        .from("events")
        .select("event_id, event_name, venue, event_status, event_visibility")
        .eq("event_date", today)
        .neq("event_status", "cancelled")
        .order("start_time", { ascending: true, nullsFirst: false })
        .limit(10),
      supabase
        .from("events")
        .select("event_id", { count: "exact", head: true })
        .gte("event_date", weekStart)
        .lt("event_date", weekEnd)
        .neq("event_status", "cancelled"),
    ]);

    if (
      events.error || packages.error || vendors.error || disputes.error ||
      packageQueue.error || todayEvents.error || weekEvents.error
    ) {
      throw new AppError("Failed to retrieve dashboard metrics.", 500, "INTERNAL_ERROR");
    }

    return apiOk({
      managerName: user.full_name,
      dateLabel,
      eventsThisWeek: weekEvents.count ?? 0,
      metrics: {
        liveEvents: { count: events.count ?? 0, subtext: "in progress" },
        packagesToApprove: { count: packages.count ?? 0, subtext: "pending review" },
        vendorsToVerify: { count: vendors.count ?? 0, subtext: "awaiting verification" },
        openDisputes: { count: disputes.count ?? 0, subtext: "awaiting resolution" },
      },
      packages: mapPackageReviewQueue((packageQueue.data ?? []) as unknown as PackageReviewRecord[]),
      todayEvents: mapTodayEvents((todayEvents.data ?? []) as unknown as TodayEventRecord[]),
      commissionStats: unavailableCommissionStats(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
