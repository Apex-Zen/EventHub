import type {
  AlertItem,
  CommissionStats,
  KpiMetrics,
  PackageItem,
  TodayEventItem,
} from "@/services/managerApi";

export interface EventManagerDashboardData {
  managerName: string;
  dateLabel: string;
  eventsThisWeek: number;
  metrics: KpiMetrics;
  packages: PackageItem[];
  todayEvents: TodayEventItem[];
  commissionStats: CommissionStats;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isMetric(value: unknown): value is { count: number; subtext: string } {
  return isRecord(value) && isCount(value.count) && typeof value.subtext === "string";
}

function isMetrics(value: unknown): value is KpiMetrics {
  return isRecord(value) && isMetric(value.liveEvents) && isMetric(value.packagesToApprove) &&
    isMetric(value.vendorsToVerify) && isMetric(value.openDisputes);
}

function isPackage(value: unknown): value is PackageItem {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" &&
    typeof value.dateStr === "string" && isCount(value.vendorsCount) &&
    typeof value.stageNote === "string" && value.status === "pending";
}

function isTodayEvent(value: unknown): value is TodayEventItem {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string" &&
    typeof value.location === "string" && typeof value.statusNote === "string" &&
    (value.badge === undefined || value.badge === "Live" || value.badge === "Stage 3" || value.badge === "Completed") &&
    (value.category === "private" || value.category === "public");
}

function isCommissionStats(value: unknown): value is CommissionStats {
  return isRecord(value) && typeof value.grossBookings === "string" &&
    typeof value.commission === "string" && typeof value.paidOutVendors === "string" &&
    typeof value.heldInEscrow === "string" && typeof value.commissionRateText === "string";
}

function isAlert(value: unknown): value is AlertItem {
  return isRecord(value) && typeof value.id === "string" && typeof value.title === "string" &&
    typeof value.subtitle === "string" && typeof value.badgeText === "string" &&
    (value.badgeType === "incident" || value.badgeType === "check" || value.badgeType === "open") &&
    typeof value.time === "string" && (value.resolved === undefined || typeof value.resolved === "boolean");
}

async function requestData<T>(url: string, isData: (value: unknown) => value is T): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("The Event Manager API returned an invalid response.");
  }

  if (!response.ok || !isRecord(body) || body.success !== true || !isData(body.data)) {
    throw new Error("The Event Manager API returned an invalid response.");
  }

  return body.data;
}

function isDashboardData(value: unknown): value is EventManagerDashboardData {
  return isRecord(value) && typeof value.managerName === "string" && typeof value.dateLabel === "string" &&
    isCount(value.eventsThisWeek) && isMetrics(value.metrics) && Array.isArray(value.packages) &&
    value.packages.every(isPackage) && Array.isArray(value.todayEvents) && value.todayEvents.every(isTodayEvent) &&
    isCommissionStats(value.commissionStats);
}

function isAlertsData(value: unknown): value is { alerts: AlertItem[] } {
  return isRecord(value) && Array.isArray(value.alerts) && value.alerts.every(isAlert);
}

export function getEventManagerDashboard(): Promise<EventManagerDashboardData> {
  return requestData("/api/manager/dashboard", isDashboardData);
}

export async function getEventManagerMetrics(): Promise<KpiMetrics> {
  return (await getEventManagerDashboard()).metrics;
}

export async function getEventManagerAlerts(): Promise<AlertItem[]> {
  const data = await requestData("/api/manager/alerts", isAlertsData);
  return data.alerts;
}
