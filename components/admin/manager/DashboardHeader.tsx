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
  managerName,
  dateLabel,
  eventsThisWeek = 0,
}: DashboardHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {managerName ? `Good morning, ${managerName}` : 'Event Manager dashboard'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {dateLabel ? `${dateLabel} · ${eventsThisWeek} events this week` : 'Loading dashboard…'}
        </p>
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
