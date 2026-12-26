
'use client';

import React, { type KeyboardEvent, useEffect, useRef, useState } from 'react';

import { calendarDays, calendarWeekdays, dateInMonth, type SlotName } from './store';
import { profileStore, useVendorProfile } from '../profile/store';
import { changeBlock, loadMonth, mapAvailability } from './client';

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

type FormErrors = {
  date?: string;
  slots?: string;
  availability?: Partial<Record<SlotName, string>>;
};

function formatDay(date: number, includeYear = false) {
  const label = dayLabel.format(date).replace(',', '');
  return includeYear ? `${label} ${new Date(date).getUTCFullYear()}` : label;
}

function slotsLabel(slots: SlotName[]) {
  if (slots.includes('Day') && slots.includes('Night')) return 'day and night';
  if (slots.includes('Day')) return 'day';
  return 'night';
}

function BlockDatePicker({ month, selectedDate, invalid, onSelect }: {
  month: Date;
  selectedDate: number | null;
  invalid: boolean;
  onSelect: (date: number | null) => void;
}) {
  const [activeDate, setActiveDate] = useState<number | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dayRef = useRef<HTMLButtonElement>(null);
  const focusDay = useRef(false);
  const open = activeDate !== null;
  const pickerMonth = open ? new Date(dateInMonth(new Date(activeDate), 1)) : month;
  const { days, leadingCells } = calendarDays(pickerMonth);

  useEffect(() => {
    if (!open) return;

    function closeOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) setActiveDate(null);
    }

    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress);
  }, [open]);

  useEffect(() => {
    if (activeDate !== null && focusDay.current) {
      dayRef.current?.focus({ preventScroll: true });
      focusDay.current = false;
    }
  }, [activeDate]);

  function closePicker() {
    setActiveDate(null);
    triggerRef.current?.focus();
  }

  function moveMonth(offset: number) {
    const target = new Date(pickerMonth);
    target.setUTCMonth(target.getUTCMonth() + offset);
    return target.getTime();
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, date: number) {
    const day = new Date(date);
    const weekday = (day.getUTCDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday,
    };
    let nextDate: number;

    if (event.key === 'PageUp' || event.key === 'PageDown') {
      nextDate = moveMonth(event.key === 'PageUp' ? -1 : 1);
    } else if (Object.hasOwn(offsets, event.key)) {
      nextDate = dateInMonth(day, day.getUTCDate() + offsets[event.key]);
    } else {
      return;
    }

    event.preventDefault();
    if (date !== nextDate) {
      focusDay.current = true;
      setActiveDate(nextDate);
    }
  }

  return (
    <div
      ref={pickerRef}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !focusDay.current && !event.currentTarget.contains(event.relatedTarget)) setActiveDate(null);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          closePicker();
        }
      }}
    >
      <button
        ref={triggerRef}
        id="block-date"
        type="button"
        aria-labelledby="block-date-label block-date-value"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? 'block-date-picker' : undefined}
        aria-describedby={invalid ? 'block-date-error' : undefined}
        onClick={() => {
          if (open) closePicker();
          else {
            focusDay.current = true;
            setActiveDate(selectedDate ?? month.getTime());
          }
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-sm border p-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors ${selectedDate !== null || open ? 'border-green-500 bg-green-50 text-green-600' : 'border-line bg-white text-ink-600 hover:border-green-500'}`}
      >
        <span id="block-date-value">{selectedDate === null ? 'Choose a date' : formatDay(selectedDate, true)}</span>
        <svg aria-hidden="true" className="size-4 shrink-0 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      </button>

      {open && (
        <div id="block-date-picker" role="dialog" aria-label="Choose a date to block" className="absolute right-0 top-full z-20 mt-2 w-64 max-w-[calc(100vw_-_3rem)] rounded-lg border border-green-100 bg-white p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between gap-2 text-sm text-ink-900">
            <button type="button" aria-label="Previous month in date picker" onClick={() => setActiveDate(moveMonth(-1))} className="size-8 rounded-md text-green-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-500">
              <span aria-hidden="true">‹</span>
            </button>
            <p aria-live="polite" className="font-semibold">{monthLabel.format(pickerMonth)}</p>
            <button type="button" aria-label="Next month in date picker" onClick={() => setActiveDate(moveMonth(1))} className="size-8 rounded-md text-green-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-500">
              <span aria-hidden="true">›</span>
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {calendarWeekdays.map((weekday) => <span key={weekday} className="py-1 text-[10px] font-medium text-ink-600">{weekday}</span>)}
            {Array.from({ length: leadingCells }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
            {days.map((day) => {
              const date = dateInMonth(pickerMonth, day);
              const selected = selectedDate === date;

              return (
                <button
                  key={date}
                  ref={activeDate === date ? dayRef : undefined}
                  type="button"
                  tabIndex={activeDate === date ? 0 : -1}
                  aria-label={formatDay(date, true)}
                  aria-pressed={selected}
                  onKeyDown={(event) => handleDayKey(event, date)}
                  onClick={() => {
                    onSelect(date);
                    closePicker();
                  }}
                  className={`h-8 rounded-md text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-green-500 ${selected ? 'bg-green-600 font-semibold text-white hover:bg-green-500' : 'text-ink-900 hover:bg-green-50 hover:text-green-600'}`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          {selectedDate !== null && (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                closePicker();
              }}
              className="mt-2 w-full rounded-sm border-t border-line px-2 py-2 text-xs font-medium text-green-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-500"
            >
              Clear date
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function VendorDiary() {
  const { profile, session, error } = useVendorProfile();
  if (!profile) return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page" role={error ? 'alert' : 'status'}>
      {error || 'Loading diary…'}
      {error && <button className="ml-2 underline" onClick={profileStore.load}>Retry</button>}
    </div>
  );
  return <Diary key={session} vendorId={profile.vendorId} />;
}

function Diary({ vendorId }: { vendorId: string }) {
  const [displayedMonth, setDisplayedMonth] = useState(() => {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
  });
  const [result, setResult] = useState<{
    month: Date; data?: ReturnType<typeof mapAvailability>; error?: string;
  }>();
  const [saving, setSaving] = useState(false);
  const mutation = useRef<AbortController | null>(null);
  const current = result?.month === displayedMonth ? result : undefined;
  const ready = !!current?.data;
  const { blocked, baseSlots } = current?.data ?? mapAvailability([]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadMonth(vendorId, displayedMonth.toISOString().slice(0, 7), signal).then(data => {
      if (!signal.aborted) setResult({ month: displayedMonth, data });
    }).catch(() => {
      if (!signal.aborted) setResult({ month: displayedMonth, error: 'Could not load availability.' });
    });
    return () => controller.abort();
  }, [vendorId, displayedMonth]);

  useEffect(() => () => { mutation.current?.abort(); }, []);

  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [selectedSlots, setSelectedSlots] = useState<SlotName[]>([]);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const { days, leadingCells } = calendarDays(displayedMonth);
  const trailingCells = (7 - (leadingCells + days.length) % 7) % 7;
  const selectedDate = selectedDay === null ? null : dateInMonth(displayedMonth, selectedDay);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigateMonth = (offset: number) => {
    if (mutation.current) return;
    setDisplayedMonth((current) => {
      const next = new Date(current);
      next.setUTCMonth(next.getUTCMonth() + offset);
      return next;
    });
    setSelectedDay(null);
    setErrors((current) => ({ ...current, date: undefined, availability: undefined }));
  };

  const selectBlockDate = (date: number | null) => {
    if (mutation.current) return;
    if (date === null) {
      setSelectedDay(null);
    } else {
      const chosen = new Date(date);
      const start = dateInMonth(chosen, 1);
      if (start !== displayedMonth.getTime()) setDisplayedMonth(new Date(start));
      setSelectedDay(chosen.getUTCDate());
    }
    setErrors((current) => ({ ...current, date: undefined, availability: undefined }));
  };

  const toggleSlot = (slot: SlotName) => {
    if (mutation.current) return;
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

    if (selectedDate === null) {
      nextErrors.date = 'Choose a date';
    }

    if (selectedSlots.length === 0) {
      nextErrors.slots = 'Select Day, Night or both';
    }

    if (selectedDate !== null) {
      const availability: Partial<Record<SlotName, string>> = {};

      selectedSlots.forEach((slot) => {
        const baseStatus = baseSlots[selectedDate]?.[slot];
        const blockedEntry = blocked.find((entry) => entry.date === selectedDate);

        if (baseStatus === 'booked') {
          availability[slot] = `${formatDay(selectedDate)} ${slot} is already booked.`;
        } else if (baseStatus === 'held') {
          availability[slot] = `${formatDay(selectedDate)} ${slot} is already held by a request.`;
        } else if (baseStatus === 'blocked' || blockedEntry?.slots.includes(slot)) {
          availability[slot] = `${formatDay(selectedDate)} ${slot} is already blocked.`;
        }
      });

      if (Object.keys(availability).length > 0) {
        nextErrors.availability = availability;
      }
    }

    setErrors(nextErrors);

    if (
      Object.keys(nextErrors).length === 0 &&
      selectedDate !== null &&
      selectedSlots.length > 0
    ) {
      void saveBlock(selectedDate);
    }
  };

  async function saveBlock(timestamp: number, slot?: SlotName) {
    if (!ready || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setSaving(true);
    const date = new Date(timestamp).toISOString().slice(0, 10);
    try {
      const remaining = await changeBlock(vendorId, slot ? { date, slot } :
        { date, slots: selectedSlots, reason: reason.trim() }, controller.signal);
      if (controller.signal.aborted) return;
      if (slot) {
        setToast({ title: 'Slot unblocked', message: formatDay(timestamp, true) + ' ' + slot +
          ' is free again.' + (remaining.length ? ' The ' + slotsLabel(remaining) + ' slot remains blocked.' : '') });
      } else {
        setToast({ title: 'Date blocked', message: formatDay(timestamp) + ' (' + slotsLabel(selectedSlots) + ') is blocked.' });
        setSelectedDay(null);
        setSelectedSlots([]);
        setReason('');
        setErrors({});
      }
    } catch (error) {
      if (!controller.signal.aborted) setToast({ title: 'Change not confirmed',
        message: error instanceof Error && error.message === 'conflict'
          ? 'Availability or session changed. Check the refreshed diary.' : 'Check your diary before retrying.' });
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) {
        setSaving(false);
        setDisplayedMonth(new Date(displayedMonth));
      }
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      
      {/* Top Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Diary</h1>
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
              <button type="button" aria-label="Previous month" onClick={() => navigateMonth(-1)} className="p-1 rounded-sm border border-line hover:bg-page text-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600">
                &larr;
              </button>
              <h2 aria-live="polite" className="font-serif font-bold text-lg text-ink-900">{monthLabel.format(displayedMonth)}</h2>
              <button type="button" aria-label="Next month" onClick={() => navigateMonth(1)} className="p-1 rounded-sm border border-line hover:bg-page text-ink-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600">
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

          {!ready ? (
            <p className="text-sm text-ink-600" role={current?.error ? 'alert' : 'status'}>
              {current?.error || 'Loading availability…'}
              {current?.error && <button className="ml-2 underline" onClick={() => setDisplayedMonth(new Date(displayedMonth))}>Retry</button>}
            </p>
          ) : <>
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
            {Array.from({ length: leadingCells }, (_, index) => (
              <div key={`leading-${index}`} aria-hidden="true" className="bg-white min-h-[90px] p-2 text-xs text-ink-400" />
            ))}
            {days.map((day) => {
              const date = dateInMonth(displayedMonth, day);
              const blockedEntry = blocked.find((entry) => entry.date === date);
              const badges: Array<{ slot: SlotName; type: 'booked' | 'held' | 'blocked' }> = [];
              const statusForSlot = (slot: SlotName) => {
                const status = baseSlots[date]?.[slot];
                if (status) return status === 'held' ? 'Held' : status === 'blocked' ? 'Blocked' : 'Booked';
                return blockedEntry?.slots.includes(slot) ? 'Blocked' : 'Available';
              };

              (['Day', 'Night'] as SlotName[]).forEach((slot) => {
                const baseStatus = baseSlots[date]?.[slot];
                if (baseStatus) {
                  badges.push({ slot, type: baseStatus });
                } else if (blockedEntry?.slots.includes(slot)) {
                  badges.push({ slot, type: 'blocked' });
                }
              });

              return (
                <div
                  key={date}
                  role="group"
                  aria-label={`${formatDay(date, true)}. Day: ${statusForSlot('Day')}. Night: ${statusForSlot('Night')}.`}
                  className={`bg-white min-h-[90px] p-1 sm:p-2 text-xs text-ink-900 font-medium${badges.length > 1 ? ' space-y-1' : ''}`}
                >
                  <span className="block mb-1">{day}</span>
                  {badges.map((badge) => (
                    <div
                      key={`${badge.slot}-${badge.type}`}
                      role="img"
                      aria-label={`${formatDay(date, true)} ${badge.slot}: ${badge.type === 'held' ? 'Held' : badge.type === 'booked' ? 'Booked' : 'Blocked'}`}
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
            {Array.from({ length: trailingCells }, (_, index) => (
              <div key={`trailing-${index}`} aria-hidden="true" className="bg-white min-h-[90px] p-2 text-xs text-ink-400" />
            ))}

          </div>

          </>}
        </div>

        {/* Right Section: Block a date & Blocked dates (Takes 4 columns) */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Block a date Form Card */}
          <div className="bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4">
            <h3 className="font-serif font-bold text-xl text-ink-900">Block a date</h3>

            <div>
              <label id="block-date-label" htmlFor="block-date" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Date</label>
              <BlockDatePicker month={displayedMonth} selectedDate={selectedDate} invalid={Boolean(errors.date)} onSelect={selectBlockDate} />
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
                maxLength={500}
                disabled={saving}
                type="text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="e.g. Family function"
                className="w-full p-3 border border-line rounded-sm text-sm text-ink-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus:border-green-600"
              />
            </div>

            <button type="button" disabled={!ready || saving} onClick={handleBlockDate} className="w-full py-3 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2">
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
              {!ready ? null : blocked.length === 0 ? (
                <p className="text-xs text-ink-400">No blocked dates.</p>
              ) : (
                blocked.map((entry) => (
                  <div key={entry.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-ink-900">
                        {formatDay(entry.date, true)}, {slotsLabel(entry.slots)}
                      </p>
                      <p className="text-xs text-ink-400">{entry.reason}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {entry.slots.map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          disabled={saving}
                          onClick={() => saveBlock(entry.date, slot)}
                          aria-label={`Unblock ${slot} on ${formatDay(entry.date, true)}`}
                          className="rounded-md border border-green-100 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-600 hover:border-green-500/40 hover:bg-green-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600 motion-safe:transition-colors"
                        >
                          Unblock {slot}
                        </button>
                      ))}
                    </div>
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
