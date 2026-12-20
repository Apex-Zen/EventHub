'use client';

import React from 'react';
import Link from 'next/link';

import { blockedDatesStore, calendarDays, calendarWeekdays, dateInMonth, initialMonth, useDiarySlots } from '@/app/vendor/diary/store';
import { usePackageRequests } from '@/app/vendor/package-requests/use-package-requests';

export default function VendorDiaryCard() {
  const requests = usePackageRequests();
  const slots = useDiarySlots(requests);
  const blocked = blockedDatesStore.useValue();
  const { days, leadingCells } = calendarDays(initialMonth);

  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-full flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-gray-900 font-serif">Diary, December 2026</h3>
          <Link href="/vendor/diary" className="text-xs text-teal-700 font-semibold hover:underline">
            Open diary
          </Link>
        </div>

        {/* Days Header */}
        <div className="grid grid-cols-7 gap-1 text-center mb-2">
          {calendarWeekdays.map((day, idx) => (
            <div key={idx} className="text-xs font-medium text-gray-400">
              {day[0]}
            </div>
          ))}
        </div>

        {/* Calendar Days Grid */}
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {Array.from({ length: leadingCells }, (_, index) => <div className="h-7" key={`empty-${index}`} />)}
          
          {days.map((day) => {
            const date = dateInMonth(initialMonth, day);
            const daySlots = Object.values(slots[date] ?? {});
            const isBooked = daySlots.includes('booked');
            const isHeld = daySlots.includes('held');
            const isBlocked = blocked.some((entry) => entry.date === date);
            const status = [isBooked && 'Booked', isHeld && 'Held', isBlocked && 'Blocked'].filter(Boolean).join(', ') || 'Free';

            return (
              <div
                key={day}
                title={`${day} December · ${status}`}
                className={`h-7 flex items-center justify-center rounded-md font-medium ${
                  isBooked
                    ? 'bg-teal-700 text-white font-bold'
                    : isHeld
                    ? 'bg-amber-100 text-amber-800'
                    : isBlocked ? 'bg-gray-200 text-gray-900' : 'text-gray-700'
                }`}
              >
                {day}
              </div>
            );
          })}
        </div>
      </div>

      {/* Legend Footer */}
      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500">
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-teal-700 block"></span>
          <span>Booked</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 border border-amber-300 block"></span>
          <span>Held</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-gray-200 block"></span>
          <span>Blocked</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm border border-gray-300 block"></span>
          <span>Free</span>
        </div>
      </div>
    </div>
  );
}