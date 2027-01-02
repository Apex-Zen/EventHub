import { managerDashboardReader } from "@/lib/server/manager-dashboard-access";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  ACTIVE_DISPUTE_STATUSES,
  ACTIVE_INCIDENT_STATUSES,
  PENDING_VENDOR_VERIFICATION_STATUSES,
  buildOperationalAlerts,
  type DisputeAlertRecord,
  type IncidentAlertRecord,
  type VendorDocumentAlertRecord,
} from "@/lib/server/event-manager-dashboard";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await managerDashboardReader();
    const session = await createServerSupabaseClient();
    const [incidents, vendorDocuments, disputes] = await Promise.all([
      supabase
        .from("incidents")
        .select("incident_id, incident_type, description, created_at, events(event_name)")
        .in("incident_status", [...ACTIVE_INCIDENT_STATUSES])
        .order("created_at", { ascending: false })
        .limit(100),
      session
        .from("vendor_verification_documents")
        .select("document_id, document_type, vendors(business_name)")
        .eq("verification_status", "pending")
        .limit(100),
      supabase
        .from("disputes")
        .select("dispute_id, dispute_type, description, created_at, events(event_name)")
        .in("dispute_status", [...ACTIVE_DISPUTE_STATUSES])
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

    const useVendorQueue = vendorDocuments.error?.code === "42501";
    if (incidents.error || (vendorDocuments.error && !useVendorQueue) || disputes.error) {
      throw new AppError("Failed to retrieve operational alerts.", 500, "INTERNAL_ERROR");
    }

    // Some projects restrict verification documents even for reviewers.
    // Show the vendor review queue without implying any files were submitted.
    const queue = useVendorQueue
      ? await supabase.from("vendors").select("vendor_id,business_name")
          .in("verification_status", [...PENDING_VENDOR_VERIFICATION_STATUSES])
          .order("vendor_id").limit(50)
      : null;
    if (queue?.error) throw new AppError("Could not load vendor reviews.");
    const alerts = buildOperationalAlerts({
      pendingVendors: queue?.data ?? [],
      incidents: (incidents.data ?? []) as unknown as IncidentAlertRecord[],
      vendorDocuments: (vendorDocuments.data ?? []) as unknown as VendorDocumentAlertRecord[],
      disputes: (disputes.data ?? []) as unknown as DisputeAlertRecord[],
    });

    return apiOk({ alerts });
  } catch (error) {
    return handleApiError(error);
  }
}
