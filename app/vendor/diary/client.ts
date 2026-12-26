import type { BlockedEntry, SlotName } from './store';

type SlotStatus = 'blocked' | 'held' | 'booked';
export type Availability = {
  availability_id: string;
  available_date: string;
  availability_status: 'available' | 'reserved' | 'booked' | 'unavailable';
  day_blocked: boolean;
  night_blocked: boolean;
  block_reason: string | null;
};

export function mapAvailability(rows: Availability[]) {
  const blocked: BlockedEntry[] = [];
  const baseSlots: Record<number, Partial<Record<SlotName, SlotStatus>>> = {};
  for (const row of rows) {
    const date = Date.parse(row.available_date);
    if (!Number.isFinite(date) || typeof row.day_blocked !== 'boolean' ||
        typeof row.night_blocked !== 'boolean') throw new Error('Invalid availability');
    switch (row.availability_status) {
      case 'available': break;
      case 'booked':
        baseSlots[date] = { Day: 'booked', Night: 'booked' };
        break;
      case 'reserved':
        baseSlots[date] = { Day: 'held', Night: 'held' };
        break;
      case 'unavailable': {
        const slots: SlotName[] = [];
        if (row.day_blocked) slots.push('Day');
        if (row.night_blocked) slots.push('Night');
        if (slots.length) blocked.push({ id: row.availability_id, date, slots, reason: row.block_reason || 'No reason given' });
        else baseSlots[date] = { Day: 'blocked', Night: 'blocked' };
        break;
      }
      default: throw new Error('Unknown availability status');
    }
  }
  return { blocked, baseSlots };
}

type Change = { date: string; slot: SlotName } | { date: string; slots: SlotName[]; reason: string };

async function request(vendorId: string, signal: AbortSignal, path: string, method = 'GET', body?: string) {
  const response = await fetch('/api/vendor/diary' + path, {
    method, body, signal, credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-Expected-Vendor-Id': vendorId, ...(body && { 'Content-Type': 'application/json' }) },
  });
  if (response.status === 409) throw new Error('conflict');
  const result = await response.json();
  if (!response.ok || !result.success || !result.data?.availability) throw new Error('Diary unavailable');
  return result.data.availability;
}

export async function loadMonth(vendorId: string, month: string, signal: AbortSignal) {
  const rows = await request(vendorId, signal, '?month=' + month);
  if (!Array.isArray(rows) || rows.some(row => !row.available_date.startsWith(month + '-'))) throw new Error();
  return mapAvailability(rows);
}

export async function changeBlock(vendorId: string, change: Change, signal: AbortSignal) {
  const row: Availability = 'slot' in change
    ? await request(vendorId, signal, '/blocks/' + change.date + '?slot=' + change.slot, 'DELETE')
    : await request(vendorId, signal, '/blocks', 'POST', JSON.stringify(change));
  if (row.available_date !== change.date) throw new Error();
  return mapAvailability([row]).blocked[0]?.slots ?? [];
}
