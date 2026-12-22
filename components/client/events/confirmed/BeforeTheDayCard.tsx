'use client';

import React from 'react';
import Link from 'next/link';
import StatusBadge from '@/components/client/dashboard/StatusBadge';
import { BeforeTheDayItem } from '@/components/client/events/confirmed/types';

interface BeforeTheDayCardProps {
  items: BeforeTheDayItem[];
}

export default function BeforeTheDayCard({ items }: BeforeTheDayCardProps) {
  return (
    <div className="rounded-xl border border-gray-200/80 bg-white p-6 sm:p-8 shadow-xs space-y-5">
      <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--color-ink)]">
        Before the day
      </h2>

      <div className="divide-y divide-gray-100">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-4 py-4 first:pt-1 last:pb-1"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--color-ink)]">
                {item.title}
              </p>
              <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-0.5">
                {item.subtitle}
              </p>
            </div>

            <div className="flex-shrink-0">
              {item.badgeText ? (
                <StatusBadge
                  text={item.badgeText}
                  variant={item.badgeVariant || 'gray'}
                />
              ) : item.actionLabel && item.actionHref ? (
                <Link
                  href={item.actionHref}
                  className="text-sm font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)] transition-colors no-underline"
                >
                  {item.actionLabel}
                </Link>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
