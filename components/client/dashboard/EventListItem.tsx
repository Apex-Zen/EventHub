'use client';

import Link from 'next/link';
import React, { useRef, useState } from 'react';
import StatusBadge from '@/components/client/dashboard/StatusBadge';
import { EventListItemProps } from '@/components/client/dashboard/types';

export default function EventListItem({
  event,
}: EventListItemProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [details, setDetails] = useState("");
  async function openEvent() {
    dialog.current?.showModal();
    setDetails("Loading event…");
    try {
      const response = await fetch("/api/client/events/" + encodeURIComponent(event.id), {cache:"no-store"});
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) {
        console.error("[EventListItem] Failed to load event:", response.status, event.id, result);
        setDetails(
          result?.error?.message ??
            `Event details unavailable (${response.status}). Please try again.`,
        );
        return;
      }
      const row = result?.data?.event;
      if (!row) {
        setDetails("Event details unavailable. Please try again.");
        return;
      }
      setDetails(
        [
          row.event_type,
          row.event_visibility,
          row.start_time,
          row.expected_attendees != null ? row.expected_attendees + " guests" : null,
        ]
          .filter(Boolean)
          .join(" · ") || "No additional details.",
      );
    } catch (err) {
      console.error("[EventListItem] Network/parse error:", event.id, err);
      setDetails("Event details unavailable. Please try again.");
    }
  }

  return (
    <div className="flex items-center justify-between py-4 sm:py-5 gap-4 transition hover:bg-gray-50/70 -mx-2 px-2 sm:-mx-3 sm:px-3 rounded-lg">
      {/* Event Details Left Side */}
      <div className="flex items-center gap-4 sm:gap-6 min-w-0">
        <div className="w-24 h-16 sm:w-28 sm:h-20 rounded-md overflow-hidden bg-gray-200 flex-shrink-0">
          <img
            src={event.imageSrc}
            alt={event.imageAlt || event.title}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0">
          <h4 className="font-serif font-bold text-lg sm:text-xl text-[var(--color-ink)] leading-snug truncate">
            {event.title}
          </h4>
          <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-1 leading-normal truncate">
            {event.subtitle}
            {event.lastEdited && (
              <span className="text-gray-400"> · Edited {event.lastEdited}</span>
            )}
          </p>
        </div>
      </div>

      {/* Status & Action Right Side */}
      <div className="flex items-center gap-4 sm:gap-5 flex-shrink-0">
        <StatusBadge text={event.statusText} variant={event.statusVariant} />
        {event.isDraft ? (
          <button
            type="button"
            className="text-sm font-medium text-[var(--color-ink)] hover:text-[var(--color-primary)]"
            onClick={openEvent}
          >
            Open
          </button>
        ) : event.statusText.toLowerCase() === 'submitted' ? (
          <>
            <Link
              href={`/client/events/${encodeURIComponent(event.id)}/cancel`}
              className="text-sm font-medium text-red-600 hover:text-red-700 no-underline"
            >
              Cancel
            </Link>
            <Link
              href={`/client/events/${encodeURIComponent(event.id)}/waiting`}
              className="text-sm font-medium text-[var(--color-ink)] hover:text-[var(--color-primary)] no-underline"
            >
              Open
            </Link>
          </>
        ) : event.statusText.toLowerCase() === 'cancelled' ? (
          <Link
            href={`/client/events/${encodeURIComponent(event.id)}/cancel`}
            className="text-sm font-medium text-[var(--color-ink)] hover:text-[var(--color-primary)] no-underline"
          >
            Open
          </Link>
        ) : (
          <Link
            href={`/client/events/${encodeURIComponent(event.id)}`}
            className="text-sm font-medium text-[var(--color-ink)] hover:text-[var(--color-primary)] no-underline"
          >
            Open
          </Link>
        )}
        <dialog ref={dialog} aria-label={event.title} className="m-auto max-w-md p-6 rounded-lg shadow-lg backdrop:bg-black/40">
          <h3 className="font-serif text-xl">{event.title}</h3>
          <p className="my-3">{event.subtitle}</p>
          <p aria-live="polite">{details}</p>
          <div className="mt-4 flex items-center gap-4">
            {event.isDraft && (
              <Link
                href={`/client/events/create?draft=${encodeURIComponent(event.id)}`}
                className="text-sm font-medium text-[var(--color-primary)] hover:underline"
              >
                Continue editing
              </Link>
            )}
            <button
              type="button"
              className="text-sm font-medium text-teal-700"
              onClick={() => dialog.current?.close()}
            >
              Close
            </button>
          </div>
        </dialog>
      </div>
    </div>
  );
}
