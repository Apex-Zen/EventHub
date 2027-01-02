import type { AlertItem, KpiMetrics } from "@/services/managerApi";

interface ApiSuccess<T> {
  success: true;
  data: T;
}

async function requestData<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });

  if (response.status === 401) throw new Error("Your session expired. Sign in again.");
  if (response.status === 403) throw new Error("An Event Manager account is required.");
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
