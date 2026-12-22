'use client';

import React from 'react';
import { WaitingVendorItem, VendorStatus } from '@/components/client/events/waiting/types';

interface VendorStatusCardProps {
  vendor: WaitingVendorItem;
  onMessage?: (vendorId: string) => void;
  onFindReplacement?: (vendorId: string, category: string) => void;
}

function StatusBadge({ status }: { status: VendorStatus }) {
  switch (status) {
    case 'Accepted':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-primary-tint)] text-[var(--color-primary)]">
          Accepted
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-error-tint)] text-[var(--color-error)]">
          Rejected
        </span>
      );
    case 'Expired':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-[var(--ink-muted)]">
          Expired
        </span>
      );
    case 'Waiting':
    default:
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700">
          Waiting
        </span>
      );
  }
}

export default function VendorStatusCard({
  vendor,
  onMessage,
  onFindReplacement,
}: VendorStatusCardProps) {
  const isRejectedOrExpired = vendor.status === 'Rejected' || vendor.status === 'Expired';

  return (
    <div className="bg-white rounded-lg border border-gray-200/80 shadow-xs p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      {/* Vendor Image and Details */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-md overflow-hidden bg-gray-100 flex-shrink-0">
          <img
            src={vendor.image}
            alt={vendor.name}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 space-y-1">
          <h3 className="font-serif text-lg sm:text-xl font-bold text-[var(--color-ink)] truncate">
            {vendor.name}
          </h3>
          <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
            {vendor.category} &middot; {vendor.priceFormatted}
          </p>
          <div className="pt-0.5">
            <StatusBadge status={vendor.status} />
          </div>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="w-full sm:w-auto flex-shrink-0 flex justify-end">
        {isRejectedOrExpired ? (
          <button
            type="button"
            onClick={() => onFindReplacement?.(vendor.id, vendor.category)}
            className="w-full sm:w-auto px-5 py-2.5 bg-[var(--color-primary)] hover:bg-[var(--color-primary-pressed)] active:bg-[var(--color-primary-pressed)] text-white text-xs sm:text-sm font-medium rounded transition-colors"
          >
            Find another {vendor.category.toLowerCase()}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onMessage?.(vendor.id)}
            className="w-full sm:w-auto px-6 py-2 bg-white border border-[var(--color-primary)] text-[var(--color-primary)] hover:bg-[var(--color-primary)]/5 text-xs sm:text-sm font-medium rounded transition-colors"
          >
            Message
          </button>
        )}
      </div>
    </div>
  );
}

