import type { AlertItem, KpiMetrics, PackageItem } from "@/services/managerApi";
import { formatLkr } from "@/services/financeApi";
import { rows, type Stage } from "@/services/paymentApi";

interface ApiSuccess<T> {
  success: true;
  data: T;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

async function requestData<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("The Event Manager API returned an invalid response.");
  }

  if (
    !response.ok ||
    typeof body !== "object" ||
    body === null ||
    !("success" in body) ||
    body.success !== true ||
    !("data" in body)
  ) {
    throw new Error("The Event Manager API request failed.");
  }

  return (body as ApiSuccess<T>).data;
}

export async function getEventManagerMetrics(): Promise<KpiMetrics> {
  const data = await requestData<{ metrics: KpiMetrics }>("/api/manager/dashboard");
  return data.metrics;
}

export async function getEventManagerAlerts(): Promise<AlertItem[]> {
  const data = await requestData<{ alerts: AlertItem[] }>("/api/manager/alerts");
  return data.alerts;
}

export async function getEventManagerPackages(): Promise<PackageItem[]> {
  const data = await requestData<{
    packages: Array<{
      package_id: string;
      package_name: string;
      package_status: string;
      total_amount: number;
      event: { event_name: string; event_date: string };
      items: Array<{
        vendor_name: string;
        service_name: string;
        quantity: number;
        agreed_price: number;
      }>;
      requests: Array<{ vendor_id: string }>;
    }>;
  }>("/api/manager/packages");

  if (!Array.isArray(data.packages)) {
    throw new Error("The Manager API returned an invalid package queue.");
  }
  return data.packages
    .filter((item) => item.package_status === "pending_review")
    .map((item) => {
      if (
        typeof item.package_id !== "string" ||
        typeof item.package_name !== "string" ||
        typeof item.total_amount !== "number" ||
        typeof item.event?.event_name !== "string" ||
        typeof item.event.event_date !== "string" ||
        !Array.isArray(item.items) ||
        !Array.isArray(item.requests)
      ) {
        throw new Error("The Manager API returned an invalid package queue item.");
      }
      const date = new Date(`${item.event.event_date}T12:00:00`);
      return {
        id: item.package_id,
        name: item.event.event_name,
        dateStr: Number.isNaN(date.getTime())
          ? "Date unavailable"
          : date.toLocaleDateString(),
        vendorsCount: new Set(item.requests.map((request) => request.vendor_id)).size,
        amountLkr: item.total_amount,
        stageNote: item.package_name,
        status: "pending" as const,
        vendorDetails: item.items.map((vendor) => ({
          name: vendor.vendor_name,
          service: `${vendor.service_name} × ${vendor.quantity}`,
          amountLkr: vendor.agreed_price * vendor.quantity,
        })),
      };
    });
}

export async function getEventManagerName(): Promise<string> {
  return (await getEventManagerProfile()).full_name;
}

export interface EventManagerProfile {
  full_name: string;
  email: string;
  phone: string | null;
  profile_image: string | null;
  roles: string[];
}

export async function getEventManagerProfile(): Promise<EventManagerProfile> {
  const data = await requestData<{
    user: {
      full_name: unknown;
      email: unknown;
      phone: unknown;
      profile_image: unknown;
      roles: unknown;
      account_status: unknown;
    };
    redirectTo: string;
  }>("/api/auth/me");
  const roles = data.user?.roles;

  if (
    typeof data.user?.full_name !== "string" ||
    !data.user.full_name.trim() ||
    data.user.account_status !== "active" ||
    !isStringArray(roles) ||
    !roles.includes("event_manager") ||
    data.redirectTo !== "/admin/dashboard" ||
    typeof data.user.email !== "string" ||
    (data.user.phone !== null && typeof data.user.phone !== "string") ||
    (data.user.profile_image !== null &&
      typeof data.user.profile_image !== "string")
  ) {
    throw new Error("The authenticated Event Manager profile is unavailable.");
  }

  return {
    full_name: data.user.full_name,
    email: data.user.email,
    phone: data.user.phone,
    profile_image: data.user.profile_image,
    roles,
  };
}

export interface EventManagerTodayEvent {
  id: string;
  name: string;
  location: string;
  status: string;
}

export interface EventManagerActivity {
  todayEvents: EventManagerTodayEvent[];
  dateLabel: string;
  eventsThisWeek: number;
}

export async function getEventManagerActivity(): Promise<EventManagerActivity> {
  const data = await requestData<EventManagerActivity>("/api/manager/activity");
  if (
    !Array.isArray(data.todayEvents) ||
    typeof data.dateLabel !== "string" ||
    !Number.isInteger(data.eventsThisWeek) ||
    data.eventsThisWeek < 0 ||
    data.todayEvents.some(
      (event) =>
        !event ||
        typeof event !== "object" ||
        typeof event.id !== "string" ||
        typeof event.name !== "string" ||
        typeof event.location !== "string" ||
        typeof event.status !== "string",
    )
  ) {
    throw new Error("The Manager API returned invalid event activity.");
  }
  return data;
}

export async function getEventManagerCommission() {
  const stages = await rows<Stage>("admin/milestones");
  const now = new Date();
  const hasCurrentMonthDate = (value: string | null) => {
    if (!value) return false;
    const date = new Date(value);
    return (
      !Number.isNaN(date.getTime()) &&
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    );
  };
  const payouts = stages.filter(
    (stage) => stage.payout_id && hasCurrentMonthDate(stage.transferred_at || stage.queued_at),
  );
  const held = stages.filter(
    (stage) =>
      stage.milestone_status === "held" || stage.payout_status === "on_hold",
  );

  if (!payouts.length && !held.length) return null;

  const sum = (items: Stage[], value: (stage: Stage) => number) =>
    items.reduce((total, stage) => total + value(stage), 0);
  return {
    grossBookings: formatLkr(sum(payouts, (stage) => stage.amount)),
    commission: formatLkr(
      sum(payouts, (stage) => stage.commission_amount ?? 0),
    ),
    paidOutVendors: formatLkr(
      sum(
        payouts.filter((stage) => stage.payout_status === "transferred"),
        (stage) => stage.net ?? 0,
      ),
    ),
    heldInEscrow: formatLkr(sum(held, (stage) => stage.amount)),
    commissionRateText: "Commission this month",
  };
}
