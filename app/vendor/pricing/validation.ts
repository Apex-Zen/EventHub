import { MAX_DECREASE_PERCENT, MAX_INCREASE_PERCENT, MAX_RULE_NAME_LENGTH } from '@/lib/vendor-limits';
import type { Direction } from './store';

export type Draft = {
  name: string;
  from: string;
  to: string;
  serviceId: string | null;
  direction: Direction;
  amount: string;
};
export type Errors = Partial<Record<keyof Draft, string>>;

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Reject rollover dates by comparing the UTC result with the original calendar day.
export function parseDate(value: string) {
  const input = value.trim();
  const written = /^(\d{1,2})\s+([a-z]{3})\s+(\d{4})$/i.exec(input);
  let iso = input;

  if (written) {
    const month = months.findIndex((entry) => entry.toLowerCase() === written[2].toLowerCase()) + 1;
    iso = `${written[3]}-${String(month).padStart(2, '0')}-${written[1].padStart(2, '0')}`;
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso.startsWith('0000')) return null;

  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

export function validateAdjustment(draft: Draft) {
  const amount = /^\d*\.?\d+$/.test(draft.amount.trim()) ? Number(draft.amount) : NaN;
  let amountError: string | undefined;

  if (!Number.isFinite(amount) || amount <= 0) {
    amountError = 'Enter a percentage greater than zero.';
  } else if (draft.direction === 'decrease' && amount > MAX_DECREASE_PERCENT) {
    amountError = `A decrease cannot exceed ${MAX_DECREASE_PERCENT}%.`;
  } else if (amount > MAX_INCREASE_PERCENT) {
    amountError = `An increase cannot exceed ${MAX_INCREASE_PERCENT}%.`;
  } else if ((draft.amount.trim().split('.')[1]?.length ?? 0) > 2) {
    amountError = 'Enter at most two decimal places.';
  }

  return { amount, amountError };
}

export function validateRule(
  draft: Draft,
  from: string | null,
  to: string | null,
  serviceExists: boolean,
  amountError?: string,
) {
  const name = draft.name.trim();
  const validService = draft.serviceId === null || serviceExists;
  const nextErrors: Errors = {
    name: !name
      ? 'Enter a rule name.'
      : [...name].length > MAX_RULE_NAME_LENGTH
        ? `Use at most ${MAX_RULE_NAME_LENGTH} characters.`
        : undefined,
    from: from ? undefined : 'Enter a valid start date, such as 1 Dec 2026.',
    to: !to ? 'Enter a valid end date, such as 31 Jan 2027.'
      : from && to < from ? 'The end date must be on or after the start date.' : undefined,
    serviceId: validService ? undefined : 'Choose an available service.',
    amount: amountError,
  };

  return { name, nextErrors };
}
