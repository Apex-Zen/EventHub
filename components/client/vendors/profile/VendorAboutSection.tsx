import React from 'react';

interface VendorAboutSectionProps {
  aboutText: string;
}

export default function VendorAboutSection({ aboutText }: VendorAboutSectionProps) {
  return (
    <div className="space-y-3">
      <h2 className="font-serif text-xl font-bold text-[var(--color-ink)]">About</h2>
      <p className="text-sm text-[var(--ink-muted)] leading-relaxed">
        {aboutText}
      </p>
    </div>
  );
}
