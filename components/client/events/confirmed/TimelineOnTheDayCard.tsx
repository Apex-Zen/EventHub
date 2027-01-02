import React from 'react';
import { TimelineItem } from '@/components/client/events/confirmed/types';

interface TimelineOnTheDayCardProps {
  items: TimelineItem[];
}

export default function TimelineOnTheDayCard({ items }: TimelineOnTheDayCardProps) {
  return (
    <aside className="rounded-xl border border-gray-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-5">
      <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--color-ink)]">
        Timeline on the day
      </h2>

      <div className="space-y-4">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 text-sm"
          >
            <span className="text-[var(--ink-muted)] tabular-nums">{item.time}</span>
            <span className="font-medium text-[var(--color-ink)] text-right">
              {item.activity}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}
