import type { PackageListItem, PackageRecord } from "@/services/packagesApi";
import { AppError } from "@/lib/server/errors";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const PACKAGE_STATUSES = [
  "draft",
  "pending_review",
  "proposed",
  "approved",
  "rejected",
  "booked",
  "cancelled",
] as const;

export interface PackageListQuery {
  page: number;
  limit: number;
  offset: number;
  status?: (typeof PACKAGE_STATUSES)[number];
  eventId?: string;
  search?: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PACKAGE_MANAGER_SELECT =
  "package_id, package_name, total_amount, package_status, created_at, events(event_name, event_date, start_time, venue, expected_attendees, clients(users(full_name))), package_items(quantity, agreed_price, vendors(business_name), vendor_services(service_name)), package_requests(request_status), package_review_actions(action, remarks, created_at)";

export async function getPackageManagerClient() {
  const user = await requireAuth();
  requireRole(user, "event_manager");
  const supabase = await createServerSupabaseClient();
  const { data: allowed, error } = await supabase.rpc("has_permission", {
    p_permission_name: "packages.review",
  });
  if (error) {
    throw new AppError("Package review authorization could not be verified.", 500, "INTERNAL_ERROR");
  }
  if (allowed !== true) {
    throw new AppError("You do not have permission to review packages.", 403, "FORBIDDEN");
  }
  return supabase;
}

export function parsePackageListQuery(params: URLSearchParams): PackageListQuery {
  const rawPage = params.get("page") ?? "1";
  const rawLimit = params.get("limit") ?? "20";
  const page = Number(rawPage);
  const limit = Number(rawLimit);
  if (!/^\d+$/.test(rawPage) || !Number.isSafeInteger(page) || page < 1 || page > 1_000_000) {
    throw new AppError("page must be a positive integer.", 400, "VALIDATION_ERROR");
  }
  if (!/^\d+$/.test(rawLimit) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError("limit must be between 1 and 100.", 400, "VALIDATION_ERROR");
  }

  const rawStatus = params.get("status") ?? undefined;
  if (rawStatus && !PACKAGE_STATUSES.includes(rawStatus as (typeof PACKAGE_STATUSES)[number])) {
    throw new AppError("status is not a supported package status.", 400, "VALIDATION_ERROR");
  }

  const eventId = params.get("eventId")?.trim() || undefined;
  if (eventId && !UUID_RE.test(eventId)) {
    throw new AppError("eventId must be a valid UUID.", 400, "VALIDATION_ERROR");
  }

  const search = params.get("search")?.trim() || undefined;
  if (search && search.length > 100) {
    throw new AppError("search must be at most 100 characters.", 400, "VALIDATION_ERROR");
  }

  return { page, limit, offset: (page - 1) * limit, status: rawStatus as PackageListQuery["status"], eventId, search };
}

export function requirePackageId(value: string): string {
  if (!UUID_RE.test(value)) {
    throw new AppError("packageId must be a valid UUID.", 400, "VALIDATION_ERROR");
  }
  return value;
}

type Relation<T> = T | T[] | null | undefined;

interface PackageEvent {
  event_name: string;
  event_date: string;
  start_time?: string | null;
  venue?: string | null;
  expected_attendees?: number | null;
  clients?: Relation<{ users?: Relation<{ full_name?: string }> }>;
}

export interface PackageDbRecord {
  package_id: string;
  package_name: string;
  total_amount: number | string;
  package_status: string;
  created_at: string;
  events?: Relation<PackageEvent>;
  package_items?: Array<{
    quantity: number;
    agreed_price: number | string;
    vendors?: Relation<{ business_name?: string }>;
    vendor_services?: Relation<{ service_name?: string }>;
  }> | null;
  package_requests?: Array<{ request_status: string }> | null;
  package_review_actions?: Array<{
    action: string;
    remarks: string | null;
    created_at: string;
  }> | null;
}

function first<T>(value: Relation<T>): T | undefined {
  return Array.isArray(value) ? value[0] : value ?? undefined;
}

function numeric(value: number | string): number {
  const result = typeof value === "number" ? value : Number(value);
  return Number.isFinite(result) && result >= 0 ? result : 0;
}

function formatAmount(value: number | string): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(numeric(value));
}

function formatDate(value: string): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

function statusForUi(status: string): PackageRecord["status"] {
  if (status === "pending_review") return "waiting";
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  return "other";
}

function waitingTime(createdAt: string): string {
  const elapsedMs = Math.max(0, Date.now() - Date.parse(createdAt));
  if (!Number.isFinite(elapsedMs)) return "Unavailable";
  const minutes = Math.floor(elapsedMs / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

function commonFields(record: PackageDbRecord): PackageListItem {
  const event = first(record.events);
  const client = first(event?.clients)?.users;
  const user = first(client);
  const vendorCount = record.package_items?.length ?? 0;
  const actions = [...(record.package_review_actions ?? [])].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  const rejection = actions.find((action) => action.action === "rejected" || action.action === "changes_requested");
  return {
    id: record.package_id,
    name: event?.event_name || record.package_name,
    clientSubtitle: `${user?.full_name || "Client details unavailable"} · ${vendorCount} ${vendorCount === 1 ? "vendor" : "vendors"}`,
    date: event ? formatDate(event.event_date) : "Date unavailable",
    total: formatAmount(record.total_amount),
    waitingTime: record.package_status === "pending_review" ? waitingTime(record.created_at) : "",
    status: statusForUi(record.package_status),
    ...(rejection?.remarks ? { rejectionReason: rejection.remarks } : {}),
  };
}

export function mapPackageListItem(record: PackageDbRecord): PackageListItem {
  return commonFields(record);
}

export function mapPackageDetail(record: PackageDbRecord): PackageRecord {
  const event = first(record.events);
  const requests = record.package_requests ?? [];
  const acceptedRequests = requests.filter((request) => request.request_status === "accepted").length;
  const actions = [...(record.package_review_actions ?? [])].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  const latestAction = actions[0];
  const rejection = actions.find((action) => action.action === "rejected" || action.action === "changes_requested");
  const fullDateVenueSubtitle = event
    ? [formatDate(event.event_date), event.start_time, event.venue,
      event.expected_attendees === null || event.expected_attendees === undefined
        ? undefined
        : `${event.expected_attendees} guests`]
        .filter(Boolean)
        .join(" · ")
    : "Event details unavailable";

  return {
    ...commonFields(record),
    fullDateVenueSubtitle,
    total: formatAmount(record.total_amount),
    vendors: (record.package_items ?? []).map((item) => {
      const vendorName = first(item.vendors)?.business_name || "Vendor details unavailable";
      const serviceName = first(item.vendor_services)?.service_name;
      const itemAmount = numeric(item.agreed_price) * item.quantity;
      return {
        name: serviceName ? `${vendorName} · ${serviceName}` : vendorName,
        amount: formatAmount(itemAmount),
      };
    }),
    stage1Paid: "Not available",
    checks: [
      {
        title: "Vendor requests",
        subtitle: requests.length
          ? `${acceptedRequests} of ${requests.length} accepted`
          : "No vendor request records",
        status: requests.length > 0 && acceptedRequests === requests.length ? "OK" : "Watch",
      },
      {
        title: "Review history",
        subtitle: latestAction ? `Latest action: ${latestAction.action.replaceAll("_", " ")}` : "No review actions recorded",
        status: latestAction ? "OK" : "Watch",
      },
    ],
    ...(rejection?.remarks ? { rejectionReason: rejection.remarks, rejectionDetails: rejection.remarks } : {}),
    ...(latestAction?.action === "approved" ? { approvedAt: latestAction.created_at } : {}),
    ...(rejection?.action === "rejected" ? { rejectedAt: rejection.created_at } : {}),
  };
}
