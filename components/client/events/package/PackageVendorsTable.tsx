'use client';

import React, { useState } from 'react';
import { PackageVendor } from '@/components/client/events/package/types';
import ServiceDropdown from '@/components/client/events/package/ServiceDropdown';

function VendorThumb({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const initials =
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'V';

  if (!src || failed || src.includes('placeholder')) {
    return (
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-tint)] text-xs font-semibold text-[var(--color-primary)]">
        {initials}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      onError={() => setFailed(true)}
      className="h-11 w-11 shrink-0 rounded-full object-cover bg-gray-100"
    />
  );
}

interface PackageVendorsTableProps {
  vendors: PackageVendor[];
  onRemoveVendor?: (id: string) => void;
  onServiceChange?: (id: string, newService: string) => void;
  onAddAnotherVendor?: () => void;
  message?: string;
  onMessageChange?: (message: string) => void;
}

export default function PackageVendorsTable({
  vendors,
  onRemoveVendor,
  onServiceChange,
  onAddAnotherVendor,
  message,
  onMessageChange,
}: PackageVendorsTableProps) {
  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200/80 shadow-xs overflow-hidden">
        <div className="p-6 pb-4">
          <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
            Vendors in this package
          </h2>
        </div>

        {/* Table wrapper */}
        <div className="overflow-x-auto lg:overflow-visible">
          <table className="w-full text-left border-collapse table-auto">
            <thead>
              <tr className="bg-[var(--color-primary-tint)]/50 text-xs font-medium text-[var(--ink-muted)]">
                <th scope="col" className="py-3 pl-5 pr-3 font-medium">Vendor</th>
                <th scope="col" className="py-3 px-3 font-medium">Service</th>
                <th scope="col" className="py-3 px-3 font-medium">Qty</th>
                <th scope="col" className="py-3 px-3 font-medium text-right whitespace-nowrap">Price (LKR)</th>
                <th scope="col" className="py-3 pl-2 pr-5 font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {vendors.map((vendor) => (
                <tr key={vendor.id} className="hover:bg-gray-50/50 transition-colors">
                  {/* Vendor Info */}
                  <td className="py-4 pl-5 pr-3">
                    <div className="flex items-center gap-3">
                      <VendorThumb src={vendor.image} name={vendor.name} />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--color-ink)] text-sm leading-snug">
                          {vendor.name}
                        </p>
                        <p className="text-xs text-[var(--ink-muted)]">
                          {vendor.category}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Service selector */}
                  <td className="py-4 px-3">
                    <ServiceDropdown
                      value={vendor.service}
                      options={vendor.serviceOptions}
                      onChange={(newService) => onServiceChange?.(vendor.id, newService)}
                    />
                  </td>

                  {/* Quantity */}
                  <td className="py-4 px-3 text-xs sm:text-sm text-[var(--color-ink)] whitespace-nowrap">
                    {vendor.quantityDisplay}
                  </td>

                  {/* Price */}
                  <td className="py-4 px-3 text-right font-medium text-xs sm:text-sm text-[var(--color-ink)] whitespace-nowrap">
                    {vendor.price.toLocaleString()}
                  </td>

                  {/* Remove Button */}
                  <td className="py-4 pl-2 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onRemoveVendor?.(vendor.id)}
                      className="text-xs text-[var(--ink-muted)] hover:text-[var(--color-ink)] transition-colors"
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {vendors.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-[var(--ink-muted)]">
                    No vendors currently in this package.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Add another vendor */}
        <div className="p-6 pt-4">
          <button
            type="button"
            onClick={onAddAnotherVendor}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)] transition-colors"
          >
            <span className="text-base font-normal leading-none">+</span> Add another vendor
          </button>
        </div>
      </div>

      {/* Message to vendors */}
      {message !== undefined && (
        <div className="space-y-2">
          <label
            htmlFor="vendor-message"
            className="block text-xs sm:text-sm font-medium text-[var(--color-ink)]"
          >
            Message to vendors (optional)
          </label>
          <input
            id="vendor-message"
            type="text"
            value={message}
            onChange={(e) => onMessageChange?.(e.target.value)}
            placeholder="e.g. Venue is Waters Edge, Battaramulla. Ceremony at 7.00 pm."
            className="w-full bg-white border border-gray-300 rounded-md px-4 py-3 text-xs sm:text-sm text-[var(--color-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)] focus:border-[var(--color-primary)]"
          />
        </div>
      )}
    </div>
  );
}

