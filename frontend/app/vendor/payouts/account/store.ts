import { createBrowserStore } from '../../browser-store';

export const demoPayoutAccount = {
  holder: 'Sample Studio',
  bank: 'Demo Bank',
  branch: 'Sample Branch',
  last4: '0000',
};

export const payoutAccountUpdatedStore = createBrowserStore<boolean>(
  'payout-account', false, (value): value is boolean => typeof value === 'boolean', { memoryOnly: true },
);
