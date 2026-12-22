'use client';

import React from 'react';
import BookingStepper from '@/components/client/events/BookingStepper';

interface WaitingPageHeaderProps {
  eventTitle?: string;
  backHref?: string;
  sentInfo?: string;
  currentStep?: number;
  onStepClick?: (stepNumber: number) => void;
}

export default function WaitingPageHeader({
  eventTitle = 'Perera–Silva wedding',
  backHref,
  sentInfo = 'Sent Mon 19 Oct, 9.40 pm. Responses close Wed 21 Oct, 9.40 pm.',
  currentStep = 4,
  onStepClick,
}: WaitingPageHeaderProps) {
  return (
    <div className="space-y-3">
      {/* Main Title */}
      <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[var(--color-ink)] leading-tight">
        Waiting for vendors
      </h1>

      {/* Sent / Expiry Info */}
      {sentInfo && (
        <p className="text-xs sm:text-sm text-[var(--ink-muted)]">
          {sentInfo}
        </p>
      )}

      {/* Stepper Progress (5 steps) */}
      <BookingStepper
        currentStep={currentStep}
        onStepClick={onStepClick}
        className="pt-1"
      />
    </div>
  );
}
