import type { EventPayoutRelease } from './managerApi';

export type FinancePayoutStatus = 'Paid' | 'Processing' | 'On hold' | 'Failed';

export interface FinancePayout {
  id: string;
  date: string;
  eventName: string;
  customer: string;
  vendor: string;
  category: string;
  stage: string;
  gross: number;
  commission: number;
  net: number;
  status: FinancePayoutStatus;
}

const vendors = [
  { name: 'Ceylon Spice Caterers', category: 'Catering' },
  { name: 'Petal & Frame Decor', category: 'Decor' },
  { name: 'LensCraft Photography', category: 'Photography' },
  { name: 'Light & Sound Studio', category: 'Entertainment' },
];

const alternateVendors = [
  { name: 'Silver Spoon Catering', category: 'Catering' },
  { name: 'Bloom Room Florals', category: 'Decor' },
  { name: 'Acoustic Trio Colombo', category: 'Entertainment' },
];

const alternateEvents = [
  { name: 'Fonseka anniversary', customer: 'Nadeesha Fonseka' },
  { name: 'Jayasuriya homecoming', customer: 'Dilan Jayasuriya' },
  { name: 'Wickrama birthday', customer: 'Maya Wickrama' },
  { name: 'Galle Fort Jazz Night', customer: 'Dilan Silva' },
];

export const FINANCE_EVENTS = [
  'Perera–Silva wedding',
  'Galle Fort Jazz Night',
  'Fonseka anniversary',
  'Jayasuriya homecoming',
  'Wickrama birthday',
];

function toLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createFinancePayouts(referenceDate = new Date()): FinancePayout[] {
  const payouts: FinancePayout[] = [];

  for (let monthOffset = -11; monthOffset <= 0; monthOffset += 1) {
    vendors.forEach((vendor, index) => {
      const date = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() + monthOffset,
        Math.min(4 + index * 6, monthOffset === 0 ? referenceDate.getDate() : 28)
      );
      const gross = 42000 + ((index + 2) * 13750) + ((Math.abs(monthOffset) + index) % 4) * 6500;
      const commission = Math.round(gross * 0.1);
      const status: FinancePayoutStatus =
        index === 3 ? 'On hold' : monthOffset === 0 && index === 2 ? 'Processing' : 'Paid';

      payouts.push({
        id: `payout-${monthOffset}-${index}`,
        date: toLocalDateString(date),
        eventName: 'Perera–Silva wedding',
        customer: 'Anjali Perera',
        vendor: vendor.name,
        category: vendor.category,
        stage: `Stage ${index + 1}`,
        gross,
        commission,
        net: gross - commission,
        status,
      });
    });

    if (monthOffset % 2 === 0) {
      const vendor = alternateVendors[Math.abs(monthOffset / 2) % alternateVendors.length];
      const event = alternateEvents[Math.abs(monthOffset / 2) % alternateEvents.length];
      const date = new Date(
        referenceDate.getFullYear(),
        referenceDate.getMonth() + monthOffset,
        Math.min(18, monthOffset === 0 ? referenceDate.getDate() : 28)
      );
      const gross = 56000 + (Math.abs(monthOffset) % 3) * 9000;
      const commission = Math.round(gross * 0.1);

      payouts.push({
        id: `alternate-${monthOffset}`,
        date: toLocalDateString(date),
        eventName: event.name,
        customer: event.customer,
        vendor: vendor.name,
        category: vendor.category,
        stage: 'Stage 2',
        gross,
        commission,
        net: gross - commission,
        status: monthOffset === 0 ? 'Processing' : 'Paid',
      });
    }
  }

  return payouts.sort((a, b) => b.date.localeCompare(a.date));
}

export function applyEventPayoutReleases(
  payouts: FinancePayout[],
  releases: EventPayoutRelease[]
): FinancePayout[] {
  const releasedEvents = new Set(releases.map((release) => release.eventName));
  return payouts.map((payout) =>
    releasedEvents.has(payout.eventName) &&
    payout.stage === 'Stage 3' &&
    payout.status !== 'Failed'
      ? { ...payout, status: 'Paid' }
      : payout
  );
}

export function formatLkr(amount: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 }).format(amount)}`;
}
