'use client';

import React from 'react';
import Link from 'next/link';
import type { EventManagerTodayEvent } from '@/services/eventManagerDashboardApi';

interface TodayEventsCardProps {
  events: EventManagerTodayEvent[];
}

export const TodayEventsCard: React.FC<TodayEventsCardProps> = ({ events }) => {
  const safeEvents = Array.isArray(events)
    ? events.filter(
        (evt) =>
          evt &&
          typeof evt.id === 'string' &&
          typeof evt.name === 'string' &&
          typeof evt.status === 'string'
      )
    : [];

  return (
    <div className="bg-white rounded-lg p-6 border border-gray-100 shadow-2xs transition-shadow duration-200 hover:shadow-md">
      <div className="flex items-center justify-between pb-4 border-b border-gray-100 mb-2">
        <h2 className="font-serif text-xl font-bold text-slate-900 tracking-tight">
          Today
        </h2>
        <span className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping inline-block" />
          Live Monitoring
        </span>
      </div>

      <div className="divide-y divide-gray-100">
        {safeEvents.map((evt) => {
          const isLive = evt.status === 'in_progress';
          return (
            <Link
              key={evt.id}
              href={isLive ? '/admin/warroom' : '/admin/analytics'}
              className="py-4 flex items-center justify-between gap-3 group hover:bg-slate-50/60 -mx-2 px-2 rounded-md transition-colors"
            >
              <div>
                <h3 className="font-medium text-[15px] text-slate-900 group-hover:text-emerald-700 transition-colors">
                  {evt.name}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {evt.location} · {evt.status.replaceAll('_', ' ')}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                  isLive
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    : evt.status === 'completed'
                      ? 'bg-slate-50 text-slate-600 border-slate-200'
                      : 'bg-amber-50 text-amber-600 border-amber-200'
                }`}>
                  {isLive ? 'Live' : evt.status.replaceAll('_', ' ')}
                </span>
              </div>
            </Link>
          );
        })}
        {safeEvents.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-500">
            No events scheduled for today.
          </p>
        )}
      </div>
    </div>
  );
};