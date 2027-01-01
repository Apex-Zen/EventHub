'use client';

import React from 'react';

interface PackageSummaryCardProps {
  vendorCount: number;
  total: number;
  budget?: number;
  onSendPackageRequest?: () => void;
  isSubmitting?: boolean;
  errorMessage?: string | null;
}

export default function PackageSummaryCard({
  vendorCount,
  total,
  budget = 1500000,
  onSendPackageRequest,
  isSubmitting = false,
  errorMessage = null,
}: PackageSummaryCardProps) {
  const bookingConfirmDeposit = Math.round(total * 0.2);
  const remainingBalance = total - bookingConfirmDeposit;

  return (
    <div className="bg-white rounded-lg border border-gray-200/80 shadow-xs p-6 space-y-6">
      <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
        Summary
      </h2>

      {/* Total & Budget */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[var(--ink-muted)] font-medium">{vendorCount} vendors</span>
          <span className="font-serif font-bold text-lg text-[var(--color-ink)]">
            LKR {total.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-[var(--ink-muted)] font-medium">Budget</span>
          <span className="font-medium text-[var(--color-ink)]">
            LKR {budget.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Payment after booking confirmation section */}
      <div className="pt-2 border-t border-gray-100 space-y-3">
        <h3 className="text-[11px] font-semibold tracking-wider uppercase text-[var(--color-primary)]">
          PAYMENT AFTER BOOKING CONFIRMATION
        </h3>

        <div className="space-y-2.5 text-xs sm:text-sm">
          <div className="flex items-center justify-between">
            <span className="text-[var(--ink-muted)]">20% deposit on booking confirm</span>
            <span className="font-medium text-[var(--color-ink)]">{bookingConfirmDeposit.toLocaleString()}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--ink-muted)]">80% remaining balance</span>
            <span className="font-medium text-[var(--color-ink)]">{remainingBalance.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Note callout */}
      <div className="flex items-start gap-2.5 p-3.5 bg-[var(--color-primary-tint)]/60 rounded-md text-xs text-[var(--color-ink)]">
        <svg
          className="w-4 h-4 text-[var(--color-primary)] flex-shrink-0 mt-0.5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <circle cx="12" cy="12" r="10" strokeWidth="2" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6l4 2" />
        </svg>
        <p className="leading-relaxed">
          The Event Manager reviews your package first. If approved, vendors have up to 48 hours to respond. Payment is available after every selected vendor accepts and the booking is confirmed.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {/* CTA Button */}
      <button
        type="button"
        disabled={isSubmitting || vendorCount === 0}
        onClick={onSendPackageRequest}
        className="w-full py-3 bg-[var(--color-primary)] hover:bg-[var(--color-primary-pressed)] active:bg-[var(--color-primary-pressed)] disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-medium rounded transition-colors"
      >
        {isSubmitting ? 'Sending request…' : 'Send package request'}
      </button>
    </div>
  );
}

