import { requireActiveRole, requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const eventStatuses = [
  "submitted",
  "planning",
  "confirmed",
  "in_progress",
  "completed",
];

function colomboDate(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
  if (!year || !month || !day) {
    throw new AppError("Unable to determine the EventHub business date.", 500);
  }
  return `${year}-${month}-${day}`;
}

function weekRange(date: string) {
  const current = new Date(`${date}T00:00:00Z`);
  const mondayOffset = (current.getUTCDay() + 6) % 7;
  current.setUTCDate(current.getUTCDate() - mondayOffset);
  const from = current.toISOString().slice(0, 10);
  current.setUTCDate(current.getUTCDate() + 6);
  return { from, to: current.toISOString().slice(0, 10) };
}

export async function GET() {
  try {
    const user = await requireAuth();
    requireActiveRole(user, "event_manager");

    const supabase = await createServerSupabaseClient();
    const now = new Date();
    const today = colomboDate(now);
    const week = weekRange(today);
    const [todayEvents, weeklyEvents] = await Promise.all([
      supabase
        .from("events")
        .select("event_id, event_name, venue, district, event_status")
        .eq("event_date", today)
        .in("event_status", eventStatuses)
        .order("event_name", { ascending: true }),
      supabase
        .from("events")
        .select("event_id", { count: "exact", head: true })
        .gte("event_date", week.from)
        .lte("event_date", week.to)
        .in("event_status", eventStatuses),
    ]);

    if (todayEvents.error || weeklyEvents.error) {
      throw new AppError("Failed to retrieve event activity.", 500);
    }

    return apiOk({
      todayEvents: (todayEvents.data ?? []).map((event) => ({
        id: event.event_id,
        name: event.event_name,
        location: event.venue || event.district || "Location unavailable",
        status: event.event_status,
      })),
      dateLabel: new Intl.DateTimeFormat("en-LK", {
        timeZone: "Asia/Colombo",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(now),
      eventsThisWeek: weeklyEvents.count ?? 0,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
