'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  CancelHeroBanner,
  CancelReasonCard,
  CancelPenaltyCard,
} from '@/components/client/events/cancel';

export default function CancelEventPage() {
  const params = useParams();
  const router = useRouter();
  const eventId = (params?.eventId as string) || '';
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [eventInfo, setEventInfo] = useState<{
    event_name: string;
    event_date: string;
    event_status: string;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!eventId) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    fetch(`/api/client/events/${encodeURIComponent(eventId)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (!cancelled && json?.success && json.data?.event) {
          setEventInfo(json.data.event);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const confirmedHref = '/client/events';

  const handleRequestCancellation = async () => {
    setCancelError(null);
    try {
      const res = await fetch(
        `/api/client/events/${encodeURIComponent(eventId)}/cancel`,
        { method: 'POST' },
      );
      const result = await res.json().catch(() => null);
      if (!res.ok || !result?.success) {
        setCancelError(
          result?.error?.message ?? 'Could not cancel this event.',
        );
        return;
      }
      router.push('/client/events');
      router.refresh();
    } catch {
      setCancelError('Network error while cancelling event.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <CancelHeroBanner
          subtitle="Review your cancellation details below."
        />

        {cancelError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {cancelError}
          </div>
        )}

        {/* Main 2-Column Layout */}
        {isLoading ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 text-sm text-[var(--ink-muted)]">
            Loading event details…
          </div>
        ) : eventInfo?.event_status === 'cancelled' ? (
          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
                Cancellation & Refund Status
              </h2>
              <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
                Cancelled
              </span>
            </div>
            <p className="text-sm text-[var(--ink-muted)]">
              {eventInfo.event_name} · {eventInfo.event_date}
            </p>
            <div className="rounded-lg border border-gray-100 bg-gray-50 p-4 text-sm text-[var(--color-ink)]">
              No payment was made, so no refund is required.
            </div>
            <div>
              <Link
                href="/client/events"
                className="text-sm font-medium text-[var(--color-primary)] hover:underline"
              >
                ← Back to My events
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8">
              <CancelReasonCard
                keepEventHref={confirmedHref}
                onRequestCancellation={handleRequestCancellation}
              />
            </div>

            <div className="lg:col-span-4 lg:sticky lg:top-6">
              <CancelPenaltyCard />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
