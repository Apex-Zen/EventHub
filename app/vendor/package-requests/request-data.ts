export type PackageRequestStatus = 'pending' | 'accepted' | 'rejected' | 'expired';

export type PackageRequest = {
  id: string;
  event: string;
  date: string;
  price: string;
  status: PackageRequestStatus;
  client?: string;
  slot?: 'Day' | 'Night';
  venue?: string;
  guests?: string;
  district?: string;
  service?: string;
  duration?: string;
  received?: string;
  holdEnds?: string;
  holdUntil?: string;
  diaryDate?: string;
  note?: string;
  chatId?: string;
};

export const featuredRequestId = 'pr-001';

// Frontend demo fixtures. Replace the list and individual records with vendor-scoped API data.
export const initialPackageRequests: readonly PackageRequest[] = [
  {
    id: featuredRequestId,
    client: 'Nadeesha Perera',
    event: 'Perera–Silva wedding',
    date: 'Sat 12 Dec 2026',
    slot: 'Night',
    venue: 'Waters Edge, Battaramulla',
    guests: '250',
    district: 'Colombo',
    service: 'Full-day wedding coverage',
    duration: '10 hours',
    price: 'LKR 180,000',
    received: 'Received Mon 19 Oct, 9.40 pm',
    holdEnds: 'Wed 21 Oct, 9.40 pm',
    holdUntil: '2026-10-21T21:40:00+05:30',
    diaryDate: '2026-12-12',
    note: 'Venue is Waters Edge, Battaramulla. Ceremony at 7.00 pm.',
    chatId: 'nadeesha-perera',
    status: 'pending',
  },
  {
    id: 'pr-002',
    client: 'Anjali Fernando',
    event: 'Fernando wedding pre-shoot',
    date: 'Fri 18 Dec 2026',
    slot: 'Day',
    venue: 'Galle Fort',
    district: 'Galle',
    service: 'Pre-shoot session',
    duration: '3 hours',
    price: 'LKR 45,000',
    received: 'Received Tue 8 Dec, 2.15 pm',
    holdEnds: 'Thu 10 Dec, 2.15 pm',
    holdUntil: '2026-12-10T14:15:00+05:30',
    diaryDate: '2026-12-18',
    note: 'We would like to start near the lighthouse and finish on the ramparts.',
    status: 'pending',
  },
  {
    id: 'pr-003',
    client: 'Mihiri Senanayake',
    event: 'Senanayake wedding reception',
    date: 'Sun 20 Dec 2026',
    slot: 'Night',
    venue: 'Mount Lavinia Hotel',
    guests: '120',
    district: 'Colombo',
    service: 'Half-day coverage',
    duration: '5 hours',
    price: 'LKR 95,000',
    received: 'Received Wed 9 Dec, 8.30 am',
    holdEnds: 'Fri 11 Dec, 8.30 am',
    holdUntil: '2026-12-11T08:30:00+05:30',
    diaryDate: '2026-12-20',
    note: 'Please include family portraits before the reception begins.',
    status: 'pending',
  },
  { id: 'pr-004', client: 'Dinuka Wickrama', event: 'Wickrama birthday', date: 'Sat 7 Nov 2026', price: 'LKR 100,000', status: 'accepted', chatId: 'dinuka-wickrama' },
  { id: 'pr-005', event: 'Silva homecoming', date: 'Sun 13 Dec 2026', price: 'LKR 95,000', status: 'expired' },
  { id: 'pr-006', event: 'Jayasinghe engagement', date: 'Sat 19 Dec 2026', price: 'LKR 45,000', status: 'rejected' },
];

export const requestStatus = {
  pending: { label: 'Pending', className: 'border-amber-100 bg-amber-50 text-amber-800' },
  accepted: { label: 'Accepted', className: 'border-green-100 bg-green-50 text-green-600' },
  rejected: { label: 'Rejected', className: 'border-red-100 bg-red-50 text-red-700' },
  cancelled: { label: 'Cancelled', className: 'border-line bg-gray-50 text-ink-600' },
  expired: { label: 'Expired', className: 'border-line bg-gray-50 text-ink-600' },
} satisfies Record<PackageRequestStatus | 'cancelled', { label: string; className: string }>;

export function packageRequestHref(id: string) {
  return `/vendor/package-requests/${encodeURIComponent(id)}`;
}
