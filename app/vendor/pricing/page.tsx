'use client';

import React, { type FormEvent, type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { servicesStore } from '../services/store';
import { rulesStore, type Direction, type PricingRule } from './store';

type DropdownOption<Value extends string> = { value: Value; label: string };

const directionOptions: readonly DropdownOption<Direction>[] = [
  { value: 'increase', label: 'Increase by %' },
  { value: 'decrease', label: 'Decrease by %' },
];

type Draft = { name: string; from: string; to: string; serviceId: string | null; direction: Direction; amount: string };
type Errors = Partial<Record<keyof Draft, string>>;

const emptyDraft: Draft = { name: '', from: '', to: '', serviceId: null, direction: 'increase', amount: '' };
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const calendarMonthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pricingDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' });
const priceLabel = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 2 });
const statusColors = {
  Active: 'bg-green-100 text-green-800',
  Scheduled: 'bg-sky-100 text-sky-800',
  Expired: 'bg-gray-100 text-gray-600',
  Paused: 'bg-gray-100 text-gray-600',
  Recurring: 'bg-sky-100 text-sky-800',
  '—': 'bg-gray-100 text-gray-600',
};

function parseDate(value: string) {
  const input = value.trim();
  const written = /^(\d{1,2})\s+([a-z]{3})\s+(\d{4})$/i.exec(input);
  let iso = input;

  if (written) {
    const month = months.findIndex((entry) => entry.toLowerCase() === written[2].toLowerCase()) + 1;
    iso = `${written[3]}-${String(month).padStart(2, '0')}-${written[1].padStart(2, '0')}`;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso.startsWith('0000')) return null;

  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function ruleStatus(rule: PricingRule, today: string): keyof typeof statusColors {
  if (!rule.enabled) return 'Paused';
  if (rule.period.kind === 'poya') return 'Recurring';
  if (!today) return '—';
  if (today < rule.period.from) return 'Scheduled';
  if (today > rule.period.to) return 'Expired';
  return 'Active';
}

function subscribeToPricingDay(refresh: () => void) {
  const timer = window.setInterval(refresh, 60_000);
  return () => window.clearInterval(timer);
}

function adjustedPrice(basePrice: number, direction: Direction, amount: number) {
  return basePrice * (1 + (direction === 'increase' ? amount : -amount) / 100);
}

function PricingDropdown<Value extends string>({ id, value, options, onChange, errorId }: {
  id: string;
  value: Value;
  options: readonly DropdownOption<Value>[];
  onChange: (value: Value) => void;
  errorId?: string;
}) {
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const search = useRef({ prefix: '', time: 0 });
  const listId = `${id}-options`;

  function showOptions() {
    setActiveIndex(Math.max(0, selectedIndex));
    setOpen(true);
  }

  function choose(index: number) {
    onChange(options[index].value);
    setOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (open) {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          setActiveIndex((index) => Math.max(0, Math.min(options.length - 1, index + step)));
        } else {
          showOptions();
        }
        return;
      case 'Home':
      case 'End':
        event.preventDefault();
        setActiveIndex(event.key === 'Home' ? 0 : options.length - 1);
        setOpen(true);
        return;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (open) choose(activeIndex);
        else showOptions();
        return;
      case 'Escape':
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }
        return;
    }

    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;

    const key = event.key.toLowerCase();
    const prefix = event.timeStamp - search.current.time < 500 ? search.current.prefix + key : key;
    let match = options.findIndex((option) => option.label.toLowerCase().startsWith(prefix));
    if (match < 0 && prefix !== key) {
      match = options.findIndex((option) => option.label.toLowerCase().startsWith(key));
    }
    search.current = { prefix: match >= 0 && options[match].label.toLowerCase().startsWith(prefix) ? prefix : key, time: event.timeStamp };
    if (match >= 0) {
      event.preventDefault();
      setActiveIndex(match);
      setOpen(true);
    }
  }

  return (
    <div className="relative">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-controls={listId}
        aria-expanded={open}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          event.currentTarget.focus();
          if (open) setOpen(false);
          else showOptions();
        }}
        onKeyDown={handleKeyDown}
        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-sm border border-line bg-white p-3 text-left text-sm text-ink-900 transition-colors hover:border-green-500 focus:border-green-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-green-600/30 aria-expanded:border-green-600"
      >
        <span className="truncate">{options[selectedIndex]?.label}</span>
        <svg aria-hidden="true" className="size-4 shrink-0 text-green-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <ul id={listId} role="listbox" aria-labelledby={`${id}-label`} hidden={!open} className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-line bg-white p-1 text-sm shadow-sm">
        {options.map((option, index) => (
          <li
            id={`${listId}-${index}`}
            key={option.value}
            role="option"
            aria-selected={index === selectedIndex}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setActiveIndex(index)}
            onClick={() => choose(index)}
            className={`cursor-pointer rounded-sm px-3 py-2 ${index === activeIndex ? 'bg-green-100 text-green-900' : 'text-ink-900 hover:bg-green-50'} ${index === selectedIndex ? 'font-semibold text-green-800' : ''}`}
          >
            {option.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function moveCalendarMonth(value: string, offset: number) {
  const date = new Date(`${value}T00:00:00Z`);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return value;

  const lastDay = new Date(date);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return date.toISOString().slice(0, 10);
}

function PricingDateField({ id, label, calendarLabel, value, placeholder, errorId, onChange, align = 'left' }: {
  id: string;
  label: string;
  calendarLabel: string;
  value: string;
  placeholder: string;
  errorId?: string;
  onChange: (value: string) => void;
  align?: 'left' | 'right';
}) {
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const activeDay = useRef<HTMLButtonElement>(null);
  const focusDay = useRef(false);
  const open = activeDate !== null;
  const calendarId = `${id}-calendar`;
  const selectedDate = parseDate(value);
  const month = activeDate?.slice(0, 7);
  const firstDay = month ? new Date(`${month}-01T00:00:00Z`) : null;
  const lastDay = firstDay && new Date(firstDay);
  lastDay?.setUTCMonth(lastDay.getUTCMonth() + 1, 0);

  useEffect(() => {
    if (!open) return;

    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !field.current?.contains(event.target)) setActiveDate(null);
    }

    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [open]);

  useEffect(() => {
    if (activeDate && focusDay.current) {
      activeDay.current?.focus({ preventScroll: true });
      focusDay.current = false;
    }
  }, [activeDate]);

  function closeCalendar() {
    setActiveDate(null);
    trigger.current?.focus();
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    const date = new Date(`${day}T00:00:00Z`);
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -date.getUTCDay(), End: 6 - date.getUTCDay(),
    };
    let nextDate: string;

    if (event.key === 'PageUp' || event.key === 'PageDown') {
      const offset = event.key === 'PageUp' ? -1 : 1;
      nextDate = moveCalendarMonth(day, event.shiftKey ? offset * 12 : offset);
    } else if (Object.hasOwn(offsets, event.key)) {
      date.setUTCDate(date.getUTCDate() + offsets[event.key]);
      nextDate = date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999 ? date.toISOString().slice(0, 10) : day;
    } else {
      return;
    }

    event.preventDefault();
    if (nextDate !== day) {
      focusDay.current = true;
      setActiveDate(nextDate);
    }
  }

  return (
    <>
      <label htmlFor={id} className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">{label}</label>
      <div
        ref={field}
        onBlur={(event) => {
          if (!focusDay.current && !event.currentTarget.contains(event.relatedTarget)) setActiveDate(null);
        }}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.preventDefault();
            closeCalendar();
          }
        }}
        className="relative flex rounded-sm border border-line bg-white transition-colors hover:border-green-500 focus-within:border-green-600 focus-within:ring-2 focus-within:ring-green-600/30"
      >
        <input
          id={id}
          type="text"
          required
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={errorId ? true : undefined}
          aria-describedby={errorId}
          className="min-w-0 flex-1 rounded-sm bg-transparent py-3 pl-3 pr-1 text-sm text-ink-900 focus:outline-none"
        />
        <button
          ref={trigger}
          type="button"
          aria-label={calendarLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? calendarId : undefined}
          title={calendarLabel}
          onClick={() => {
            if (open) closeCalendar();
            else {
              focusDay.current = true;
              setActiveDate(selectedDate ?? pricingDay.format(new Date()));
            }
          }}
          className="flex w-9 shrink-0 items-center justify-center rounded-r-sm border-l border-line text-green-700 hover:bg-green-50 focus-visible:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-600 sm:w-10"
        >
          <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M16 3v4M8 3v4M3 10h18" />
          </svg>
        </button>
        {activeDate && firstDay && lastDay && (
          <div
            id={calendarId}
            role="dialog"
            aria-label={calendarLabel}
            className={`absolute top-full z-30 mt-2 w-64 max-w-[calc(100vw_-_4rem)] rounded-md border border-line bg-white p-3 text-sm text-ink-900 shadow-sm ${align === 'right' ? 'right-0' : 'left-0'}`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <button type="button" aria-label="Previous month" onClick={() => setActiveDate(moveCalendarMonth(activeDate, -1))} className="size-8 rounded-sm text-green-800 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-600">
                <span aria-hidden="true">‹</span>
              </button>
              <p aria-live="polite" className="font-semibold">{calendarMonthLabel.format(firstDay)}</p>
              <button type="button" aria-label="Next month" onClick={() => setActiveDate(moveCalendarMonth(activeDate, 1))} className="size-8 rounded-sm text-green-800 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-green-600">
                <span aria-hidden="true">›</span>
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {calendarWeekdays.map((weekday) => <span key={weekday} className="py-1 text-[10px] font-medium text-ink-600">{weekday}</span>)}
              {Array.from({ length: firstDay.getUTCDay() }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
              {Array.from({ length: lastDay.getUTCDate() }, (_, index) => {
                const day = `${month}-${String(index + 1).padStart(2, '0')}`;
                const selected = selectedDate === day;
                return (
                  <button
                    key={day}
                    ref={day === activeDate ? activeDay : undefined}
                    type="button"
                    tabIndex={day === activeDate ? 0 : -1}
                    aria-label={dateLabel.format(new Date(day))}
                    aria-pressed={selected}
                    onKeyDown={(event) => handleDayKey(event, day)}
                    onClick={() => {
                      onChange(day);
                      closeCalendar();
                    }}
                    className={`h-8 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-green-600 ${selected ? 'bg-green-700 font-semibold text-white hover:bg-green-800' : 'hover:bg-green-50'}`}
                  >
                    {index + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function VendorPricing() {
  const [draft, setDraft] = useState(emptyDraft);
  const rules = rulesStore.useValue();
  const vendorServices = servicesStore.useValue().map((service) => ({
    ...service,
    basePrice: Number(service.price.replace(/,/g, '')),
  }));
  const serviceOptions = [
    { value: '', label: 'All services' },
    ...vendorServices.map((service) => ({ value: service.id, label: service.name })),
  ];
  const [errors, setErrors] = useState<Errors>({});
  const [savedMessage, setSavedMessage] = useState('');
  const today = useSyncExternalStore(subscribeToPricingDay, () => pricingDay.format(new Date()), () => '');

  const from = parseDate(draft.from);
  const to = parseDate(draft.to);
  const staleServiceSelection = draft.serviceId !== null &&
    !vendorServices.some((service) => service.id === draft.serviceId);
  const defaultServiceId = vendorServices[0]?.id ?? null;
  const effectiveServiceId = staleServiceSelection ? defaultServiceId : draft.serviceId;
  const selectedService = vendorServices.find((service) => service.id === effectiveServiceId);
  const previewService = staleServiceSelection
    ? undefined
    : effectiveServiceId === null ? vendorServices[0] : selectedService;
  const amount = /^\d*\.?\d+$/.test(draft.amount.trim()) ? Number(draft.amount) : NaN;
  let amountError: string | undefined;

  if (!Number.isFinite(amount) || amount <= 0) {
    amountError = 'Enter a percentage greater than zero.';
  } else if (draft.direction === 'decrease' && amount > 100) {
    amountError = 'A decrease cannot exceed 100%.';
  } else if (vendorServices.some((service) =>
    (effectiveServiceId === null || service.id === effectiveServiceId) &&
    !Number.isFinite(adjustedPrice(service.basePrice, draft.direction, amount)),
  )) {
    amountError = 'Enter a smaller percentage.';
  }

  function updateDraft<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined,
      ...(field === 'from' ? { to: undefined } : {}),
      ...(field === 'direction' || field === 'serviceId' ? { amount: undefined } : {}),
    }));
    setSavedMessage('');
  }

  function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (staleServiceSelection) {
      if (defaultServiceId === null) {
        setErrors((current) => ({
          ...current,
          serviceId: 'The selected service is unavailable. Add a service before saving this rule.',
        }));
        return;
      }

      setDraft((current) => ({ ...current, serviceId: defaultServiceId }));
      setErrors((current) => ({
        ...current,
        serviceId: `The selected service is unavailable. Selection reset to ${vendorServices[0].name}; review and save again.`,
      }));
      setSavedMessage('');
      return;
    }

    const name = draft.name.trim();
    const validDates = from !== null && to !== null && from <= to;
    const validService = effectiveServiceId === null
      ? draft.serviceId === null
      : selectedService !== undefined;
    const nextErrors: Errors = {
      name: name ? undefined : 'Enter a rule name.',
      from: from ? undefined : 'Enter a valid start date, such as 1 Dec 2026.',
      to: !to ? 'Enter a valid end date, such as 31 Jan 2027.'
        : from && to < from ? 'The end date must be on or after the start date.' : undefined,
      serviceId: validService ? undefined : 'Choose an available service.',
      amount: amountError,
    };

    setErrors(nextErrors);
    setSavedMessage('');
    if (!name || !validDates || !validService || amountError) return;

    const rule: PricingRule = {
      id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      name,
      category: draft.direction === 'increase' ? 'Peak' : 'Off-peak',
      period: {
        kind: 'range', from, to,
        label: `${dateLabel.format(new Date(from))} – ${dateLabel.format(new Date(to))}`,
      },
      serviceId: effectiveServiceId,
      rate: { type: 'percentage', direction: draft.direction, amount },
      enabled: true,
    };

    if (rulesStore.getSnapshot().some((entry) =>
      entry.period.kind === 'range' && entry.period.from === from && entry.period.to === to &&
      entry.serviceId === effectiveServiceId && entry.rate.type === 'percentage' &&
      entry.rate.direction === draft.direction && entry.rate.amount === amount
    )) {
      setSavedMessage('A rule with the same dates, service and adjustment already exists.');
      return;
    }

    if (!rulesStore.set((current) => [...current, rule])) {
      setSavedMessage('The rule could not be saved. Browser storage is unavailable or full.');
      return;
    }
    setDraft(emptyDraft);
    setSavedMessage(`“${name}” was saved.`);
  }

  function toggleRule(id: string) {
    const rule = rulesStore.getSnapshot().find((entry) => entry.id === id);
    if (!rule) return;
    if (!rule.enabled && rule.serviceId !== null &&
      !vendorServices.some((service) => service.id === rule.serviceId)) {
      setSavedMessage('This rule cannot be resumed because its service is unavailable.');
      return;
    }
    const saved = rulesStore.set((current) => current.map((entry) =>
      entry.id === id ? { ...entry, enabled: !entry.enabled } : entry));
    if (!saved) setSavedMessage('The rule could not be updated. Browser storage is unavailable or full.');
  }

  function fieldError(field: keyof Draft) {
    const message = errors[field];
    return message && <p id={`pricing-${field}-error`} role="alert" className="mt-1 text-xs text-red-600">{message}</p>;
  }

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      
      {/* Top Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Peak and seasonal pricing</h1>
        <p className="text-sm text-ink-600">Charge a different rate for busy dates.</p>
      </div>

      {/* Main Content Layout (Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Add a price rule form (5 columns) */}
        <form aria-labelledby="pricing-rule-heading" noValidate onSubmit={saveRule} className="lg:col-span-5 bg-white p-6 rounded-sm shadow-sm border border-line space-y-5">
          <h2 id="pricing-rule-heading" className="font-serif font-bold text-xl text-ink-900">Add a price rule</h2>

          {/* Rule Name */}
          <div>
            <label htmlFor="pricing-name" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Rule name</label>
            <input
              id="pricing-name"
              type="text"
              required
              value={draft.name}
              onChange={(event) => updateDraft('name', event.target.value)}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'pricing-name-error' : undefined}
              className="w-full p-3 border border-line rounded-sm text-sm text-ink-900 bg-white focus:outline-none focus:border-green-600"
            />
            {fieldError('name')}
          </div>

          {/* From & To Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <PricingDateField
                id="pricing-from"
                label="From"
                calendarLabel="Choose start date from calendar"
                placeholder="1 Dec 2026"
                value={draft.from}
                onChange={(value) => updateDraft('from', value)}
                errorId={errors.from ? 'pricing-from-error' : undefined}
              />
              {fieldError('from')}
            </div>
            <div>
              <PricingDateField
                id="pricing-to"
                label="To"
                calendarLabel="Choose end date from calendar"
                align="right"
                placeholder="31 Jan 2027"
                value={draft.to}
                onChange={(value) => updateDraft('to', value)}
                errorId={errors.to ? 'pricing-to-error' : undefined}
              />
              {fieldError('to')}
            </div>
          </div>

          {/* Applies to */}
          <div>
            <label id="pricing-rule-service-label" htmlFor="pricing-rule-service" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Applies to</label>
            <PricingDropdown
              id="pricing-rule-service"
              value={effectiveServiceId ?? ''}
              options={serviceOptions}
              onChange={(value) => updateDraft('serviceId', value || null)}
              errorId={errors.serviceId ? 'pricing-serviceId-error' : undefined}
            />
            {fieldError('serviceId')}
          </div>

          {/* Change and Value */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label id="pricing-direction-label" htmlFor="pricing-direction" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Change</label>
              <PricingDropdown
                id="pricing-direction"
                value={draft.direction}
                options={directionOptions}
                onChange={(value) => updateDraft('direction', value)}
              />
            </div>
            <div>
              <label htmlFor="pricing-amount" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Value</label>
              <input
                id="pricing-amount"
                type="text"
                inputMode="decimal"
                required
                value={draft.amount}
                onChange={(event) => updateDraft('amount', event.target.value)}
                aria-invalid={Boolean(errors.amount)}
                aria-describedby={errors.amount ? 'pricing-amount-error' : undefined}
                className="w-full p-3 border border-line rounded-sm text-sm text-ink-900 bg-white focus:outline-none focus:border-green-600"
              />
              {fieldError('amount')}
            </div>
          </div>

          {/* Preview Box */}
          <div className="p-4 bg-green-50/70 border border-green-600/30 rounded-sm">
            <p className="text-xs text-green-900 leading-relaxed font-medium">
              {previewService && !amountError && from && to && from <= to
                ? `${previewService.name} becomes LKR ${priceLabel.format(adjustedPrice(previewService.basePrice, draft.direction, amount))} on these dates.`
                : 'Enter valid dates and a percentage to preview the adjusted price.'}
            </p>
          </div>

          {/* Save Rule Button */}
          <button type="submit" className="w-full py-3 bg-green-600 text-white font-medium hover:bg-[#14532d] transition-colors text-sm rounded-sm">
            Save rule
          </button>
          {savedMessage && <p role="status" className="text-xs text-green-700">{savedMessage}</p>}
        </form>

        {/* Right Column: Your rules table (7 columns) */}
        <div className="lg:col-span-7 bg-white p-6 rounded-sm shadow-sm border border-line space-y-4">
          <h2 className="font-serif font-bold text-xl text-ink-900">Your rules</h2>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-green-50/60 border-b border-line text-xs font-bold text-green-700 uppercase tracking-wider">
                  <th className="py-3 px-4">Rule</th>
                  <th className="py-3 px-4">Dates</th>
                  <th className="py-3 px-4">Applies to</th>
                  <th className="py-3 px-4">Rate</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {rules.map((rule) => {
                  const unavailableService = rule.serviceId !== null &&
                    !vendorServices.some((service) => service.id === rule.serviceId);
                  const status = unavailableService ? 'Paused' : ruleStatus(rule, today);
                  const serviceName = unavailableService
                    ? 'Unavailable service'
                    : rule.serviceId === null
                    ? 'All services'
                    : vendorServices.find((service) => service.id === rule.serviceId)?.name ?? 'Unavailable service';
                  const rate = rule.rate.type === 'fixed-rate'
                    ? `LKR ${priceLabel.format(rule.rate.amount)}`
                    : `${rule.rate.direction === 'increase' ? '+' : '-'}${rule.rate.amount}%`;
                  const action = rule.enabled ? 'Pause' : 'Resume';

                  return (
                    <tr key={rule.id}>
                      <td className="py-4 px-4 font-medium text-ink-900">
                        {rule.name}
                        <span className="block text-[10px] text-ink-400 font-normal">{rule.category}</span>
                      </td>
                      <td className="py-4 px-4 text-ink-600">{rule.period.label}</td>
                      <td className={`py-4 px-4 ${unavailableService ? 'font-medium text-red-700' : 'text-ink-600'}`}>
                        {serviceName}
                        {unavailableService && <span className="block text-[10px]">Service deleted</span>}
                      </td>
                      <td className="py-4 px-4 font-medium text-ink-900">{rate}</td>
                      <td className="py-4 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-medium ${statusColors[status]}`}>
                          {status}
                        </span>
                        <button
                          type="button"
                          aria-label={`${action} rule: ${rule.name}`}
                          onClick={() => toggleRule(rule.id)}
                          disabled={!rule.enabled && unavailableService}
                          title={!rule.enabled && unavailableService ? 'This rule cannot be resumed because the service was deleted.' : undefined}
                          className="block mt-2 px-2.5 py-1 rounded-md border border-line text-xs font-medium text-ink-600 hover:bg-green-50 hover:text-green-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {action}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

      </div>

    </div>
  );
}
