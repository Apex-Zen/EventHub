import React from 'react';
import Link from 'next/link';
import { PlanningCardProps } from '@/components/client/dashboard/types';

export default function PlanningCard({ card }: PlanningCardProps) {
  return (
    <article className="bg-white rounded-lg shadow-sm border border-gray-200/80 overflow-hidden flex flex-col transition hover:shadow-md">
      {/* Card Header Image */}
      <div className="h-60 sm:h-64 md:h-72 bg-gray-200 overflow-hidden">
        <img
          src={card.imageSrc}
          alt={card.imageAlt || card.title}
          className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
        />
      </div>

      {/* Card Body */}
      <div className="p-6 sm:p-7 flex-1 flex flex-col items-start">
        <span className="text-[11px] font-semibold text-[var(--color-primary)] tracking-widest uppercase mb-2">
          {card.category}
        </span>
        <h3 className="font-serif text-2xl sm:text-[26px] font-bold text-[var(--color-ink)] leading-snug mb-3">
          {card.title}
        </h3>
        <p className="text-[var(--ink-muted)] text-sm sm:text-base leading-relaxed mb-6 flex-1">
          {card.description}
        </p>

        <Link
          href={card.href}
          className="inline-block rounded-lg px-5 py-2.5 bg-[var(--color-primary)] hover:bg-[var(--color-primary-pressed)] active:bg-[var(--color-primary-pressed)] text-white text-sm font-medium transition-colors"
        >
          {card.buttonText}
        </Link>
      </div>
    </article>
  );
}

