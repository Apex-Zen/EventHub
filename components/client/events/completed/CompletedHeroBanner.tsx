'use client';

import React from 'react';

interface CompletedHeroBannerProps {
  eventTitle: string;
  subtitle: string;
  coverImageSrc: string;
}

export default function CompletedHeroBanner({
  eventTitle,
  subtitle,
  coverImageSrc,
}: CompletedHeroBannerProps) {
  return (
    <div className="relative w-full h-[210px] sm:h-[230px] overflow-hidden bg-[var(--color-ink)]">
      <img
        src={coverImageSrc}
        alt={eventTitle}
        className="absolute inset-0 h-full w-full object-cover opacity-55"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[var(--color-ink)]/95 via-[var(--color-ink)]/75 to-[var(--color-ink)]/85" />

      <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-end px-4 sm:px-6 lg:px-8 pb-7 sm:pb-8">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-white leading-tight">
              Event completed
            </h1>
            <span className="inline-flex items-center rounded-full bg-[var(--color-success-tint)] px-3 py-1 text-xs font-semibold text-[var(--color-success)]">
              Completed
            </span>
          </div>

          <p className="text-xs sm:text-sm text-white/85">{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
