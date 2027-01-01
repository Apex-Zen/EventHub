'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import WaitingTimer from '@/components/client/events/waiting/WaitingTimer';

type PackageRequestStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'cancelled';

interface PackageStatus {
  event: {
    event_id: string;
    event_name: string;
    event_date: string;
  };
  package: {
    package_id: string;
    package_name: string;
    package_status: string;
    total_amount: number;
    created_at: string;
  } | null;
  requests: Array<{
    request_id: string;
    vendor_id: string;
    vendor_name: string;
    category_name: string;
    request_status: PackageRequestStatus;
    vendor_total: number;
  }>;
  review_history: Array<{
    action: string;
    remarks: string | null;
    created_at: string;
  }>;
  booking: {
    booking_id: string;
    booking_number: string;
    booking_status: string;
    confirmed_at: string | null;
  } | null;
  response_deadline: string | null;
}

const statusLabel: Record<PackageRequestStatus, string> = {
  pending: 'Waiting for response',
  accepted: 'Accepted',
  rejected: 'Declined',
  expired: 'Response expired',
  cancelled: 'Cancelled',
};

const statusStyle: Record<PackageRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  accepted: 'bg-green-50 text-green-700',
  rejected: 'bg-red-50 text-red-700',
  expired: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-gray-100 text-gray-600',
};

function formatAmount(amount: number) {
  return `LKR ${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

function packageProgress(status: string) {
  switch (status) {
    case 'pending_review':
      return {
        title: 'Awaiting Event Manager review',
        description:
          'Your package has been submitted. Vendors will be asked to respond after the Event Manager approves it.',
      };
    case 'approved':
      return {
        title: 'Awaiting vendor responses',
        description:
          'The Event Manager approved your package. Booking confirmation follows after every selected vendor accepts.',
      };
    case 'booked':
      return {
        title: 'Booking confirmed',
        description:
          'Every selected vendor accepted your package. You can proceed with payment after this confirmation.',
      };
    case 'rejected':
      return {
        title: 'Package closed',
        description:
          'This package was not completed. Review the decision below, then submit a revised package if needed.',
      };
    default:
      return {
        title: 'Package status',
        description: 'Your package status is being updated.',
      };
  }
}

function WaitingPageContent() {
  const params = useParams<{ eventId: string }>();
  const eventId = params.eventId;
  const [packageStatus, setPackageStatus] = useState<PackageStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let hasLoaded = false;
    let requestInFlight = false;
    async function loadStatus() {
      if (requestInFlight) return;
      requestInFlight = true;
      try {
        const response = await fetch(`/api/client/events/${encodeURIComponent(eventId)}/waiting`, {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok || !result?.data) {
          throw new Error(result?.error?.message ?? 'Could not load package status.');
        }
        setPackageStatus(result.data as PackageStatus);
        setError(null);
        setRefreshError(null);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        const message = loadError instanceof Error
          ? loadError.message
          : 'Could not load package status.';
        if (hasLoaded) setRefreshError(message);
        else setError(message);
      } finally {
        requestInFlight = false;
        if (!controller.signal.aborted && !hasLoaded) {
          hasLoaded = true;
          setLoading(false);
        }
      }
    }

    void loadStatus();
    const refreshInterval = window.setInterval(() => void loadStatus(), 60_000);
    return () => {
      window.clearInterval(refreshInterval);
      controller.abort();
    };
  }, [eventId]);

  if (loading) {
    return <main className="mx-auto max-w-5xl p-6" role="status">Loading package status…</main>;
  }
  if (error || !packageStatus) {
    return (
      <main className="mx-auto max-w-5xl space-y-4 p-6">
        <p role="alert" className="text-sm text-red-700">{error ?? 'Package status is unavailable.'}</p>
        <Link className="text-sm text-[var(--color-primary)] underline" href="/client/dashboard">
          Return to dashboard
        </Link>
      </main>
    );
  }

  const currentPackage = packageStatus.package;
  const progress = packageProgress(currentPackage?.package_status ?? 'none');
  const packageRejected = currentPackage?.package_status === 'rejected';
  const closureDetail = packageStatus.review_history.find(
    (item) => item.action === 'rejected' || item.action === 'expired',
  );

  return (
    <main className="min-h-screen bg-[var(--color-page)] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <Link
            href="/client/events"
            className="mb-3 inline-block text-sm text-[var(--color-primary)] hover:underline"
          >
            ← Back to events
          </Link>
          <p className="text-sm text-[var(--ink-muted)]">Package request</p>
          <h1 className="font-serif text-3xl font-bold text-[var(--color-ink)]">
            {packageStatus.event.event_name}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Event date: {new Date(`${packageStatus.event.event_date}T00:00:00`).toLocaleDateString()}
          </p>
        </header>

        {!currentPackage ? (
          <section className="rounded-lg border border-gray-200 bg-white p-6">
            <h2 className="font-serif text-xl font-bold">No package request found</h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Create a package for this event to begin the approval process.
            </p>
            <Link
              href={`/client/events/${encodeURIComponent(eventId)}/vendors`}
              className="mt-4 inline-flex rounded bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white"
            >
              Build a package
            </Link>
          </section>
        ) : (
          <>
            {refreshError && (
              <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Status refresh failed: {refreshError}
              </p>
            )}
            <section className="rounded-lg border border-[var(--color-pending-tint)] bg-[var(--color-pending-tint)]/40 p-5">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">{progress.title}</h2>
              <p className="mt-1 text-sm leading-relaxed text-[var(--ink-muted)]">{progress.description}</p>
              <p className="mt-3 text-xs text-[var(--ink-muted)]">
                {currentPackage.package_name} · Submitted{' '}
                {new Date(currentPackage.created_at).toLocaleString()}
              </p>
            </section>

            {currentPackage.package_status === 'approved' && packageStatus.response_deadline && (
              <WaitingTimer deadline={packageStatus.response_deadline} />
            )}

            {closureDetail?.remarks && (
              <section className="rounded-lg border border-red-200 bg-red-50 p-4">
                <h2 className="text-sm font-semibold text-red-800">
                  {closureDetail.action === 'expired' ? 'Response deadline' : 'Event Manager feedback'}
                </h2>
                <p className="mt-1 text-sm text-red-700">{closureDetail.remarks}</p>
              </section>
            )}

            {packageStatus.requests.length > 0 && (
              <section>
                <h2 className="mb-3 font-serif text-xl font-bold text-[var(--color-ink)]">
                  Selected vendors
                </h2>
                <ul className="space-y-3">
                  {packageStatus.requests.map((request) => (
                    <li
                      key={request.request_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-white p-4"
                    >
                      <div>
                        <h3 className="font-semibold text-[var(--color-ink)]">{request.vendor_name}</h3>
                        <p className="text-sm text-[var(--ink-muted)]">
                          {request.category_name} · {formatAmount(request.vendor_total)}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusStyle[request.request_status]}`}>
                        {currentPackage.package_status === 'pending_review'
                          ? 'Not yet sent to vendor'
                          : statusLabel[request.request_status]}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {currentPackage.package_status === 'booked' && packageStatus.booking && (
              <section className="rounded-lg border border-green-200 bg-green-50 p-5">
                <h2 className="font-serif text-xl font-bold text-green-900">Booking confirmed</h2>
                <p className="mt-1 text-sm text-green-800">
                  Booking number: <strong>{packageStatus.booking.booking_number}</strong>
                </p>
                <p className="mt-2 text-sm text-green-800">
                  Payment is available after booking confirmation.
                </p>
                <Link
                  href={`/card-payment?bookingId=${encodeURIComponent(packageStatus.booking.booking_id)}&type=deposit`}
                  className="mt-4 inline-flex rounded bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white"
                >
                  Pay deposit
                </Link>
              </section>
            )}

            {packageRejected && (
              <Link
                href={`/client/events/${encodeURIComponent(eventId)}/vendors`}
                className="inline-flex rounded bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-white"
              >
                Build a revised package
              </Link>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function WaitingPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-6">Loading package status…</main>}>
      <WaitingPageContent />
    </Suspense>
  );
}
