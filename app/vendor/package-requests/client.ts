import type { PackageRequestStatus } from './request-data';

type Row = {
  request_id: string;
  request_status: PackageRequestStatus | 'cancelled';
  event_name: string;
  event_date: string;
  start_time: string | null;
  end_time: string | null;
  client_name: string | null;
  package_name: string;
  venue: string | null;
  district: string | null;
  expected_attendees: number | null;
  response_deadline: string | null;
  vendor_total: number;
  items: { service_name: string; quantity: number; agreed_price: number }[];
};

const dateOptions = { timeZone: 'Asia/Colombo', dateStyle: 'medium' } as const;
const eventDate = new Intl.DateTimeFormat('en-GB', { ...dateOptions, dateStyle: 'full' });
const deadline = new Intl.DateTimeFormat('en-GB', { ...dateOptions, timeStyle: 'short' });

export function mapRequest(row: Row) {
  return {
    id: row.request_id, status: row.request_status, event: row.event_name,
    date: eventDate.format(new Date(row.event_date + 'T00:00:00+05:30')),
    start: row.start_time?.slice(0, 5), end: row.end_time?.slice(0, 5),
    client: row.client_name, venue: row.venue, district: row.district,
    guests: row.expected_attendees?.toString(), packageName: row.package_name,
    service: row.items.map(item => `${item.service_name} × ${item.quantity}`).join(', '),
    price: 'LKR ' + row.vendor_total.toLocaleString('en-US', { maximumFractionDigits: 2 }),
    deadline: row.response_deadline ? deadline.format(new Date(row.response_deadline)) : undefined,
    expires: row.response_deadline ? Date.parse(row.response_deadline) : null,
  };
}

export type LiveRequest = ReturnType<typeof mapRequest>;
export type Action = 'accept' | 'reject';

export class RequestError extends Error {
  constructor(readonly status: number) {
    super('Package request failed');
  }
}

export async function fetchRequests(vendorId: string, signal: AbortSignal, id?: string, action?: Action) {
  const path = id ? '/' + encodeURIComponent(id) : '';
  const response = await fetch('/api/vendor/package-requests' + path, {
    signal, credentials: 'same-origin', cache: 'no-store', method: action ? 'PATCH' : 'GET',
    headers: { 'X-Expected-Vendor-Id': vendorId, ...(action && { 'Content-Type': 'application/json' }) },
    body: action ? JSON.stringify({ action }) : undefined,
  });
  if (!response.ok) throw new RequestError(response.status);
  const { data } = await response.json();
  if (action) {
    const expected = action === 'accept' ? 'accepted' : 'rejected';
    if (data.request.request_id !== id || data.request.request_status !== expected || !data.request.responded_at) {
      throw new RequestError(500);
    }
    return [];
  }
  const rows: Row[] = id ? [data.request] : data.requests;
  return rows.map(mapRequest);
}
