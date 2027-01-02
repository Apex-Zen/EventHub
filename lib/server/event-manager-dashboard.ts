import type { AlertItem } from "@/services/managerApi";

export const LIVE_EVENT_STATUS = "in_progress" as const;
export const PACKAGE_REVIEW_STATUS = "pending_review" as const;
export const PENDING_VENDOR_VERIFICATION_STATUSES = ["pending", "under_review"] as const;

export const ACTIVE_INCIDENT_STATUSES = [
  "open",
  "investigating",
  "in_progress",
  "escalated",
] as const;

export const ACTIVE_DISPUTE_STATUSES = [
  "open",
  "investigating",
  "awaiting_response",
  "escalated",
] as const;

export interface IncidentAlertRecord {
  incident_id: string;
  incident_type: string;
  description: string;
  created_at: string;
  events?: { event_name?: string } | Array<{ event_name?: string }> | null;
}

export interface VendorDocumentAlertRecord {
  document_id: string;
  document_type: string;
  vendors?: { business_name?: string } | Array<{ business_name?: string }> | null;
}

export interface DisputeAlertRecord {
  dispute_id: string;
  dispute_type: string;
  description: string;
  created_at: string;
  events?: { event_name?: string } | Array<{ event_name?: string }> | null;
}

export interface OperationalAlertSources {
  pendingVendors?: { vendor_id: string; business_name: string }[];
  incidents: IncidentAlertRecord[];
  vendorDocuments: VendorDocumentAlertRecord[];
  disputes: DisputeAlertRecord[];
}

function firstRelation<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

function safeTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function buildOperationalAlerts({
  pendingVendors = [],
  incidents,
  vendorDocuments,
  disputes,
}: OperationalAlertSources): AlertItem[] {
  const incidentAlerts: AlertItem[] = incidents.map((incident) => {
    const eventName = firstRelation(incident.events)?.event_name;
    return {
      id: `incident:${incident.incident_id}`,
      title: incident.description || incident.incident_type,
      subtitle: [eventName, incident.incident_type].filter(Boolean).join(" · "),
      badgeText: "Incident",
      badgeType: "incident",
      time: safeTime(incident.created_at),
    };
  });

  const vendorAlerts: AlertItem[] = vendorDocuments.map((document) => {
    const businessName = firstRelation(document.vendors)?.business_name;
    return {
      id: `vendor-document:${document.document_id}`,
      title: "Vendor documents submitted",
      subtitle: [businessName, document.document_type].filter(Boolean).join(" · "),
      badgeText: "Check",
      badgeType: "check",
      // vendor_verification_documents has no submitted_at/created_at column.
      time: "",
    };
  });

  const disputeAlerts: AlertItem[] = disputes.map((dispute) => {
    const eventName = firstRelation(dispute.events)?.event_name;
    return {
      id: `dispute:${dispute.dispute_id}`,
      title: `Dispute: ${dispute.dispute_type}`,
      subtitle: [eventName, dispute.description].filter(Boolean).join(" · "),
      badgeText: "Open",
      badgeType: "open",
      time: safeTime(dispute.created_at),
    };
  });

  const reviewAlerts: AlertItem[] = pendingVendors.map(vendor => ({
    id: `vendor-review:${vendor.vendor_id}`,
    title: "Vendor awaiting verification",
    subtitle: vendor.business_name,
    badgeText: "Check",
    badgeType: "check",
    time: "",
  }));
  return [...incidentAlerts, ...vendorAlerts, ...disputeAlerts, ...reviewAlerts]
    .sort((left, right) => {
      const leftTime = Date.parse(left.time) || 0;
      const rightTime = Date.parse(right.time) || 0;
      return rightTime - leftTime;
    })
    .slice(0, 50);
}
