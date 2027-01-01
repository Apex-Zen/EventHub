'use client';

import React from 'react';
import Link from 'next/link';
import { EventSummary } from '@/components/shared/notifications/types';

export default function NotificationEventSidebar({
  event,
}: {
  event?: EventSummary | null;
}) {
  if (!event) return null;
  return (
    <aside className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-xs space-y-4">
      {/* Event Cover Photo */}
      <div className="h-44 w-full overflow-hidden rounded-lg bg-gray-100">
        <img
          src={event.imageSrc}
          alt={event.imageAlt}
          className="h-full w-full object-cover"
        />
      </div>

      {/* Event Title */}
      <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">
        {event.title}
      </h2>

      {/* Metadata Rows */}
      <div className="space-y-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-[var(--ink-muted)]">Date</span>
          <span className="font-medium text-[var(--color-ink)]">{event.date}</span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[var(--ink-muted)]">Package status</span>
          <span className="max-w-[60%] text-right font-medium text-[var(--color-ink)]">
            {event.workflowStatus}
          </span>
        </div>
      </div>

      <Link
        href={event.packageStatusHref}
        className="mt-4 block w-full rounded-lg bg-[var(--color-primary)] py-3 text-center text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-pressed)] no-underline"
      >
        View package status
      </Link>
    </aside>
  );
}

