'use client';

import React from 'react';
import Link from 'next/link';
import { Radio } from 'lucide-react';

interface DashboardHeaderProps {
  managerName?: string;
  dateLabel?: string;
  eventsThisWeek?: number;
}

export function DashboardHeader({
  dateLabel,
  eventsThisWeek,
  managerName,
}: DashboardHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Good morning{managerName ? `, ${managerName}` : ''}
        </h1>
        {(dateLabel || eventsThisWeek !== undefined) && (
          <p className="mt-1 text-sm text-slate-500">
            {dateLabel}
            {dateLabel && eventsThisWeek !== undefined ? ' · ' : ''}
            {eventsThisWeek !== undefined ? `${eventsThisWeek} events this week` : ''}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        <Link
          href="/admin/warroom"
          className="inline-flex items-center gap-2 rounded-lg bg-green-500 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-green-600"
        >
          <Radio className="h-4 w-4" />
          Open War Room
        </Link>
      </div>
    </div>
  );
}
