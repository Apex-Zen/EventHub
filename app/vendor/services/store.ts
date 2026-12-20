import { createBrowserStore, isRecord, isText } from '../browser-store';

export type Service = { id: string; name: string; duration: string; price: string };

const initialServices: Service[] = [
  { id: 's-1', name: 'Full-day wedding coverage', duration: '10 hours', price: '180,000' },
  { id: 's-2', name: 'Half-day coverage', duration: '5 hours', price: '95,000' },
  { id: 's-3', name: 'Pre-shoot session', duration: '3 hours', price: '45,000' },
  { id: 's-4', name: 'Drone add-on', duration: '2 hours', price: '25,000' },
  { id: 's-5', name: 'Printed album, 40 pages', duration: '—', price: '35,000' },
];

export const servicesStore = createBrowserStore('services', initialServices, (value): value is Service[] =>
  Array.isArray(value) && value.every((entry: unknown) => isRecord(entry) &&
    isText(entry.id, 100) && isText(entry.name, 120) && isText(entry.duration, 80) &&
    typeof entry.price === 'string' && /^\d+(,\d{3})*$/.test(entry.price) &&
    Number.isSafeInteger(Number(entry.price.replace(/,/g, ''))) && Number(entry.price.replace(/,/g, '')) > 0) &&
  new Set(value.map((entry: Service) => entry.id)).size === value.length);
