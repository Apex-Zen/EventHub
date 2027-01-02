'use client';

import React, { type FormEvent, type KeyboardEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { profileStore, useVendorProfile } from '../profile/store';
import { adjustedPrice, createPricingStore, pricingDay, ruleStatus, type Direction, type PricingRule } from './store';

import { parseDate, validateAdjustment, validateRule, type Draft, type Errors } from './validation';

const DAY_REFRESH_MS = 60_000;
const TYPEAHEAD_TIMEOUT_MS = 500;

type DropdownOption<Value extends string> = { value: Value; label: string };

const directionOptions: readonly DropdownOption<Direction>[] = [
  { value: 'increase', label: 'Increase by %' },
  { value: 'decrease', label: 'Decrease by %' },
];

const ruleActionClass = 'block mt-2 px-2.5 py-1 rounded-md border border-line text-xs font-medium text-ink-600 hover:bg-green-50 hover:text-green-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600 disabled:cursor-not-allowed disabled:opacity-50';
const emptyDraft: Draft = { name: '', from: '', to: '', serviceId: null, direction: 'increase', amount: '' };
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const calendarMonthLabel = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const calendarWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const priceLabel = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 2 });
const statusColors = {
  Active: 'bg-green-100 text-green-800',
  Scheduled: 'bg-sky-100 text-sky-800',
  Expired: 'bg-gray-100 text-gray-600',
  Paused: 'bg-gray-100 text-gray-600',
  '—': 'bg-gray-100 text-gray-600',
};

function subscribeToPricingDay(refresh: () => void) {
  const timer = window.setInterval(refresh, DAY_REFRESH_MS);
  return () => window.clearInterval(timer);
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
    const prefix = event.timeStamp - search.current.time < TYPEAHEAD_TIMEOUT_MS ? search.current.prefix + key : key;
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
        className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-white p-3 text-left text-sm text-ink-900 transition-colors focus:outline-none focus-visible:border-green-600 ${
          open ? 'border-green-600' : 'border-line hover:border-green-500'
        }`}
      >
        <span className="truncate">{options[selectedIndex]?.label}</span>
        <svg aria-hidden="true" className="size-4 shrink-0 text-green-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <ul id={listId} role="listbox" aria-labelledby={`${id}-label`} hidden={!open} className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-white p-1 text-sm shadow-sm">
        {options.map((option, index) => (
          <li
            id={`${listId}-${index}`}
            key={option.value}
            role="option"
            aria-selected={index === selectedIndex}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setActiveIndex(index)}
            onClick={() => choose(index)}
            className={`cursor-pointer rounded-md px-3 py-2 ${index === activeIndex ? 'bg-green-100 text-ink-900' : 'text-ink-900 hover:bg-green-100'} ${index === selectedIndex ? 'font-semibold text-ink-900' : ''}`}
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
  const { profile, session, error } = useVendorProfile();
  if (!profile) return error
    ? <p role="alert">{error} <button className="underline" onClick={profileStore.load}>Retry</button></p>
    : <p role="status">Loading pricing…</p>;
  return <PricingForm key={session + ':' + profile.vendorId} vendorId={profile.vendorId} session={session} />;
}

function PricingForm({ vendorId, session }: { vendorId: string; session: number }) {
  const [store] = useState(() => createPricingStore(vendorId));
  const { services: vendorServices, rules, loading, ready, saving, error } =
    useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PricingRule | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pendingDelete) deleteDialogRef.current?.showModal();
  }, [pendingDelete]);

  const serviceOptions = [
    { value: '', label: 'All services' },
    ...vendorServices.map((service) => ({ value: service.service_id, label: service.service_name })),
  ];
  const [errors, setErrors] = useState<Errors>({});
  const [savedMessage, setSavedMessage] = useState('');
  const today = useSyncExternalStore(subscribeToPricingDay, () => pricingDay.format(new Date()), () => '');

  const from = parseDate(draft.from);
  const to = parseDate(draft.to);
  const selectedService = vendorServices.find(service => service.service_id === draft.serviceId);
  const unavailable = draft.serviceId !== null && !selectedService;
  if (draft.serviceId !== null && unavailable) {
    const original = rules.find(rule => rule.pricing_rule_id === editingId);
    serviceOptions.push({ value: draft.serviceId, label: original?.service_name ?? 'Unavailable service' });
  }
  const previewService = draft.serviceId === null ? vendorServices[0] : selectedService;
  const { amount, amountError } = validateAdjustment(draft);

  function updateDraft<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined,
      ...(field === 'from' ? { to: undefined } : {}),
      ...(field === 'direction' || field === 'serviceId' ? { amount: undefined } : {}),
    }));
    setSavedMessage('');
  }

  // A new login can reuse a vendor ID. Check the session generation as well.
  function canSubmit() {
    const owner = profileStore.snapshot();
    return ready && !saving && owner.session === session && owner.profile?.vendorId === vendorId;
  }

  function resetForm() {
    setEditingId(null);
    setDraft(emptyDraft);
    setErrors({});
    setSavedMessage('');
  }

  function editRule(rule: PricingRule) {
    if (!canSubmit()) return;
    setEditingId(rule.pricing_rule_id);
    setDraft({
      name: rule.rule_name, serviceId: rule.service_id, from: rule.start_date, to: rule.end_date,
      direction: rule.direction, amount: String(rule.adjustment_percent),
    });
    setErrors({});
    setSavedMessage('');
    nameRef.current?.focus();
  }

  function closeDelete() {
    deleteDialogRef.current?.close();
    setPendingDelete(null);
  }

  async function confirmDelete() {
    if (!pendingDelete || !canSubmit()) return;
    const id = pendingDelete.pricing_rule_id;
    setSavedMessage('');
    const deleted = await store.save({ pricing_rule_id: id, remove: true });
    closeDelete();
    if (deleted && editingId === id) resetForm();
  }

  async function saveRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit()) return;
    const { name, nextErrors } = validateRule(draft, from, to, selectedService !== undefined, amountError);

    setErrors(nextErrors);
    setSavedMessage('');
    if (!from || !to || Object.values(nextErrors).some(Boolean)) return;

    const fields = {
      rule_name: name, service_id: draft.serviceId, start_date: from, end_date: to,
      direction: draft.direction, adjustment_percent: amount,
    };
    const saved = await store.save(editingId ? { pricing_rule_id: editingId, update: fields } : fields);
    if (saved) {
      resetForm();
      setSavedMessage('“' + name + '” was saved.');
    }
  }

  function toggleRule(rule: PricingRule) {
    if (!canSubmit() || (!rule.enabled && rule.service_id && !rule.service_active)) return;
    setSavedMessage('');
    void store.save({ pricing_rule_id: rule.pricing_rule_id, enabled: !rule.enabled });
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

      {loading && <p role="status" className="text-sm text-ink-600">Loading pricing…</p>}
      {error && <p role="alert" className="text-sm text-red-600">
        {error} <button className="underline" onClick={profileStore.load}>Retry</button>
      </p>}
      {saving && <p role="status" className="text-sm text-ink-600">Saving pricing…</p>}
      {pendingDelete && <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-rule-title"
        aria-describedby="delete-rule-description"
        onCancel={(event) => {
          event.preventDefault();
          if (!saving) closeDelete();
        }}
        className="m-auto w-11/12 max-w-sm bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4 backdrop:bg-gray-900/50"
      >
        <h3 id="delete-rule-title" className="font-serif font-bold text-xl text-ink-900">Delete pricing rule</h3>
        <p id="delete-rule-description" className="text-sm text-ink-600 break-words">
          Permanently delete <strong>{pendingDelete.rule_name}</strong>? This cannot be undone.
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={saving} onClick={closeDelete} className="px-5 py-2.5 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500">
            Cancel
          </button>
          <button type="button" disabled={saving} onClick={confirmDelete} className="px-5 py-2.5 bg-red-600 text-white font-medium hover:bg-red-700 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">
            Delete
          </button>
        </div>
      </dialog>}

      {/* Main Content Layout (Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Add a price rule form (5 columns) */}
        <form inert={!ready || saving} aria-labelledby="pricing-rule-heading" noValidate onSubmit={saveRule} className="lg:col-span-5 bg-white p-6 rounded-sm shadow-sm border border-line space-y-5">
          <h2 id="pricing-rule-heading" className="font-serif font-bold text-xl text-ink-900">{editingId ? 'Edit price rule' : 'Add a price rule'}</h2>

          {/* Rule Name */}
          <div>
            <label htmlFor="pricing-name" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Rule name</label>
            <input
              ref={nameRef}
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
              value={draft.serviceId ?? ''}
              options={serviceOptions}
              onChange={(value) => updateDraft('serviceId', value || null)}
              errorId={unavailable || errors.serviceId ? 'pricing-serviceId-error' : undefined}
            />
            {unavailable
              ? <p id="pricing-serviceId-error" role="alert" className="mt-1 text-xs text-red-600">Service unavailable. Choose an active service or All services.</p>
              : fieldError('serviceId')}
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
                ? `${previewService.service_name} becomes LKR ${priceLabel.format(adjustedPrice(previewService.base_price, draft.direction, amount))} on these dates.`
                : ready && !vendorServices.length ? 'No active services to preview.'
                : 'Enter valid dates and a percentage to preview the adjusted price.'}
            </p>
          </div>

          {/* Save Rule Button */}
          <button disabled={!ready || saving || unavailable} type="submit" className="w-full py-3 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-sm">
            {editingId ? 'Save changes' : 'Save rule'}
          </button>
          {editingId && <button type="button" onClick={resetForm} className="w-full py-3 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm">
            Cancel editing
          </button>}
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
                {ready && !rules.length && (
                  <tr><td colSpan={5} className="py-4 px-4 text-ink-600">No seasonal pricing rules yet.</td></tr>
                )}
                {rules.map((rule) => {
                  const unavailableService = rule.service_id !== null && (!rule.service_active ||
                    !vendorServices.some(service => service.service_id === rule.service_id));
                  const status = ruleStatus(rule, today);
                  const serviceName = rule.service_id === null ? 'All services' : rule.service_name ?? 'Unavailable service';
                  const rate = (rule.direction === 'increase' ? '+' : '-') + rule.adjustment_percent + '%';
                  const action = rule.enabled ? 'Pause' : 'Resume';

                  return (
                    <tr key={rule.pricing_rule_id}>
                      <td className="py-4 px-4 font-medium text-ink-900">
                        {rule.rule_name}
                        <span className="block text-[10px] text-ink-400 font-normal">{rule.direction === 'increase' ? 'Peak' : 'Off-peak'}</span>
                      </td>
                      <td className="py-4 px-4 text-ink-600">{dateLabel.format(new Date(rule.start_date))} – {dateLabel.format(new Date(rule.end_date))}</td>
                      <td className={`py-4 px-4 ${unavailableService ? 'font-medium text-red-700' : 'text-ink-600'}`}>
                        {serviceName}
                        {unavailableService && <span className="block text-[10px]">Service inactive</span>}
                      </td>
                      <td className="py-4 px-4 font-medium text-ink-900">{rate}</td>
                      <td className="py-4 px-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-medium ${statusColors[status]}`}>
                          {status}
                        </span>
                        <button
                          type="button"
                          aria-label={`${action} rule: ${rule.rule_name}`}
                          onClick={() => toggleRule(rule)}
                          disabled={saving || (!rule.enabled && unavailableService)}
                          title={!rule.enabled && unavailableService ? 'This rule cannot be resumed because the service is unavailable.' : undefined}
                          className={ruleActionClass}
                        >
                          {action}
                        </button>
                        <button type="button" disabled={saving} onClick={() => editRule(rule)}
                          aria-label={'Edit rule: ' + rule.rule_name} className={ruleActionClass}>Edit</button>
                        <button type="button" disabled={saving} onClick={() => setPendingDelete(rule)}
                          aria-label={'Delete rule: ' + rule.rule_name} className={ruleActionClass}>Delete</button>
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
