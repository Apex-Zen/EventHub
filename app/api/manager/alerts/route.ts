import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  ACTIVE_DISPUTE_STATUSES,
  ACTIVE_INCIDENT_STATUSES,
  buildOperationalAlerts,
  type DisputeAlertRecord,
  type IncidentAlertRecord,
  type VendorDocumentAlertRecord,
} from "@/lib/server/event-manager-dashboard";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const [incidents, vendorDocuments, disputes] = await Promise.all([
      supabase
        .from("incidents")
        .select("incident_id, incident_type, description, created_at, events(event_name)")
        .in("incident_status", [...ACTIVE_INCIDENT_STATUSES])
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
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

    if (incidents.error || vendorDocuments.error || disputes.error) {
      throw new AppError("Failed to retrieve operational alerts.", 500, "INTERNAL_ERROR");
    }

    const alerts = buildOperationalAlerts({
      incidents: (incidents.data ?? []) as unknown as IncidentAlertRecord[],
      vendorDocuments: (vendorDocuments.data ?? []) as unknown as VendorDocumentAlertRecord[],
      disputes: (disputes.data ?? []) as unknown as DisputeAlertRecord[],
    });

    return apiOk({ alerts });
  } catch (error) {
    return handleApiError(error);
  }
}
