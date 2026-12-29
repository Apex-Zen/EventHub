import type {
  AlertItem,
  CommissionStats,
  PackageItem,
  TodayEventItem,
} from "@/services/managerApi";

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

export function getDashboardDateBounds(now = new Date()) {
  const dateParts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Colombo",
  }).formatToParts(now);
  const part = (type: string) => dateParts.find((item) => item.type === type)?.value ?? "";
  const today = `${part("year")}-${part("month")}-${part("day")}`;
  const day = new Date(`${today}T00:00:00.000Z`);
  const weekday = day.getUTCDay();
  day.setUTCDate(day.getUTCDate() - ((weekday + 6) % 7));
  const weekStart = day.toISOString().slice(0, 10);
  day.setUTCDate(day.getUTCDate() + 7);
  const weekEnd = day.toISOString().slice(0, 10);
  const dateLabel = new Intl.DateTimeFormat("en", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(now);
  return { today, weekStart, weekEnd, dateLabel };
}

export interface PackageReviewRecord {
  package_id: string;
  package_name: string;
  events?: { event_name?: string; event_date?: string } | Array<{ event_name?: string; event_date?: string }> | null;
  package_items?: Array<{ vendor_id?: string }> | null;
}

export interface TodayEventRecord {
  event_id: string;
  event_name: string;
  venue: string | null;
  event_status: string;
  event_visibility: string;
}

function displayEventDate(value: string | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Event date unavailable";
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return "Event date unavailable";
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function mapPackageReviewQueue(records: PackageReviewRecord[]): PackageItem[] {
  return records.map((record) => {
    const event = firstRelation(record.events);
    const vendorsCount = new Set(
      (record.package_items ?? []).map((item) => item.vendor_id).filter(Boolean),
    ).size;
    return {
      id: record.package_id,
      name: event?.event_name || record.package_name,
      dateStr: displayEventDate(event?.event_date),
      vendorsCount,
      stageNote: "",
      status: "pending",
    };
  });
}

export function mapTodayEvents(records: TodayEventRecord[]): TodayEventItem[] {
  return records.map((event) => ({
    id: event.event_id,
    name: event.event_name,
    location: event.venue ?? "Venue not provided",
    statusNote: [event.venue, event.event_status.replaceAll("_", " ")]
      .filter(Boolean)
      .join(" Â· "),
    ...(event.event_status === "in_progress" ? { badge: "Live" as const } : {}),
    ...(event.event_status === "completed" ? { badge: "Completed" as const } : {}),
    category: event.event_visibility === "public" ? "public" : "private",
  }));
}

export function unavailableCommissionStats(): CommissionStats {
  return {
    grossBookings: "Not available",
    commission: "Not available",
    paidOutVendors: "Not available",
    heldInEscrow: "Not available",
    commissionRateText: "Commission (not available)",
  };
}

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

  return [...incidentAlerts, ...vendorAlerts, ...disputeAlerts]
    .sort((left, right) => {
      const leftTime = Date.parse(left.time) || 0;
      const rightTime = Date.parse(right.time) || 0;
      return rightTime - leftTime;
    })
    .slice(0, 50);
}
