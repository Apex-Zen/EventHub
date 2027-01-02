import { MAX_ACCURACY_METERS } from '@/lib/vendor-limits';
import type { Assignment, Confirmation } from '@/app/api/vendor/check-in/validation';

type Coordinates = { latitude: number; longitude: number };
type LocationMeasurement = Coordinates & { accuracy: number; distance: number; measuredAt: number };
export type LocationCheck =
  | { status: 'idle' | 'checking' }
  | { status: 'within' | 'outside'; measurement: LocationMeasurement }
  | { status: 'unavailable' | 'unreliable'; message: string; measurement?: LocationMeasurement };

// Migration 021 repeats the distance check on the server using the stored venue.
const CHECK_IN_RADIUS_METERS = 200;
export { CHECK_IN_RADIUS_METERS as radiusMeters };
const EARTH_RADIUS_METERS = 6_371_000;
const GPS_TIMEOUT_MS = 12_000;
const MAX_FIX_AGE_MS = 15_000;
const zone = 'Asia/Colombo';

export function eventTime(row: Assignment) {
  // Event dates and times are Sri Lankan wall-clock values, not UTC instants.
  const date = new Date(row.event_date + 'T00:00:00+05:30').toLocaleDateString('en-GB', {
    timeZone: zone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
  return row.start_time ? date + ' · Start time ' + row.start_time.slice(0, 5) : date;
}

export function arrivalTime(value: string) {
  return new Date(value).toLocaleString('en-GB', { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' });
}

export function arrivalLabel(row: Assignment) {
  if (row.checkin_status === 'verified') return 'Independently verified arrival';
  if (row.checkin_status === 'rejected') return 'Arrival rejected';
  if (row.checkin_status === 'late') return 'Arrival marked late';
  if (row.checkin_method === 'manual') return 'Vendor-reported manual arrival';
  if (row.checkin_method === 'gps') return 'Vendor-reported GPS arrival';
  return row.vendor_checkin_id ? 'Arrival recorded' : null;
}

export function optionsFor(row: Assignment) {
  const coordinates = row.venue_latitude === null || row.venue_longitude === null ? null :
    { latitude: row.venue_latitude, longitude: row.venue_longitude };
  const eligible = row.can_check_in && row.arrival_status === 'pending' &&
    [row.event_status, row.assignment_status].every(status => ['confirmed', 'in_progress'].includes(status));
  return {
    manual: eligible && !row.vendor_checkin_id,
    gps: eligible && (!row.vendor_checkin_id || row.checkin_method === 'manual') ? coordinates : null,
    coordinates,
  };
}

export async function checkinRequest(vendorId: string, signal: AbortSignal, body?: object) {
  signal.throwIfAborted();
  const response = await fetch('/api/vendor/check-in', {
    signal, credentials: 'same-origin', cache: 'no-store', method: body ? 'POST' : 'GET',
    headers: { 'X-Expected-Vendor-Id': vendorId, ...(body && { 'Content-Type': 'application/json' }) },
    body: JSON.stringify(body),
  });
  signal.throwIfAborted();
  if ([401, 403, 409].includes(response.status)) throw new SessionError();
  if (!response.ok) throw new Error();
  const result = await response.json();
  signal.throwIfAborted();
  if (!result.success || !result.data) throw new Error();
  return result.data as { assignments?: Assignment[]; checkin?: Confirmation };
}

export class SessionError extends Error {}

function distanceBetween(from: Coordinates, to: Coordinates) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDifference = radians(to.latitude - from.latitude);
  const longitudeDifference = radians(to.longitude - from.longitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDifference / 2) ** 2;

  // Clamp rounding drift near antipodal points before applying asin.
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

export function evaluateLocation(position: GeolocationPosition, requestedAt: number, venue: Coordinates): LocationCheck {
  const { latitude, longitude, accuracy } = position.coords;
  const receivedAt = Date.now();
  const { timestamp } = position;

  if (!Number.isFinite(timestamp) || timestamp < requestedAt
      || timestamp > receivedAt || receivedAt - timestamp > MAX_FIX_AGE_MS) {
    return { status: 'unreliable', message: 'The browser did not return a fresh location reading. Retry location.' };
  }

  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90
      || !Number.isFinite(longitude) || Math.abs(longitude) > 180
      || !Number.isFinite(accuracy) || accuracy <= 0) {
    return { status: 'unreliable', message: 'The device returned an invalid location reading. Retry location.' };
  }

  const distance = distanceBetween({ latitude, longitude }, venue);
  const measurement = { latitude, longitude, accuracy, distance, measuredAt: timestamp };

  if (accuracy > MAX_ACCURACY_METERS) {
    return { status: 'unreliable', measurement, message: `This reading is too imprecise. Aim for ${MAX_ACCURACY_METERS} m accuracy or better.` };
  }

  // An overlapping accuracy circle cannot establish either inside or outside.
  if (distance - accuracy > CHECK_IN_RADIUS_METERS) return { status: 'outside', measurement };

  if (distance + accuracy > CHECK_IN_RADIUS_METERS) {
    return { status: 'unreliable', measurement, message: 'The accuracy range overlaps the zone boundary. Move closer and retry.' };
  }

  return { status: 'within', measurement };
}

export function readLocation(venue: Coordinates): Promise<LocationCheck> {
  if (!navigator.geolocation || !window.isSecureContext) {
    return Promise.resolve({ status: 'unavailable', message: 'GPS requires a supported browser and a secure connection.' });
  }

  return new Promise((resolve) => {
    const requestedAt = Date.now();
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve(evaluateLocation(position, requestedAt, venue)),
        (error) => {
          const message = error.code === 1
            ? 'Location permission was denied. Allow location in your browser settings, then retry.'
            : error.code === 3
              ? 'The location request timed out. Retry in an open area.'
              : 'Your device could not determine a location. Check that location services are on.';

          resolve({ status: 'unavailable', message });
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: GPS_TIMEOUT_MS },
      );
    } catch {
      resolve({ status: 'unavailable', message: 'GPS is unavailable in this browser.' });
    }
  });
}
