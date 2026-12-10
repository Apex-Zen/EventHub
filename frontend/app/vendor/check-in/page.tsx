'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { createBrowserStore, isRecord, isText } from '../browser-store';

type Coordinates = { latitude: number; longitude: number };
type LocationMeasurement = Coordinates & { accuracy: number; distance: number; measuredAt: number };
type LocationCheck =
  | { status: 'idle' | 'checking' }
  | { status: 'within' | 'outside'; measurement: LocationMeasurement }
  | { status: 'unavailable' | 'unreliable'; message: string; measurement?: LocationMeasurement };

type ArrivalRecord = { method: 'gps' | 'manual'; recordedAt: string };

const eventDetails = {
  id: 'perera-silva-wedding-2026-12-12',
  name: 'Perera-Silva wedding',
  venue: 'Waters Edge, Battaramulla',
  callTime: 'Sat 12 Dec · Call time 5.00 pm',
  // Approximate demonstration point in the Waters Edge area, not an assigned event pin.
  coordinates: { latitude: 6.9093, longitude: 79.9123 },
  radiusMeters: 200,
};

const maxAccuracyMeters = 50;
const primaryButton = 'min-h-11 w-full rounded-md bg-green-600 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-green-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-ink-600';
const secondaryButton = 'min-h-11 w-full rounded-md border border-green-500 px-4 py-2 text-sm font-medium text-green-600 transition-colors hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 disabled:cursor-not-allowed disabled:opacity-60';

const locationLabels = {
  idle: 'Not checked in',
  checking: 'Checking location',
  within: 'Within check-in zone',
  outside: 'Outside check-in zone',
  unavailable: 'Location unavailable',
  unreliable: 'Location reading unreliable',
};

const arrivalStore = createBrowserStore<ArrivalRecord | null>(
  `arrival.${eventDetails.id}`,
  null,
  (value): value is ArrivalRecord | null => value === null || (
    isRecord(value) &&
    (value.method === 'gps' || value.method === 'manual') &&
    isText(value.recordedAt, 100)
  ),
);

function distanceBetween(from: Coordinates, to: Coordinates) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDifference = radians(to.latitude - from.latitude);
  const longitudeDifference = radians(to.longitude - from.longitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitudeDifference / 2) ** 2;

  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

function evaluateLocation(position: GeolocationPosition, requestedAt: number): LocationCheck {
  const { latitude, longitude, accuracy } = position.coords;
  const receivedAt = Date.now();
  const { timestamp } = position;

  if (!Number.isFinite(timestamp) || timestamp < requestedAt || timestamp > receivedAt || receivedAt - timestamp > 15_000) {
    return { status: 'unreliable', message: 'The browser did not return a fresh location reading. Retry location or record arrival manually.' };
  }

  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(accuracy) || accuracy < 0) {
    return { status: 'unreliable', message: 'The device returned an invalid location reading. Retry location or record arrival manually.' };
  }

  const distance = distanceBetween({ latitude, longitude }, eventDetails.coordinates);
  const measurement = { latitude, longitude, accuracy, distance, measuredAt: timestamp };

  if (accuracy > maxAccuracyMeters) {
    return { status: 'unreliable', measurement, message: `This reading is too imprecise. Aim for ${maxAccuracyMeters} m accuracy or better, or record arrival manually.` };
  }

  if (distance - accuracy > eventDetails.radiusMeters) return { status: 'outside', measurement };

  if (distance + accuracy > eventDetails.radiusMeters) {
    return { status: 'unreliable', measurement, message: 'The accuracy range overlaps the zone boundary. Move closer and retry, or record arrival manually.' };
  }

  return { status: 'within', measurement };
}

function readLocation(): Promise<LocationCheck> {
  if (!navigator.geolocation || !window.isSecureContext) {
    return Promise.resolve({ status: 'unavailable', message: 'GPS requires a supported browser and a secure connection. You can record arrival manually.' });
  }

  return new Promise((resolve) => {
    const requestedAt = Date.now();
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => resolve(evaluateLocation(position, requestedAt)),
        (error) => {
          const message = error.code === 1
            ? 'Location permission was denied. Allow location in your browser settings, then retry, or record arrival manually.'
            : error.code === 3
              ? 'The location request timed out. Retry in an open area or record arrival manually.'
              : 'Your device could not determine a location. Check that location services are on, or record arrival manually.';

          resolve({ status: 'unavailable', message });
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 },
      );
    } catch {
      resolve({ status: 'unavailable', message: 'GPS is unavailable in this browser. You can record arrival manually.' });
    }
  });
}

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

export default function CheckInPage() {
  const [location, setLocation] = useState<LocationCheck>({ status: 'idle' });
  const arrival = arrivalStore.useValue();
  const [saveError, setSaveError] = useState('');
  const locationInProgress = useRef(false);
  const manualDialogRef = useRef<HTMLDialogElement>(null);
  const resetDialogRef = useRef<HTMLDialogElement>(null);
  const measurement = 'measurement' in location ? location.measurement : undefined;
  const checking = location.status === 'checking';
  const recordedStatus = arrival
    ? arrival.method === 'gps'
      ? 'GPS arrival recorded'
      : 'Manual demo arrival recorded'
    : null;

  function recordArrival(method: ArrivalRecord['method']) {
    const saved = arrivalStore.set((current) =>
      current?.method === 'gps'
        ? current
        : { method, recordedAt: new Date().toISOString() });
    setSaveError(saved ? '' : 'Arrival could not be saved. Browser storage is unavailable or full.');
  }

  async function checkLocation(confirmArrival = false) {
    if (locationInProgress.current ||
      arrivalStore.getSnapshot()?.method === 'gps' ||
      (confirmArrival && location.status !== 'within')) return;

    locationInProgress.current = true;
    setLocation({ status: 'checking' });
    const result = await readLocation();
    locationInProgress.current = false;
    setLocation(result);

    if (confirmArrival && result.status === 'within') {
      recordArrival('gps');
    }
  }

  function recordManualArrival() {
    manualDialogRef.current?.close();
    if (!locationInProgress.current) recordArrival('manual');
  }

  function resetDemoArrival() {
    const saved = arrivalStore.set(null);
    resetDialogRef.current?.close();
    setLocation({ status: 'idle' });
    setSaveError(saved ? '' : 'Arrival could not be reset. Browser storage is unavailable or full.');
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex items-center gap-3">
        <Link
          href="/vendor/dashboard"
          aria-label="Back to dashboard"
          className="flex h-11 w-11 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            className="h-5 w-5"
          >
            <path
              d="M15 18 9 12l6-6M9 12h12"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
        <h1 className="text-3xl font-bold font-serif text-gray-900">Check-in</h1>
      </header>

      <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 sm:p-6">
        <h2 className="text-xl font-bold font-serif text-gray-900">
          {eventDetails.name}
        </h2>
        <p className="text-sm text-gray-500 mt-2">{eventDetails.venue}</p>
        <p className="text-sm text-gray-500 mt-1">{eventDetails.callTime}</p>
        <p className="text-xs text-ink-600 mt-3">Demo venue coordinates. This check-in is a frontend preview.</p>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-gray-100 rounded-lg border border-gray-200 p-6 sm:p-8 flex flex-col items-center justify-center">
          <div
            role="img"
            aria-label={location.status === 'within' ? 'Schematic venue check-in zone with a GPS reading inside the zone' : 'Schematic venue check-in zone'}
            className="relative w-56 h-56 max-w-full rounded-full border-2 border-dashed border-gray-400 bg-white flex-shrink-0"
          >
            {location.status === 'within' && (
              <div className="absolute left-8 top-1/2 -translate-y-1/2 flex flex-col items-center gap-1">
                <span className="h-3 w-3 rounded-full bg-teal-700 ring-4 ring-teal-100" />
                <span className="text-xs font-medium text-gray-700">you</span>
              </div>
            )}
            <div className="absolute right-6 top-1/2 -translate-y-1/2 rounded bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700">
              venue
            </div>
          </div>
          <p className="text-sm text-gray-500 mt-4">{eventDetails.radiusMeters} m check-in area</p>
          <p className="text-xs text-ink-600 mt-1">Schematic · not to scale</p>
        </section>

        <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 sm:p-6 space-y-5">
          <h2 className="text-xl font-bold font-serif text-ink-900">Arrival confirmation</h2>
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-ink-600">Distance to venue</dt>
              <dd className="font-semibold text-ink-900">{measurement ? formatDistance(measurement.distance) : '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-600">Location accuracy</dt>
              <dd className="font-semibold text-ink-900">{measurement ? `±${Math.ceil(measurement.accuracy)} m` : '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-ink-600">Check-in radius</dt>
              <dd className="font-semibold text-ink-900">{eventDetails.radiusMeters} m</dd>
            </div>
          </dl>

          <div aria-live="polite" className="space-y-2">
            <span className={`inline-block rounded-full border px-3 py-1 text-xs font-medium ${recordedStatus
              ? 'border-green-100 bg-green-50 text-green-600'
              : location.status === 'within'
              ? 'border-green-100 bg-green-50 text-green-600'
              : location.status === 'checking' || location.status === 'idle'
                ? 'border-line bg-gray-50 text-ink-600'
                : 'border-amber-100 bg-amber-50 text-amber-800'}`}>
              {recordedStatus ?? locationLabels[location.status]}
            </span>
            {'message' in location && <p className="text-sm text-ink-600">{location.message}</p>}
            {location.status === 'outside' && <p className="text-sm text-ink-600">Move within {eventDetails.radiusMeters} m of the venue to enable GPS check-in, then retry.</p>}
            {location.status === 'within' && !arrival && <p className="text-sm text-ink-600">You can confirm arrival. The browser will take a fresh reading before saving the request.</p>}
            {checking && <p className="text-sm text-ink-600">Keep this page open while your browser gets a fresh reading.</p>}
          </div>

          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          {arrival ? (
            <div role="status" className="rounded-md border border-line bg-gray-50 p-4 text-ink-900">
              <p className="text-sm font-semibold">{arrival.method === 'gps' ? 'GPS arrival recorded' : 'Manual arrival recorded'}</p>
              <p className="mt-1 text-sm text-ink-600">
                Saved as a demo status in this browser. This does not confirm approval from an event manager.
              </p>
              {arrival.method === 'manual' && (
                <button type="button" onClick={() => void checkLocation()} disabled={checking} className={`${secondaryButton} mt-3`}>
                  Try fresh GPS verification
                </button>
              )}
              {arrival.method === 'manual' && location.status === 'within' && (
                <button type="button" onClick={() => void checkLocation(true)} className={`${primaryButton} mt-2`}>
                  Confirm demo GPS arrival
                </button>
              )}
              <button type="button" aria-haspopup="dialog" onClick={() => resetDialogRef.current?.showModal()} className="mt-3 text-sm font-medium text-green-600 hover:underline">
                Reset demo arrival
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button type="button" onClick={() => void checkLocation(true)} disabled={location.status !== 'within'} className={primaryButton}>
                Confirm my arrival
              </button>
              <button type="button" onClick={() => void checkLocation()} disabled={checking} className={secondaryButton}>
                {location.status === 'idle' ? 'Check my location' : checking ? 'Checking location…' : 'Retry Location'}
              </button>
              <button type="button" aria-haspopup="dialog" disabled={checking}
                onClick={() => manualDialogRef.current?.showModal()} className={secondaryButton}>
                Record arrival manually
              </button>
            </div>
          )}
        </section>
      </div>

      <dialog
        ref={manualDialogRef}
        aria-labelledby="manual-verification-title"
        aria-describedby="manual-verification-description"
        className="m-auto w-11/12 max-w-sm rounded-xl border border-green-100 bg-white p-6 shadow-lg backdrop:bg-ink-900/40"
      >
        <h2 id="manual-verification-title" className="text-xl font-bold font-serif text-ink-900">Record arrival manually?</h2>
        <p id="manual-verification-description" className="mt-2 text-sm leading-relaxed text-ink-600">
          This saves a manual arrival in this browser. Contact your event manager to confirm it.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => manualDialogRef.current?.close()} className={secondaryButton}>Cancel</button>
          <button type="button" onClick={recordManualArrival} className={primaryButton}>Record arrival</button>
        </div>
      </dialog>

      <dialog
        ref={resetDialogRef}
        aria-labelledby="reset-arrival-title"
        aria-describedby="reset-arrival-description"
        className="m-auto w-11/12 max-w-sm rounded-xl border border-green-100 bg-white p-6 shadow-lg backdrop:bg-ink-900/40"
      >
        <h2 id="reset-arrival-title" className="text-xl font-bold font-serif text-ink-900">Reset demo arrival?</h2>
        <p id="reset-arrival-description" className="mt-2 text-sm leading-relaxed text-ink-600">
          This removes only the saved demo arrival status. It does not change an actual event-manager record.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => resetDialogRef.current?.close()} className={secondaryButton}>Cancel</button>
          <button type="button" onClick={resetDemoArrival} className={primaryButton}>Reset arrival</button>
        </div>
      </dialog>

      {!arrival && (
        <p className="rounded-lg border border-line bg-white p-5 text-sm text-ink-600">
          Contact your event manager for code or QR verification.
        </p>
      )}
    </div>
  );
}
