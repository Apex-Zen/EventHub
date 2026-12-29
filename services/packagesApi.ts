
export interface VendorItem {
  name: string;
  amount: string;
}

export interface CheckItem {
  title: string;
  subtitle: string;
  status: 'OK' | 'Watch';
}

export interface PackageRecord {
  id: string;
  name: string;
  clientSubtitle: string;
  date: string;
  total: string;
  waitingTime: string;
  fullDateVenueSubtitle: string;
  vendors: VendorItem[];
  stage1Paid: string;
  checks: CheckItem[];
  status: 'waiting' | 'approved' | 'rejected' | 'other';
  rejectionReason?: string;
  rejectionDetails?: string;
  approvedAt?: string;
  rejectedAt?: string;
}

export type PackageListItem = Pick<
  PackageRecord,
  'id' | 'name' | 'clientSubtitle' | 'date' | 'total' | 'waitingTime' | 'status' | 'rejectionReason'
>;

export interface PackageListResult {
  packages: PackageListItem[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface PackageListOptions {
  page?: number;
  limit?: number;
  status?: 'draft' | 'pending_review' | 'proposed' | 'approved' | 'rejected' | 'booked' | 'cancelled';
  eventId?: string;
  search?: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isListItem(value: unknown): value is PackageListItem {
  return isObject(value) && typeof value.id === 'string' && typeof value.name === 'string' &&
    typeof value.clientSubtitle === 'string' && typeof value.date === 'string' &&
    typeof value.total === 'string' && typeof value.waitingTime === 'string' &&
    (value.status === 'waiting' || value.status === 'approved' || value.status === 'rejected' || value.status === 'other') &&
    (value.rejectionReason === undefined || typeof value.rejectionReason === 'string');
}

function isDetail(value: unknown): value is PackageRecord {
  if (!isObject(value) || !isListItem(value)) return false;
  const detail = value as Record<string, unknown>;
  return typeof detail.fullDateVenueSubtitle === 'string' && typeof detail.stage1Paid === 'string' &&
    Array.isArray(detail.vendors) && detail.vendors.every((vendor) =>
      isObject(vendor) && typeof vendor.name === 'string' && typeof vendor.amount === 'string') &&
    Array.isArray(detail.checks) && detail.checks.every((check) =>
      isObject(check) && typeof check.title === 'string' && typeof check.subtitle === 'string' &&
      (check.status === 'OK' || check.status === 'Watch'));
}

async function responseData<T>(url: string, isData: (value: unknown) => value is T): Promise<T> {
  const response = await fetch(url, { method: 'GET', cache: 'no-store', headers: { Accept: 'application/json' } });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('The Package Management API returned an invalid response.');
  }
  if (!response.ok || !isObject(body) || body.success !== true || !isData(body.data)) {
    throw new Error('The Package Management API request failed.');
  }
  return body.data;
}

function isListResult(value: unknown): value is PackageListResult {
  if (!isObject(value) || !Array.isArray(value.packages) || !value.packages.every(isListItem) || !isObject(value.pagination)) return false;
  const { page, limit, total, totalPages } = value.pagination;
  return typeof page === 'number' && Number.isInteger(page) && page >= 1 &&
    typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 && limit <= 100 &&
    typeof total === 'number' && Number.isInteger(total) && total >= 0 &&
    typeof totalPages === 'number' && Number.isInteger(totalPages) && totalPages >= 0;
}

export function getManagerPackages(options: PackageListOptions = {}): Promise<PackageListResult> {
  const params = new URLSearchParams();
  if (options.page !== undefined) params.set('page', String(options.page));
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.status) params.set('status', options.status);
  if (options.eventId) params.set('eventId', options.eventId);
  if (options.search?.trim()) params.set('search', options.search.trim());
  const query = params.toString();
  return responseData(`/api/manager/packages${query ? `?${query}` : ''}`, isListResult);
}

export async function getManagerPackage(packageId: string): Promise<PackageRecord> {
  const data = await responseData(`/api/manager/packages/${encodeURIComponent(packageId)}`, (value): value is { package: PackageRecord } =>
    isObject(value) && isDetail(value.package));
  return data.package;
}

export const INITIAL_PACKAGES: PackageRecord[] = [
  {
    id: 'pkg-01',
    name: 'Perera–Silva wedding',
    clientSubtitle: 'Nadeesha Perera · 4 vendors',
    date: 'Sat 12 Dec',
    total: 'LKR 612,000',
    waitingTime: '6 h',
    fullDateVenueSubtitle: 'Sat 12 Dec 2026, night · Waters Edge, Grand Ballroom · 250 guests',
    vendors: [
      { name: 'Waters Edge (venue)', amount: 'LKR 650,000' },
      { name: 'Ceylon Spice Caterers', amount: 'LKR 180,000' },
      { name: 'Lens & Light Studio', amount: 'LKR 180,000' },
      { name: 'Petal & Frame Decor', amount: 'LKR 95,000' },
    ],
    stage1Paid: 'LKR 122,400',
    checks: [
      { title: 'All vendors accepted', subtitle: '4 of 4 within the 48 h hold', status: 'OK' },
      { title: 'No date clashes', subtitle: 'Diaries checked', status: 'OK' },
      { title: 'Vendor Petal & Frame Decor', subtitle: '4 late check-ins this year', status: 'Watch' },
    ],
    status: 'waiting',
  },
  {
    id: 'pkg-02',
    name: 'Fonseka anniversary',
    clientSubtitle: 'Roshan Fonseka · 3 vendors',
    date: 'Sat 19 Dec',
    total: 'LKR 248,000',
    waitingTime: '3 h',
    fullDateVenueSubtitle: 'Sat 19 Dec 2026, evening · Cinnamon Lakeside · 120 guests',
    vendors: [
      { name: 'Cinnamon Lakeside (venue)', amount: 'LKR 120,000' },
      { name: 'Silver Spoon Catering', amount: 'LKR 65,000' },
      { name: 'Acoustic Trio Colombo', amount: 'LKR 45,000' },
      { name: 'Bloom Room Florals', amount: 'LKR 18,000' },
    ],
    stage1Paid: 'LKR 49,600',
    checks: [
      { title: 'All vendors accepted', subtitle: '3 of 3 within the 48 h hold', status: 'OK' },
      { title: 'No date clashes', subtitle: 'Diaries checked', status: 'OK' },
      { title: 'Vendor Acoustic Trio Colombo', subtitle: 'Confirmed sound limiter compliance', status: 'OK' },
    ],
    status: 'waiting',
  },
  {
    id: 'pkg-03',
    name: 'Jayasuriya homecoming',
    clientSubtitle: 'Kumudu J. · 5 vendors',
    date: 'Sun 3 Jan',
    total: 'LKR 890,000',
    waitingTime: '1 h',
    fullDateVenueSubtitle: 'Sun 3 Jan 2027, noon · Kingsbury Hotel · 350 guests',
    vendors: [
      { name: 'Kingsbury Hotel (venue)', amount: 'LKR 450,000' },
      { name: 'Grand Royal Banquet', amount: 'LKR 180,000' },
      { name: 'Luminary FX', amount: 'LKR 110,000' },
      { name: 'Orchid Elegance', amount: 'LKR 90,000' },
      { name: 'Studio One Films', amount: 'LKR 60,000' },
    ],
    stage1Paid: 'LKR 178,000',
    checks: [
      { title: 'All vendors accepted', subtitle: '5 of 5 within the 48 h hold', status: 'OK' },
      { title: 'No date clashes', subtitle: 'Diaries checked', status: 'OK' },
      { title: 'Vendor Luminary FX', subtitle: 'Requires external generator permit', status: 'Watch' },
    ],
    status: 'waiting',
  },
  {
    id: 'pkg-04',
    name: 'Office awards night',
    clientSubtitle: 'Dialog HR · 3 vendors',
    date: 'Fri 15 Jan',
    total: 'LKR 455,000',
    waitingTime: '20 min',
    fullDateVenueSubtitle: 'Fri 15 Jan 2027, night · Shangri-La Colombo · 180 guests',
    vendors: [
      { name: 'Shangri-La Ballroom (venue)', amount: 'LKR 280,000' },
      { name: 'AudioCraft LK (AV)', amount: 'LKR 95,000' },
      { name: 'EventPlanners Co (Coordination)', amount: 'LKR 80,000' },
    ],
    stage1Paid: 'LKR 91,000',
    checks: [
      { title: 'All vendors accepted', subtitle: '3 of 3 within the 48 h hold', status: 'OK' },
      { title: 'No date clashes', subtitle: 'Corporate blackout calendar verified', status: 'OK' },
      { title: 'Dialog HR PO Approval', subtitle: 'Finance billing code matched', status: 'OK' },
    ],
    status: 'waiting',
  },
  {
    id: 'pkg-05',
    name: 'Wickrama 50th gala',
    clientSubtitle: 'Sunil Wickrama · 4 vendors',
    date: 'Sat 23 Jan',
    total: 'LKR 520,000',
    waitingTime: '10 min',
    fullDateVenueSubtitle: 'Sat 23 Jan 2027, night · Mount Lavinia Hotel · 150 guests',
    vendors: [
      { name: 'Empire Ballroom (venue)', amount: 'LKR 240,000' },
      { name: 'Spice Kitchen (Buffet)', amount: 'LKR 140,000' },
      { name: 'DJ Master LK', amount: 'LKR 60,000' },
      { name: 'Floral Wonders', amount: 'LKR 80,000' },
    ],
    stage1Paid: 'LKR 104,000',
    checks: [
      { title: 'All vendors accepted', subtitle: '4 of 4 within the 48 h hold', status: 'OK' },
      { title: 'No date clashes', subtitle: 'Diaries checked', status: 'OK' },
      { title: 'Vendor DJ Master LK', subtitle: 'Licensing verified', status: 'OK' },
    ],
    status: 'waiting',
  },
];
