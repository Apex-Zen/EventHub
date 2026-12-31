'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';

interface EventDetail {
  event_id: string;
  event_name: string;
  event_type: string;
  event_visibility: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  district: string | null;
  venue: string | null;
  expected_attendees: number | null;
  total_budget: number | null;
  event_status: string;
}

interface PackageRow {
  package_id: string;
  package_name: string;
  total_amount: number;
  package_status: string;
}

interface VendorStatusRow {
  id: string;
  name: string;
  category: string;
  priceFormatted: string;
  status: string;
}

export default function ClientEventDetailPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = String(params?.eventId ?? '');

  const [event, setEvent] = useState<EventDetail | null>(null);
  const [packages, setPackages] = useState<PackageRow[]>([]);
  const [vendors, setVendors] = useState<VendorStatusRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);

    Promise.all([
      fetch(`/api/client/events/${encodeURIComponent(eventId)}`, { cache: 'no-store' }),
      fetch(`/api/client/events/${encodeURIComponent(eventId)}/waiting`, { cache: 'no-store' }),
    ])
      .then(async ([eventRes, waitRes]) => {
        const eventJson = await eventRes.json().catch(() => null);
        if (!eventRes.ok || !eventJson?.success || !eventJson.data?.event) {
          throw new Error(
            eventJson?.error?.message ?? 'Could not load event details.',
          );
        }
        const waitJson = waitRes.ok ? await waitRes.json().catch(() => null) : null;
        if (cancelled) return;
        const loadedEvent = eventJson.data.event as EventDetail;
        if (loadedEvent.event_status === 'cancelled') {
          router.replace(`/client/events/${encodeURIComponent(eventId)}/cancel`);
          return;
        }
        setEvent(loadedEvent);
        setPackages(Array.isArray(eventJson.data.packages) ? eventJson.data.packages : []);
        setVendors(Array.isArray(waitJson?.data?.vendors) ? waitJson.data.vendors : []);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Network error loading event.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 text-sm text-[var(--ink-muted)] sm:px-6 lg:px-8">
        Loading event details…
      </div>
    );
  }

  if (errorMessage || !event) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {errorMessage ?? 'Event not found.'}
        </div>
        <Link
          href="/client/events"
          className="mt-4 inline-block text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          ← Back to My events
        </Link>
      </div>
    );
  }

  const isReadOnly =
    event.event_status === 'completed' || event.event_status === 'cancelled';

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/client/events"
          className="text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          ← Back to My events
        </Link>
      </div>

      <header className="flex flex-col gap-4 rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-block rounded-full bg-[var(--color-primary-tint)] px-3 py-0.5 text-xs font-medium capitalize text-[var(--color-primary)]">
            {event.event_status.replaceAll('_', ' ')}
          </span>
          <h1 className="mt-2 font-serif text-3xl font-bold text-[var(--color-ink)]">
            {event.event_name}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {[
              event.event_type,
              event.event_date,
              event.district,
              event.expected_attendees != null
                ? `${event.expected_attendees} guests`
                : null,
              event.total_budget != null
                ? `Budget LKR ${Number(event.total_budget).toLocaleString()}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {!isReadOnly && (
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/client/events/${encodeURIComponent(eventId)}/waiting`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary-tint)]/50 no-underline"
            >
              Vendor status
            </Link>
            <Link
              href={`/client/events/${encodeURIComponent(eventId)}/cancel`}
              className="inline-flex h-10 items-center justify-center rounded-md border border-red-200 px-4 text-sm font-medium text-red-600 hover:bg-red-50 no-underline"
            >
              Cancel event
            </Link>
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
          <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">
            Packages
          </h2>
          {packages.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">
              No packages created for this event yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-gray-100">
              {packages.map((pkg) => (
                <div key={pkg.package_id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-[var(--color-ink)]">{pkg.package_name}</p>
                    <p className="text-xs capitalize text-[var(--ink-muted)]">
                      {pkg.package_status.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <span className="font-semibold text-[var(--color-ink)]">
                    LKR {Number(pkg.total_amount).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
          <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">
            Vendors
          </h2>
          {vendors.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--ink-muted)]">
              No vendor requests for this event yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-gray-100">
              {vendors.map((v) => (
                <div key={v.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-[var(--color-ink)]">{v.name}</p>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {v.category} · {v.priceFormatted}
                    </p>
                  </div>
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-[var(--color-ink)]">
                    {v.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
