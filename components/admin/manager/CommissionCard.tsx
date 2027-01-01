'use client';

import React from 'react';
import type { CommissionStats } from '@/services/managerApi';

interface CommissionCardProps {
  stats: CommissionStats | null;
  loading: boolean;
  error?: string;
}

export const CommissionCard: React.FC<CommissionCardProps> = ({
  stats,
  loading,
  error,
}) => {
  if (loading || error || !stats) {
    return (
      <div className="bg-white rounded-lg p-6 border border-gray-100 shadow-2xs">
        <h2 className="font-serif text-xl font-bold text-slate-900 tracking-tight">
          Commission this month
        </h2>
        <p className={`mt-4 text-sm ${error ? 'text-rose-700' : 'text-slate-500'}`} role={error ? 'alert' : 'status'}>
          {loading
            ? 'Loading finance summary…'
            : error || 'No financial records are available.'}
        </p>
      </div>
    );
  }

  const rows = [
    { label: 'Payout volume this month', value: stats.grossBookings, highlight: false },
    { label: stats.commissionRateText, value: stats.commission, highlight: true },
    { label: 'Paid out to vendors', value: stats.paidOutVendors, highlight: false },
    { label: 'Held in escrow', value: stats.heldInEscrow, highlight: false },
  ];

  return (
    <div className="bg-white rounded-lg p-6 border border-gray-100 shadow-2xs">
      <div className="pb-4 mb-4">
        <h2 className="font-serif text-xl font-bold text-slate-900 tracking-tight">
          Commission this month
        </h2>
      </div>

      <div className="space-y-3.5">
        {rows.map((row, idx) => (
          <div
            key={idx}
            className="flex items-center justify-between text-sm py-0.5"
          >
            <span className="text-slate-600 font-normal">
              {row.label}
            </span>
            <span
              className={`font-semibold tracking-tight ${
                row.highlight ? 'text-emerald-700' : 'text-slate-900'
              }`}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>

    </div>
  );
};
