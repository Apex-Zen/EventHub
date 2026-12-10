'use client';

import { useSyncExternalStore } from 'react';

export type DemoPayout = {
  id: string;
  event: string;
  stage: string;
  gross: number;
  commissionRate: number;
  status: 'pending' | 'paid' | 'failed';
  date: string;
  dateLabel: string;
  escrowNet?: number;
};

export const demoLedger: DemoPayout[] = [
  { id: 'wedding-stage-1', event: 'Perera–Silva wedding', stage: '1 · 20%', gross: 36000, commissionRate: 0.1, status: 'pending', date: '2026-10-19', dateLabel: '19 Oct', escrowNet: 129600 },
  { id: 'birthday-stage-3', event: 'Wickrama birthday', stage: '3 · 30%', gross: 30000, commissionRate: 0.1, status: 'pending', date: '2026-11-08', dateLabel: '8 Nov' },
  { id: 'birthday-stage-2', event: 'Wickrama birthday', stage: '2 · 50%', gross: 50000, commissionRate: 0.1, status: 'paid', date: '2026-11-07', dateLabel: '7 Nov' },
  { id: 'birthday-stage-1', event: 'Wickrama birthday', stage: '1 · 20%', gross: 20000, commissionRate: 0.1, status: 'paid', date: '2026-10-21', dateLabel: '21 Oct' },
  { id: 'anniversary-stage-1', event: 'Fonseka anniversary', stage: '1 · 20%', gross: 15000, commissionRate: 0.1, status: 'failed', date: '2026-10-14', dateLabel: '14 Oct' },
];

const lkr = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 0 });

export function formatLkr(amount: number) {
  return lkr.format(amount);
}

export function netAmount(payout: DemoPayout) {
  return payout.gross - Math.round(payout.gross * payout.commissionRate);
}

export function calculateDemoPayoutSummary(reportingDate: Date) {
  const reportingYear = reportingDate.getFullYear();
  const reportingMonth = reportingDate.getMonth();
  const paidThisMonth = demoLedger.filter((payout) => {
    const [year, month, day] = payout.date.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return payout.status === 'paid' &&
      date.getFullYear() === reportingYear &&
      date.getMonth() === reportingMonth;
  });

  return {
    paidAmount: paidThisMonth.reduce((total, payout) => total + netAmount(payout), 0),
    paidCount: paidThisMonth.length,
    pendingAmount: demoLedger
      .filter((payout) => payout.status === 'pending')
      .reduce((total, payout) => total + netAmount(payout), 0),
    escrowAmount: demoLedger.reduce((total, payout) => total + (payout.escrowNet ?? 0), 0),
    reportingPeriod: new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(reportingDate),
  };
}

function getReportingPeriodSnapshot() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function subscribeToReportingPeriod(refresh: () => void) {
  const timer = window.setInterval(refresh, 60_000);
  return () => window.clearInterval(timer);
}

export function useDemoPayoutSummary() {
  const period = useSyncExternalStore(subscribeToReportingPeriod, getReportingPeriodSnapshot, () => '');
  if (!period) return null;

  const [year, month] = period.split('-').map(Number);
  return calculateDemoPayoutSummary(new Date(year, month - 1, 1));
}
