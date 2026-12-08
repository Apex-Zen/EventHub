export type CheckInStatus = 'Arrived' | 'Late' | 'Pending';

export interface CheckInVendor {
  id: string;
  name: string;
  category: string;
  callTime: string;
  checkedIn: string;
  method: string;
  distance: string;
  status: CheckInStatus;
  phone: string;
  contactPerson: string;
}

export const INITIAL_CHECKIN_VENDORS: CheckInVendor[] = [
  { id: 'lens-light', name: 'Lens & Light Studio', category: 'Photography', callTime: '4:30 pm', checkedIn: '4:32 pm', method: '6-digit code', distance: '40 m', status: 'Arrived', phone: '+94 77 223 3445', contactPerson: 'Malith Perera' },
  { id: 'ceylon-spice', name: 'Ceylon Spice Caterers', category: 'Catering', callTime: '3:30 pm', checkedIn: '3:18 pm', method: 'QR at gate', distance: '15 m', status: 'Arrived', phone: '+94 77 223 3445', contactPerson: 'Chef Rohan' },
  { id: 'petal-frame', name: 'Petal & Frame Decor', category: 'Decoration', callTime: '1:00 pm', checkedIn: '—', method: '—', distance: '2.5 km', status: 'Late', phone: '+94 76 445 5667', contactPerson: 'Nadeesha Silva' },
  { id: 'soundwave', name: 'SoundWave LK', category: 'Sound and lights', callTime: '5:00 pm', checkedIn: '—', method: '—', distance: '8 km', status: 'Pending', phone: '+94 71 889 9001', contactPerson: 'Saman Kumara' },
];

export function getCheckInVendors(): CheckInVendor[] {
  if (typeof window === 'undefined') return INITIAL_CHECKIN_VENDORS;
  try {
    const stored = window.localStorage.getItem('eventhub_checkin_vendors');
    if (!stored) return INITIAL_CHECKIN_VENDORS;
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return INITIAL_CHECKIN_VENDORS;
    return parsed.filter((vendor): vendor is CheckInVendor =>
      typeof vendor === 'object' &&
      vendor !== null &&
      'id' in vendor &&
      typeof vendor.id === 'string' &&
      'name' in vendor &&
      typeof vendor.name === 'string' &&
      'status' in vendor &&
      (vendor.status === 'Arrived' || vendor.status === 'Late' || vendor.status === 'Pending')
    );
  } catch (error) {
    console.error('Could not read the check-in roster:', error);
    return INITIAL_CHECKIN_VENDORS;
  }
}

export function saveCheckInVendors(vendors: CheckInVendor[]): void {
  try {
    window.localStorage.setItem('eventhub_checkin_vendors', JSON.stringify(vendors));
  } catch (error) {
    console.error('Could not save the check-in roster:', error);
  }
}
