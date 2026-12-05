'use client';

import React, { useEffect, useRef, useState } from 'react';

type SlotName = 'Day' | 'Night';
type SlotStatus = 'booked' | 'held';

const baseSlots: Record<number, Partial<Record<SlotName, SlotStatus>>> = {
  5: { Day: 'booked' },
  12: { Night: 'held' },
  19: { Day: 'booked', Night: 'booked' },
  26: { Night: 'booked' },
};

type BlockedEntry = { id: string; day: number; slots: SlotName[]; reason: string };

type FormErrors = {
  date?: string;
  slots?: string;
  availability?: Partial<Record<SlotName, string>>;
};

const initialBlocked: BlockedEntry[] = [
  { id: 'b-24', day: 24, slots: ['Day', 'Night'], reason: 'Family function' },
  { id: 'b-25', day: 25, slots: ['Day', 'Night'], reason: 'Christmas' },
];

function formatDay(day: number) {
  const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return `${weekdayNames[day % 7]} ${day} Dec`;
}

function slotsLabel(slots: SlotName[]) {
  if (slots.includes('Day') && slots.includes('Night')) return 'day and night';
  if (slots.includes('Day')) return 'day';
  return 'night';
}

export default function VendorDiary() {
  const [blocked, setBlocked] = useState<BlockedEntry[]>(initialBlocked);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<SlotName[]>([]);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const blockDateCardRef = useRef<HTMLDivElement>(null);
  const blockDateSelectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const toggleSlot = (slot: SlotName) => {
    setSelectedSlots((current) =>
      current.includes(slot)
        ? current.filter((selectedSlot) => selectedSlot !== slot)
        : (['Day', 'Night'] as SlotName[]).filter(
            (orderedSlot) => orderedSlot === slot || current.includes(orderedSlot),
          ),
    );
    setErrors((current) => ({
      ...current,
      slots: undefined,
      availability: current.availability
        ? { ...current.availability, [slot]: undefined }
        : undefined,
    }));
  };

  const handleBlockDate = () => {
    const nextErrors: FormErrors = {};

    if (selectedDay === null) {
      nextErrors.date = 'Choose a date';
    }

    if (selectedSlots.length === 0) {
      nextErrors.slots = 'Select Day, Night or both';
    }

    if (selectedDay !== null) {
      const availability: Partial<Record<SlotName, string>> = {};

      selectedSlots.forEach((slot) => {
        const baseStatus = baseSlots[selectedDay]?.[slot];
        const blockedEntry = blocked.find((entry) => entry.day === selectedDay);

        if (baseStatus === 'booked') {
          availability[slot] = `${formatDay(selectedDay)} ${slot} is already booked.`;
        } else if (baseStatus === 'held') {
          availability[slot] = `${formatDay(selectedDay)} ${slot} is already held by a request.`;
        } else if (blockedEntry?.slots.includes(slot)) {
          availability[slot] = `${formatDay(selectedDay)} ${slot} is already blocked.`;
        }
      });

      if (Object.keys(availability).length > 0) {
        nextErrors.availability = availability;
      }
    }

    setErrors(nextErrors);

    if (
      Object.keys(nextErrors).length === 0 &&
      selectedDay !== null &&
      selectedSlots.length > 0
    ) {
      setBlocked((current) => {
        const existingEntry = current.find((entry) => entry.day === selectedDay);
        const orderedSlots = (['Day', 'Night'] as SlotName[]).filter((slot) =>
          selectedSlots.includes(slot),
        );
        const trimmedReason = reason.trim();

        if (existingEntry) {
          const mergedSlots = (['Day', 'Night'] as SlotName[]).filter(
            (slot) => existingEntry.slots.includes(slot) || orderedSlots.includes(slot),
          );

          return current
            .map((entry) =>
              entry.id === existingEntry.id
                ? {
                    ...entry,
                    slots: mergedSlots,
                    reason: trimmedReason ? trimmedReason : entry.reason,
                  }
                : entry,
            )
            .sort((a, b) => a.day - b.day);
        }

        const blockedEntry: BlockedEntry = {
          id: `b-${selectedDay}`,
          day: selectedDay,
          slots: orderedSlots,
          reason: trimmedReason || 'No reason given',
        };

        // TODO: replace with POST /api/vendor/diary/blocked-dates when backend is ready
        return [...current, blockedEntry].sort((a, b) => a.day - b.day);
      });

      setSelectedDay(null);
      setSelectedSlots([]);
      setReason('');
      setErrors({});
      const orderedSlots = (['Day', 'Night'] as SlotName[]).filter((slot) =>
        selectedSlots.includes(slot),
      );
      setToast({
        title: 'Date blocked',
        message: `${formatDay(selectedDay)} (${slotsLabel(orderedSlots)}) is now hidden from clients.`,
      });
    }
  };

  const handleUnblock = (entry: BlockedEntry) => {
    setBlocked((current) => current.filter((item) => item.id !== entry.id));
    setToast({
      title: 'Date unblocked',
      message: `${formatDay(entry.day)} is free again.`,
    });

    // TODO: replace with DELETE /api/vendor/diary/blocked-dates/:id when backend is ready
  };

  const handleManageBlockedDates = () => {
    blockDateCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    blockDateSelectRef.current?.focus();
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      
      {/* Top Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Diary</h1>
        <button
          type="button"
          onClick={handleManageBlockedDates}
          className="text-sm font-medium text-green-600 mb-1 cursor-pointer hover:underline bg-transparent p-0 border-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
        >
          Manage blocked dates
        </button>
        <p className="text-sm text-ink-600">
          Booked, free and blocked slots. Dates become Booked only when you accept a client request.
        </p>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Section: Calendar Component (Takes 8 columns) */}
        <div className="lg:col-span-8 bg-white rounded-sm shadow-sm border border-line p-4 sm:p-6">
          
          {/* Calendar Month & Legend Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
            
            {/* Month Navigation */}
            <div className="flex items-center space-x-4">
              <button type="button" className="p-1 rounded-sm border border-line hover:bg-page text-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600">
                &larr;
              </button>
              <h2 className="font-serif font-bold text-lg text-ink-900">December 2026</h2>
              <button type="button" className="p-1 rounded-sm border border-line hover:bg-page text-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600">
                &rarr;
              </button>
            </div>

            {/* Status Legend */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-ink-600">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-green-600 inline-block"></span>
                <span>Booked</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm border border-amber-400 bg-amber-50 inline-block"></span>
                <span>Held by a request</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-gray-200 inline-block"></span>
                <span>Blocked</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm border border-line bg-white inline-block"></span>
                <span>Free</span>
              </div>
            </div>

          </div>

          {/* Calendar Days Header */}
          <div className="grid grid-cols-7 border-b border-line text-xs font-bold text-green-600 uppercase tracking-wider pb-2 mb-2 text-center">
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
            <div>Sun</div>
          </div>

          {/* Calendar Grid (Days) */}
          <div className="grid grid-cols-7 auto-rows-fr gap-px bg-line border border-line">
            <div className="bg-white min-h-[90px] p-2 text-xs text-ink-400"></div>
            {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => {
              const blockedEntry = blocked.find((entry) => entry.day === day);
              const badges: Array<{ slot: SlotName; type: 'booked' | 'held' | 'blocked' }> = [];

              (['Day', 'Night'] as SlotName[]).forEach((slot) => {
                const baseStatus = baseSlots[day]?.[slot];
                if (baseStatus) badges.push({ slot, type: baseStatus });
              });

              if (blockedEntry) {
                (['Day', 'Night'] as SlotName[]).forEach((slot) => {
                  if (blockedEntry.slots.includes(slot)) badges.push({ slot, type: 'blocked' });
                });
              }

              return (
                <div
                  key={day}
                  className={`bg-white min-h-[90px] p-1 sm:p-2 text-xs text-ink-900 font-medium${badges.length > 1 ? ' space-y-1' : ''}`}
                >
                  <span className="block mb-1">{day}</span>
                  {badges.map((badge) => (
                    <div
                      key={`${badge.slot}-${badge.type}`}
                      className={
                        badge.type === 'booked'
                          ? 'bg-green-600 text-white rounded-sm px-1.5 py-0.5 text-[10px] text-center font-medium'
                          : badge.type === 'held'
                            ? 'bg-amber-100 text-amber-800 border border-amber-300 rounded-sm px-1.5 py-0.5 text-[10px] text-center font-medium'
                            : 'bg-gray-200 text-ink-700 rounded-sm px-1.5 py-0.5 text-[10px] text-center font-medium'
                      }
                    >
                      {badge.slot}
                    </div>
                  ))}
                </div>
              );
            })}
            <div className="bg-white min-h-[90px] p-2 text-xs text-ink-400"></div>
            <div className="bg-white min-h-[90px] p-2 text-xs text-ink-400"></div>
            <div className="bg-white min-h-[90px] p-2 text-xs text-ink-400"></div>

          </div>

        </div>

        {/* Right Section: Block a date & Blocked dates (Takes 4 columns) */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Block a date Form Card */}
          <div ref={blockDateCardRef} className="bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4">
            <h3 className="font-serif font-bold text-xl text-ink-900">Block a date</h3>

            <div>
              <label htmlFor="block-date" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Date</label>
              <select
                ref={blockDateSelectRef}
                id="block-date"
                value={selectedDay ?? ''}
                onChange={(event) => {
                  setSelectedDay(event.target.value ? Number(event.target.value) : null);
                  setErrors((current) => ({
                    ...current,
                    date: undefined,
                    availability: undefined,
                  }));
                }}
                aria-describedby={errors.date ? 'block-date-error' : undefined}
                className="w-full p-3 border border-line rounded-sm text-sm bg-white text-ink-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus:border-green-600"
              >
                <option value="">Choose a date</option>
                {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                  <option key={day} value={day}>{formatDay(day)}</option>
                ))}
              </select>
              {errors.date && (
                <p id="block-date-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.date}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Slot</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={selectedSlots.includes('Day')}
                  onClick={() => toggleSlot('Day')}
                  aria-describedby={
                    errors.slots
                      ? 'block-slots-error'
                      : errors.availability?.Day
                        ? 'block-day-error'
                        : undefined
                  }
                  className={`py-2.5 text-xs font-medium border rounded-sm hover:border-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600${selectedSlots.includes('Day') ? ' border-green-600 bg-green-50 text-green-600' : ' border-line text-ink-900'}`}
                >
                  Day
                </button>
                <button
                  type="button"
                  aria-pressed={selectedSlots.includes('Night')}
                  onClick={() => toggleSlot('Night')}
                  aria-describedby={
                    errors.slots
                      ? 'block-slots-error'
                      : errors.availability?.Night
                        ? 'block-night-error'
                        : undefined
                  }
                  className={`py-2.5 text-xs font-medium border rounded-sm hover:border-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600${selectedSlots.includes('Night') ? ' border-green-600 bg-green-50 text-green-600' : ' border-line text-ink-900'}`}
                >
                  Night
                </button>
              </div>
              {errors.slots && (
                <p id="block-slots-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.slots}
                </p>
              )}
              {errors.availability?.Day && (
                <p id="block-day-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.availability.Day}
                </p>
              )}
              {errors.availability?.Night && (
                <p id="block-night-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.availability.Night}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="block-reason" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Reason</label>
              <input
                id="block-reason"
                type="text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="e.g. Family function"
                className="w-full p-3 border border-line rounded-sm text-sm text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus:border-green-600"
              />
            </div>

            <button type="button" onClick={handleBlockDate} className="w-full py-3 bg-green-600 text-white font-medium hover:bg-[#14532d] transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2">
              Block date
            </button>

            <p className="text-xs text-ink-400 leading-relaxed">
              Blocked slots are hidden from clients.
            </p>
          </div>

          {/* Blocked Dates List Card */}
          <div className="bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4">
            <h3 className="font-serif font-bold text-lg text-ink-900">Blocked dates</h3>

            <div className="divide-y divide-line">
              {blocked.length === 0 ? (
                <p className="text-xs text-ink-400">No blocked dates.</p>
              ) : (
                blocked.map((entry) => (
                  <div key={entry.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-ink-900">
                        {formatDay(entry.day)}, {slotsLabel(entry.slots)}
                      </p>
                      <p className="text-xs text-ink-400">{entry.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUnblock(entry)}
                      className="text-xs font-medium text-green-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
                    >
                      Unblock
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-80 z-50 rounded-sm shadow-sm px-4 py-3 text-sm flex items-start gap-3 bg-green-50 border border-green-100 text-green-600"
          >
            <div>
              <p className="font-bold">{toast.title}</p>
              <p>{toast.message}</p>
            </div>
            <button
              type="button"
              aria-label="Close message"
              onClick={() => setToast(null)}
              className="ml-auto text-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
            >
              &#x2715;
            </button>
          </div>
        )}
      </div>

    </div>
  );
}