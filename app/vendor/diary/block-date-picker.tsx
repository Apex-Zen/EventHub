import React, { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { calendarDays, calendarWeekdays, dateInMonth } from './store';

export const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export function formatDay(date: number, includeYear = false) {
  const label = dayLabel.format(date).replace(',', '');
  return includeYear ? `${label} ${new Date(date).getUTCFullYear()}` : label;
}

export function BlockDatePicker({ month, selectedDate, invalid, onSelect }: {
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
