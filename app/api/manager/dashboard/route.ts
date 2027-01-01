import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import {
  LIVE_EVENT_STATUS,
  PACKAGE_REVIEW_STATUS,
  PENDING_VENDOR_VERIFICATION_STATUSES,
  ACTIVE_DISPUTE_STATUSES,
} from "@/lib/server/event-manager-dashboard";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const [events, packages, vendors, disputes] = await Promise.all([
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
    ]);

    if (events.error || packages.error || vendors.error || disputes.error) {
      throw new AppError("Failed to retrieve dashboard metrics.", 500, "INTERNAL_ERROR");
    }

    return apiOk({
      metrics: {
        liveEvents: { count: events.count ?? 0, subtext: "in progress" },
        packagesToApprove: { count: packages.count ?? 0, subtext: "pending review" },
        vendorsToVerify: { count: vendors.count ?? 0, subtext: "awaiting verification" },
        openDisputes: { count: disputes.count ?? 0, subtext: "awaiting resolution" },
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
