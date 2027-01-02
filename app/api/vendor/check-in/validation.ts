import { MAX_ACCURACY_METERS } from "@/lib/vendor-limits";
import { AppError } from "@/lib/server/errors";
import { isRecord, requireUuid } from "@/lib/server/validation";

// Migration 021 permits 60 seconds at submission, including network delay.
const MAX_SUBMISSION_AGE_MS = 60_000;

export function invalid(): never {
  throw new AppError("Invalid check-in details. Check eligibility and use a fresh reading.", 400, "VALIDATION_ERROR");
}

export function malformed(): never {
  throw new AppError("Could not confirm check-in data.");
}

function coordinate(value: unknown, bound: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= bound;
}

function day(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) && !value.startsWith("0000")
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

const clock = /^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?$/;
function timestamp(value: unknown): value is string {
  return typeof value === "string" && day(value.slice(0, 10))
    && value[10] === "T" && clock.test(value.slice(11).replace(/(?:Z|[+-]\d\d:\d\d)$/, ""))
    && /(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
}

export function parseCheckin(body: Record<string, unknown>) {
  const id = requireUuid(body.assignment_id, "assignment_id").toLowerCase();
  const { method, latitude, longitude, accuracy_meters, measured_at } = body;
  const allowed = ["assignment_id", "method"];
  if (method === "gps") allowed.push("latitude", "longitude", "accuracy_meters", "measured_at");
  if (Object.keys(body).some(key => !allowed.includes(key))) invalid();
  if (method === "manual") {
    return { p_assignment_id: id, p_method: method, p_latitude: null, p_longitude: null,
      p_accuracy_meters: null, p_measured_at: null };
  }
  if (method !== "gps" || !coordinate(latitude, 90) || !coordinate(longitude, 180)
      || !coordinate(accuracy_meters, MAX_ACCURACY_METERS) || accuracy_meters <= 0 || !timestamp(measured_at)) invalid();
  const age = Date.now() - Date.parse(measured_at);
  if (age < 0 || age > MAX_SUBMISSION_AGE_MS) invalid();
  return { p_assignment_id: id, p_method: method, p_latitude: latitude, p_longitude: longitude,
    p_accuracy_meters: accuracy_meters, p_measured_at: measured_at };
}

function dbId(value: unknown) {
  try {
    return requireUuid(value, "id").toLowerCase();
  } catch {
    malformed();
  }
}

function recordFields(row: Record<string, unknown>) {
  const { vendor_checkin_id, checkin_time, checkin_status, checkin_method } = row;
  if (vendor_checkin_id === null) {
    if (checkin_time !== null || checkin_status !== null || checkin_method !== null) malformed();
    return { vendor_checkin_id: null, checkin_time: null, checkin_status: null, checkin_method: null };
  }
  if (!timestamp(checkin_time) || typeof checkin_status !== "string"
      || !["checked_in", "verified", "late", "rejected"].includes(checkin_status)
      || (checkin_method !== null && (checkin_status !== "checked_in" ||
          (checkin_method !== "gps" && checkin_method !== "manual")))) malformed();
  return { vendor_checkin_id: dbId(vendor_checkin_id), checkin_time, checkin_status, checkin_method };
}

export function confirmation(row: unknown, id: string, method: string) {
  if (!isRecord(row) || dbId(row.assignment_id) !== id) malformed();
  const saved = recordFields(row);
  // A manual retry can return the existing GPS report.
  if (!saved.vendor_checkin_id || saved.checkin_status !== "checked_in" ||
      !saved.checkin_method || (method === "gps" && saved.checkin_method !== "gps")) malformed();
  return { assignment_id: id, ...saved };
}

export function assignment(row: unknown) {
  if (!isRecord(row)) malformed();
  const { event_name, event_date, start_time, venue, district, venue_latitude, venue_longitude,
    event_status, assignment_status, arrival_status, can_check_in } = row;
  if (typeof event_name !== "string" || !day(event_date)
      || (start_time !== null && (typeof start_time !== "string" || !clock.test(start_time)))
      || (venue !== null && typeof venue !== "string") || (district !== null && typeof district !== "string")
      || (venue_latitude !== null && !coordinate(venue_latitude, 90))
      || (venue_longitude !== null && !coordinate(venue_longitude, 180))
      || (venue_latitude === null) !== (venue_longitude === null)
      || typeof event_status !== "string"
      || !["draft", "submitted", "planning", "confirmed", "in_progress", "completed", "cancelled"].includes(event_status)
      || typeof assignment_status !== "string"
      || !["pending", "confirmed", "in_progress", "completed", "cancelled"].includes(assignment_status)
      || typeof arrival_status !== "string"
      || !["pending", "checked_in", "late", "no_show", "completed"].includes(arrival_status)
      || typeof can_check_in !== "boolean") malformed();
  return { assignment_id: dbId(row.assignment_id), event_id: dbId(row.event_id), event_name, event_date,
    start_time, venue, district, venue_latitude, venue_longitude, event_status, assignment_status,
    arrival_status, can_check_in, ...recordFields(row) };
}

export type Assignment = ReturnType<typeof assignment>;
export type Confirmation = ReturnType<typeof confirmation>;
