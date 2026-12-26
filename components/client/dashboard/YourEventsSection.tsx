'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import EventListItem from '@/components/client/dashboard/EventListItem';
import { EventItemData, EventTabCategory, YourEventsSectionProps } from '@/components/client/dashboard/types';

const TABS: { id: EventTabCategory; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'drafts', label: 'Drafts' },
];

export default function YourEventsSection({
  title = 'Your events',
  seeAllHref,
  events = [],
}: YourEventsSectionProps) {
  const eventList = events;
  const [activeTab, setActiveTab] = useState<EventTabCategory>('upcoming');

  const getCategory = (event: EventItemData): EventTabCategory => {
    if (event.tabCategory) return event.tabCategory;
    if (event.isDraft || /draft|in progress|planning/i.test(event.statusText)) {
      return 'drafts';
    }
    if (/completed/i.test(event.statusText)) return 'past';
    if (/cancelled/i.test(event.statusText)) return 'cancelled';
    return 'upcoming';
  };

  const visibleEvents = eventList.filter((e) => getCategory(e) === activeTab);

  return (
    <section
      aria-labelledby="your-events-heading"
      className="bg-white rounded-lg shadow-sm border border-gray-200/80 p-6 sm:p-8"
    >
      <div className="flex justify-between items-center mb-6 sm:mb-8">
        <h2
          id="your-events-heading"
          className="font-serif text-2xl sm:text-3xl font-bold text-[var(--color-ink)] leading-tight"
        >
          {title}
        </h2>
        {seeAllHref && <Link
          href={seeAllHref}
          className="text-sm font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)] no-underline hover:no-underline transition-colors"
        >
          See all
        </Link>}
      </div>

      <div role="tablist" aria-label="Event status" className="flex gap-6 border-b border-gray-200 mb-2 overflow-x-auto no-scrollbar">
        {TABS.map((tab) => {
          const count = eventList.filter((e) => getCategory(e) === tab.id).length;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${tab.id}-tab`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls="events-panel"
              onClick={() => setActiveTab(tab.id)}
              className={`-mb-px border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-gray-500 hover:text-[var(--color-ink)]'
              }`}
            >
              {tab.label} <span className="ml-1.5 text-xs text-gray-500">{count}</span>
            </button>
          );
        })}
      </div>

      <div
        id="events-panel"
        role="tabpanel"
        aria-labelledby={`${activeTab}-tab`}
        className="divide-y divide-gray-100"
      >
        {visibleEvents.length ? (
          visibleEvents.map((event) => (
            <EventListItem
              key={event.id}
              event={event}
            />
          ))
        ) : (
          <p className="py-8 text-center text-sm text-[var(--ink-muted)]">
            No {activeTab} events.
          </p>
        )}
      </div>
    </section>
  );
}
