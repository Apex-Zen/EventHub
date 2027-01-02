import { MAX_REASON_LENGTH } from '@/lib/vendor-limits';
import { createBrowserStore, isRecord, isText } from '../browser-store';
import type { PackageRequest } from '../package-requests/request-data';

export type SlotName = 'Day' | 'Night';
type SlotStatus = 'booked' | 'held';

export const initialMonth = new Date('2026-12-01T00:00:00Z');
export const calendarWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function dateInMonth(month: Date, day: number) {
  const date = new Date(month);
  date.setUTCDate(day);
  return date.getTime();
}

export function calendarDays(month: Date) {
  const endOfMonth = new Date(month);
  endOfMonth.setUTCMonth(endOfMonth.getUTCMonth() + 1, 0);
  return {
    days: Array.from({ length: endOfMonth.getUTCDate() }, (_, index) => index + 1),
    leadingCells: (month.getUTCDay() + 6) % 7,
  };
}

export const baseSlots: Record<number, Partial<Record<SlotName, SlotStatus>>> = {
  [dateInMonth(initialMonth, 5)]: { Day: 'booked' },
  [dateInMonth(initialMonth, 19)]: { Day: 'booked', Night: 'booked' },
  [dateInMonth(initialMonth, 26)]: { Night: 'booked' },
};

export type BlockedEntry = { id: string; date: number; slots: SlotName[]; reason: string };

const initialBlocked: BlockedEntry[] = [
  { id: 'b-24', date: dateInMonth(initialMonth, 24), slots: ['Day', 'Night'], reason: 'Family function' },
  { id: 'b-25', date: dateInMonth(initialMonth, 25), slots: ['Day', 'Night'], reason: 'Christmas' },
];

export const blockedDatesStore = createBrowserStore<BlockedEntry[]>('blocked-dates', initialBlocked, (value): value is BlockedEntry[] =>
  Array.isArray(value) && value.every((entry: unknown) => isRecord(entry) &&
    isText(entry.id, 100) && typeof entry.date === 'number' && Number.isSafeInteger(entry.date) &&
    Array.isArray(entry.slots) && entry.slots.every((slot) => slot === 'Day' || slot === 'Night') &&
    isText(entry.reason, MAX_REASON_LENGTH)));

export function useDiarySlots(requests: readonly PackageRequest[]) {
  const slots = { ...baseSlots };
  for (const request of requests) {
    if (!request.diaryDate || !request.slot || (request.status !== 'pending' && request.status !== 'accepted')) continue;
    const date = Date.parse(request.diaryDate);
    const status = request.status === 'accepted' ? 'booked' : 'held';
    if (slots[date]?.[request.slot] === 'booked') continue;
    slots[date] = { ...slots[date], [request.slot]: status };
  }
  return slots;
}
