'use client';

import React from 'react';
import { CommissionStats, INITIAL_COMMISSION } from '../../services/managerApi';

interface CommissionCardProps {
  stats: CommissionStats;
}

export const CommissionCard: React.FC<CommissionCardProps> = ({ stats }) => {
  const safeStats = stats ?? INITIAL_COMMISSION;
  const rows = [
    { label: 'Gross bookings', value: safeStats.grossBookings, highlight: false },
    { label: safeStats.commissionRateText, value: safeStats.commission, highlight: true },
    { label: 'Paid out to vendors', value: safeStats.paidOutVendors, highlight: false },
    { label: 'Held in escrow', value: safeStats.heldInEscrow, highlight: false },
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
