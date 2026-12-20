'use client';

import React from 'react';
import { formatLkr, useDemoPayoutSummary } from '@/app/vendor/payouts/data';
import { usePackageRequests } from '@/app/vendor/package-requests/use-package-requests';

export default function VendorStatCards() {
  const pendingRequestCount = usePackageRequests().filter((request) => request.status === 'pending').length;
  const payoutSummary = useDemoPayoutSummary();
  const stats = [
    {
      title: 'Paid this month',
      value: `LKR ${payoutSummary ? formatLkr(payoutSummary.paidAmount) : '—'}`,
      subtext: payoutSummary
        ? `${payoutSummary.reportingPeriod} · ${payoutSummary.paidCount} payout${payoutSummary.paidCount === 1 ? '' : 's'}`
        : '—',
    },
    {
      title: 'Pending payouts',
      value: `LKR ${payoutSummary ? formatLkr(payoutSummary.pendingAmount) : '—'}`,
      subtext: 'Demo ledger total · no delivery estimate',
    },
    {
      title: 'Held in escrow',
      value: `LKR ${payoutSummary ? formatLkr(payoutSummary.escrowAmount) : '—'}`,
      subtext: 'Released at arrival and completion',
    },
    {
      title: 'Requests waiting',
      value: String(pendingRequestCount),
      subtext: pendingRequestCount === 1 ? 'Answer within 48 hours' : 'Requests awaiting review',
    },
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 my-6">
      {stats.map((stat, index) => (
        <div
          key={index}
          className="bg-white p-5 rounded-xl border border-gray-100 shadow-sm flex flex-col justify-between"
        >
          <span className="text-xs text-gray-500 font-medium">{stat.title}</span>
          <div className="my-2">
            <span className="text-2xl font-bold text-gray-900">{stat.value}</span>
          </div>
          <span className="text-xs text-gray-400">{stat.subtext}</span>
        </div>
      ))}
    </div>
  );
}