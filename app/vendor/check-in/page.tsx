'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Assignment, Confirmation } from '@/app/api/vendor/check-in/validation';
import { profileStore, useVendorProfile } from '../profile/store';
import { arrivalLabel, arrivalTime, checkinRequest, eventTime, optionsFor, radiusMeters,
  readLocation, SessionError, type LocationCheck } from './client';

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

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

function Feedback({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <p role={retry ? 'alert' : 'status'} className="rounded-lg border border-line bg-white p-5 text-sm text-ink-600">
      {message}
      {retry && <button type="button" className="ml-2 text-green-600 hover:underline" onClick={retry}>Retry</button>}
    </p>
  );
}

export default function CheckInPage() {
  const { profile, session, error } = useVendorProfile();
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

      {profile
        ? <Assignments key={session + ':' + profile.vendorId} vendorId={profile.vendorId} />
        : <Feedback message={error || 'Loading check-in…'} retry={error ? profileStore.load : undefined} />}
    </div>
  );
}

function Assignments({ vendorId }: { vendorId: string }) {
  const [rows, setRows] = useState<Assignment[]>();
  const [selected, setSelected] = useState('');
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  function reload() {
    setError('');
    setRows(undefined);
    setRevision(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const { assignments } = await checkinRequest(vendorId, signal);
        if (!Array.isArray(assignments)) throw new Error();
        if (!signal.aborted) setRows(assignments);
      } catch (reason) {
        if (signal.aborted) return;
        if (reason instanceof SessionError) setExpired(true);
        else setError('Could not load assigned events.');
      }
    }
    void load();
    return () => controller.abort();
  }, [vendorId, revision]);

  function confirmed(saved: Confirmation) {
    // Keep the confirmed record visible while rechecking eligibility with the RPC.
    setSelected(saved.assignment_id);
    setRows(current => current?.map(row => row.assignment_id === saved.assignment_id
      ? { ...row, ...saved, can_check_in: false } : row));
    setRevision(value => value + 1);
  }

  if (expired) return <Feedback message="Check-in access changed." retry={() => window.location.reload()} />;
  if (!rows) return <Feedback message={error || 'Loading assignments…'} retry={error ? reload : undefined} />;
  const active = rows.find(row => row.assignment_id === selected) ?? rows.find(row => row.can_check_in) ?? rows[0];
  if (!active) return <Feedback message="No assigned events." />;

  return (
    <>
      {error && <Feedback message="Arrival recorded. Could not refresh assignments." retry={reload} />}
      {rows.length > 1 && (
        <label className="block text-sm font-medium text-ink-600">
          Assignment
          <select value={active.assignment_id} disabled={busy} onChange={event => setSelected(event.target.value)}
            className="mt-2 w-full p-3 border border-line rounded-sm text-sm bg-white focus:outline-none focus:border-green-500">
            {rows.map((row, index) => (
              <option key={row.assignment_id} value={row.assignment_id}>
                {index + 1}. {row.event_name} · {eventTime(row)} · {row.assignment_status.replace('_', ' ')}
              </option>
            ))}
          </select>
        </label>
      )}
      <Arrival key={active.assignment_id + ':' + revision} row={active} vendorId={vendorId}
        setBusy={setBusy} confirmed={confirmed} expire={() => setExpired(true)} reload={reload} />
    </>
  );
}

function Arrival({ row, vendorId, setBusy, confirmed, expire, reload }: {
  row: Assignment; vendorId: string; setBusy: (busy: boolean) => void;
  confirmed: (saved: Confirmation) => void; expire: () => void; reload: () => void;
}) {
  const [location, setLocation] = useState<LocationCheck>({ status: 'idle' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const manualDialogRef = useRef<HTMLDialogElement>(null);
  const measurement = 'measurement' in location ? location.measurement : undefined;
  const checking = location.status === 'checking';
  const recordedStatus = arrivalLabel(row);
  const arrival = row.vendor_checkin_id;
  const { manual, gps, coordinates } = optionsFor(row);
  const gpsDisabled = !gps || checking || saving || Boolean(saveError);

  // Geolocation callbacks cannot be cancelled. Invalidate them before changing sessions or assignments.
  useLayoutEffect(() => () => pending.current?.abort(), []);

  async function submit(action: 'preview' | 'gps' | 'manual') {
    if (pending.current || saveError || (action === 'manual' ? !manual : !gps)) return;
    if (action === 'gps' && location.status !== 'within') return;
    manualDialogRef.current?.close();
    const controller = new AbortController();
    const { signal } = controller;
    pending.current = controller;
    setBusy(true);
    try {
      let body: object = { assignment_id: row.assignment_id, method: action };
      if (action !== 'manual' && gps) {
        setLocation({ status: 'checking' });
        const result = await readLocation(gps);
        if (signal.aborted) return;
        setLocation(result);
        if (action === 'preview' || result.status !== 'within') return;
        const { latitude, longitude, accuracy, measuredAt } = result.measurement;
        body = { ...body, latitude, longitude, accuracy_meters: accuracy,
          measured_at: new Date(measuredAt).toISOString() };
      }
      setSaving(true);
      const { checkin } = await checkinRequest(vendorId, signal, body);
      if (signal.aborted) return;
      if (!checkin || checkin.assignment_id !== row.assignment_id) throw new Error();
      confirmed(checkin);
    } catch (reason) {
      if (signal.aborted) return;
      if (reason instanceof SessionError) expire();
      else setSaveError('Arrival not confirmed. Refresh the assignment before trying again.');
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setSaving(false);
        setBusy(false);
      }
    }
  }

  return (
    <>
      <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 sm:p-6">
        <h2 className="text-xl font-bold font-serif text-gray-900">{row.event_name}</h2>
        <p className="text-sm text-gray-500 mt-2">{[row.venue, row.district].filter(Boolean).join(', ') || 'Venue unavailable'}</p>
        <p className="text-sm text-gray-500 mt-1">{eventTime(row)}</p>
        <p className="text-xs text-ink-600 mt-3">
          Event {row.event_status.replace('_', ' ')} · Assignment {row.assignment_status.replace('_', ' ')} · Arrival {row.arrival_status.replace('_', ' ')}
        </p>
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
          <p className="text-sm text-gray-500 mt-4">{radiusMeters} m check-in area</p>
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
              <dd className="font-semibold text-ink-900">{radiusMeters} m</dd>
            </div>
          </dl>

          <div aria-live="polite" className="space-y-2">
            <span className={`inline-block rounded-full border px-3 py-1 text-xs font-medium ${row.checkin_status === 'rejected' ? 'border-amber-100 bg-amber-50 text-amber-800' : recordedStatus
              ? 'border-green-100 bg-green-50 text-green-600'
              : location.status === 'within'
              ? 'border-green-100 bg-green-50 text-green-600'
              : location.status === 'checking' || location.status === 'idle'
                ? 'border-line bg-gray-50 text-ink-600'
                : 'border-amber-100 bg-amber-50 text-amber-800'}`}>
              {recordedStatus ?? (row.can_check_in ? locationLabels[location.status] : 'Check-in unavailable')}
            </span>
            {'message' in location && <p className="text-sm text-ink-600">{location.message}</p>}
            {location.status === 'outside' && <p className="text-sm text-ink-600">Move within {radiusMeters} m of the venue to enable GPS check-in, then retry.</p>}
            {location.status === 'within' && gps && !saving && !saveError && <p className="text-sm text-ink-600">You can confirm arrival. The browser will take a fresh reading before saving the request.</p>}
            {checking && <p className="text-sm text-ink-600">Keep this page open while your browser gets a fresh reading.</p>}
          </div>

          {!coordinates && <p className="text-sm text-ink-600">GPS check-in is unavailable because venue coordinates have not been configured.</p>}
          {!row.can_check_in && !arrival && <p className="text-sm text-ink-600">
            Check-in requires a confirmed or in-progress event and assignment on the event date in Sri Lanka, with arrival pending.
          </p>}
          {saving && <p role="status" className="text-sm text-ink-600">Recording arrival…</p>}
          {saveError && <Feedback message={saveError} retry={reload} />}
          {arrival ? (
            <div role="status" className="rounded-md border border-line bg-gray-50 p-4 text-ink-900">
              <p className="text-sm font-semibold">{recordedStatus}</p>
              <p className="mt-1 text-sm text-ink-600">{row.checkin_time && arrivalTime(row.checkin_time)}</p>
              {row.checkin_method === 'manual' && gps && (
                <button type="button" onClick={() => void submit('preview')} disabled={gpsDisabled} className={`${secondaryButton} mt-3`}>
                  Check fresh GPS location
                </button>
              )}
              {row.checkin_method === 'manual' && gps && location.status === 'within' && (
                <button type="button" onClick={() => void submit('gps')} disabled={gpsDisabled} className={`${primaryButton} mt-2`}>
                  Confirm GPS arrival
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <button type="button" onClick={() => void submit('gps')} disabled={gpsDisabled || location.status !== 'within'} className={primaryButton}>
                Confirm my arrival
              </button>
              <button type="button" onClick={() => void submit('preview')} disabled={gpsDisabled} className={secondaryButton}>
                {location.status === 'idle' ? 'Check my location' : checking ? 'Checking location…' : 'Retry Location'}
              </button>
              <button type="button" aria-haspopup="dialog" disabled={!manual || checking || saving || Boolean(saveError)}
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
          This records your reported arrival. Your event manager can verify it separately.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => manualDialogRef.current?.close()} className={secondaryButton}>Cancel</button>
          <button type="button" disabled={!manual || checking || saving || Boolean(saveError)} onClick={() => void submit('manual')} className={primaryButton}>Record arrival</button>
        </div>
      </dialog>

      <p className="rounded-lg border border-line bg-white p-5 text-sm text-ink-600">
        Manual and GPS arrivals are Vendor reports. Browser locations can be spoofed and do not prove attendance.
      </p>
    </>
  );
}
