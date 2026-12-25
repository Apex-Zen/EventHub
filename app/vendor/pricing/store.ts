import { createBrowserStore, isRecord, isText } from '../browser-store';

// Pricing rules still use demonstration IDs until the Phase 04 integration.
export const demoServices = [
  { id: 's-1', name: 'Full-day wedding coverage', basePrice: 180000 },
  { id: 's-2', name: 'Half-day coverage', basePrice: 95000 },
  { id: 's-3', name: 'Pre-shoot session', basePrice: 45000 },
  { id: 's-4', name: 'Drone add-on', basePrice: 25000 },
  { id: 's-5', name: 'Printed album, 40 pages', basePrice: 35000 },
];

export type Direction = 'increase' | 'decrease';
export type Rate = { type: 'percentage'; direction: Direction; amount: number } | { type: 'fixed-rate'; amount: number };
export type Period = { kind: 'range'; from: string; to: string; label: string } | { kind: 'poya'; label: string };
export type PricingRule = {
  id: string;
  name: string;
  category: string;
  period: Period;
  serviceId: string | null;
  rate: Rate;
  enabled: boolean;
};

export const initialRules: PricingRule[] = [
  {
    id: 'r-1', name: 'December wedding season', category: 'Peak',
    period: { kind: 'range', from: '2026-12-01', to: '2027-01-31', label: '1 Dec – 31 Jan' },
    serviceId: null, rate: { type: 'percentage', direction: 'increase', amount: 15 }, enabled: true,
  },
  {
    id: 'r-2', name: 'Sinhala and Tamil New Year', category: 'Peak',
    period: { kind: 'range', from: '2027-04-10', to: '2027-04-16', label: '10 – 16 Apr 2027' },
    serviceId: null, rate: { type: 'percentage', direction: 'increase', amount: 20 }, enabled: true,
  },
  {
    id: 'r-3', name: 'Monsoon offer', category: 'Off-peak',
    period: { kind: 'range', from: '2027-05-01', to: '2027-07-31', label: '1 May – 31 Jul 2027' },
    serviceId: 's-3', rate: { type: 'percentage', direction: 'decrease', amount: 10 }, enabled: true,
  },
  {
    id: 'r-4', name: 'Poya day', category: 'Fixed rate',
    period: { kind: 'poya', label: 'Every Poya' },
    serviceId: 's-4', rate: { type: 'fixed-rate', amount: 30000 }, enabled: false,
  },
];

export const rulesStore = createBrowserStore<PricingRule[]>('pricing-rules', initialRules, (value): value is PricingRule[] =>
  Array.isArray(value) && value.every((rule: unknown) => isRecord(rule) &&
    isText(rule.id, 100) && isText(rule.name, 200) && isText(rule.category, 100) &&
    (rule.serviceId === null || isText(rule.serviceId, 100)) && typeof rule.enabled === 'boolean' &&
    isRecord(rule.period) &&
    ((rule.period.kind === 'range' &&
      isText(rule.period.from, 20) && isText(rule.period.to, 20) && isText(rule.period.label, 100)) ||
      (rule.period.kind === 'poya' && isText(rule.period.label, 100))) &&
    isRecord(rule.rate) &&
    ((rule.rate.type === 'percentage' && (rule.rate.direction === 'increase' || rule.rate.direction === 'decrease') &&
      typeof rule.rate.amount === 'number' && Number.isFinite(rule.rate.amount) && rule.rate.amount >= 0 && rule.rate.amount <= 100) ||
      (rule.rate.type === 'fixed-rate' && typeof rule.rate.amount === 'number' &&
        Number.isSafeInteger(rule.rate.amount) && rule.rate.amount > 0))));
