'use client';

import React from 'react';
import Link from 'next/link';
import StatusBadge from '@/components/client/dashboard/StatusBadge';
import { HoldVendorItem } from '@/components/client/events/hold/types';

interface HoldVendorsSidebarProps {
  vendors: HoldVendorItem[];
  packageStatusHref: string;
}

export default function HoldVendorsSidebar({
  vendors,
  packageStatusHref,
}: HoldVendorsSidebarProps) {
  return (
    <aside className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs space-y-5">
      <h2 className="font-serif text-xl sm:text-2xl font-bold text-[var(--color-ink)]">
        Vendors
      </h2>

      <div className="divide-y divide-gray-100">
        {vendors.map((vendor) => (
          <div
            key={vendor.id}
            className="flex items-center justify-between gap-3 py-4 first:pt-1"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--color-ink)] truncate">
                {vendor.name}
              </p>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">{vendor.subtitle}</p>
            </div>

            <StatusBadge
              text={vendor.statusText}
              variant={vendor.statusVariant}
              className="flex-shrink-0"
            />
          </div>
        ))}
      </div>

      <Link
        href={packageStatusHref}
        className="block w-full rounded-md bg-[var(--color-primary)] py-3 text-center text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-pressed)] no-underline"
      >
        View package status
      </Link>
    </aside>
  );
}
