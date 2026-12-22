import React from 'react';
import { StatusBadgeProps, BadgeVariant } from '@/components/client/dashboard/types';

export default function StatusBadge({
  text,
  variant,
  className = '',
}: StatusBadgeProps) {
  // Automatically choose variant if not explicitly provided
  const resolvedVariant: BadgeVariant =
    variant ||
    (text.toLowerCase().includes('draft')
      ? 'gray'
      : text.toLowerCase().includes('arrived') || text.toLowerCase().includes('paid')
      ? 'green'
      : text.toLowerCase().includes('pending')
      ? 'amber'
      : text.toLowerCase().includes('late') || text.toLowerCase().includes('failed')
      ? 'red'
      : 'teal');

  const variantStyles = {
    teal: 'bg-[var(--color-primary-tint)] text-[var(--color-primary)]',
    gray: 'bg-[var(--line)] text-[var(--ink-muted)]',
    green: 'bg-[var(--color-primary-tint)] text-[var(--color-primary)]',
    amber: 'bg-[var(--color-pending-tint)] text-[var(--color-pending)]',
    red: 'bg-[var(--color-error-tint)] text-[var(--color-error)]',
  }[resolvedVariant];

  return (
    <span
      className={`inline-flex items-center px-3 py-1 text-xs font-medium rounded-full ${variantStyles} ${className}`}
    >
      {text}
    </span>
  );
}

