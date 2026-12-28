'use client';

import React, { useEffect, useRef, useState } from 'react';

const SORT_OPTIONS = [
  { value: 'best-match', label: 'Best match' },
  { value: 'price-low', label: 'Price: Low to High' },
  { value: 'price-high', label: 'Price: High to Low' },
  { value: 'rating', label: 'Highest Rating' },
] as const;

interface CategoryFilterOption {
  id: string;
  label: string;
  checked: boolean;
}

interface VendorFilterSidebarProps {
  categories?: CategoryFilterOption[];
  onToggleCategory?: (id: string) => void;
  fourStarsOnly?: boolean;
  onToggleFourStars?: () => void;
  sortValue?: string;
  onSortChange?: (value: string) => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
}

const defaultCategories: CategoryFilterOption[] = [
  { id: 'photography', label: 'Photography', checked: true },
  { id: 'catering', label: 'Catering', checked: true },
  { id: 'decoration', label: 'Decoration', checked: true },
  { id: 'sound-lighting', label: 'Sound and lighting', checked: false },
  { id: 'cake', label: 'Cake', checked: false },
  { id: 'transport', label: 'Transport', checked: false },
];

export default function VendorFilterSidebar({
  categories = defaultCategories,
  onToggleCategory,
  fourStarsOnly = true,
  onToggleFourStars,
  sortValue = 'best-match',
  onSortChange,
  searchQuery = '',
  onSearchChange,
}: VendorFilterSidebarProps) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-5">
      <h3 className="font-serif text-lg font-semibold text-[var(--color-ink)]">
        Filter
      </h3>

      {/* Search Input */}
      <div className="space-y-2">
        <label
          htmlFor="vendor-search"
          className="block text-xs font-semibold uppercase tracking-wider text-gray-500"
        >
          SEARCH
        </label>
        <div className="relative">
          <input
            id="vendor-search"
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search by name or keyword…"
            className="w-full rounded-md border border-gray-300 bg-white py-2 pl-3 pr-8 text-sm text-[var(--color-ink)] placeholder:text-gray-400 focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange?.('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 hover:text-[var(--color-ink)] focus:outline-none"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-gray-100" />

      {/* Category Checkboxes */}
      <div className="space-y-3">
        <h4         className="text-xs font-semibold uppercase tracking-wider text-gray-500">
          CATEGORY
        </h4>
        <div className="space-y-2.5">
          {categories.map((cat) => (
            <label
              key={cat.id}
              className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-600"
            >
              <input
                type="checkbox"
                checked={cat.checked}
                onChange={() => onToggleCategory && onToggleCategory(cat.id)}
                className="w-4 h-4 rounded border-gray-300 text-[var(--color-primary)] focus:ring-[var(--color-primary)] accent-[var(--color-primary)]"
              />
              <span>{cat.label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="border-t border-gray-100" />

      {/* Rating Filter */}
      <div className="space-y-3">
        <h4         className="text-xs font-semibold uppercase tracking-wider text-gray-500">
          RATING
        </h4>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-600">
          <input
            type="checkbox"
            checked={fourStarsOnly}
            onChange={() => onToggleFourStars && onToggleFourStars()}
            className="w-4 h-4 rounded border-gray-300 text-[var(--color-primary)] focus:ring-[var(--color-primary)] accent-[var(--color-primary)]"
          />
          <span>4 stars and up</span>
        </label>
      </div>

      <div className="border-t border-gray-100" />

      {/* Sort By */}
      <SortDropdown
        value={sortValue}
        onChange={(val) => onSortChange && onSortChange(val)}
      />
    </div>
  );
}

function SortDropdown({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedLabel =
    SORT_OPTIONS.find((opt) => opt.value === value)?.label ?? 'Best match';

  return (
    <div ref={containerRef} className="space-y-2 relative">
      <label
        htmlFor="vendor-sort"
        className="block text-xs font-semibold uppercase tracking-wider text-gray-500"
      >
        SORT
      </label>
      <button
        id="vendor-sort"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3 py-2 bg-white border border-gray-300 rounded-md text-sm text-[var(--color-ink)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)] focus:border-[var(--color-primary)] cursor-pointer"
      >
        <span className="truncate">{selectedLabel}</span>
        <svg
          className={`w-4 h-4 shrink-0 text-gray-500 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby="vendor-sort"
          className="absolute z-40 mt-1.5 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg focus:outline-none"
        >
          {SORT_OPTIONS.map((option) => {
            const isSelected = option.value === value;
            return (
              <li
                key={option.value}
                role="option"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onChange(option.value);
                    setOpen(false);
                  }
                }}
                className={`flex cursor-pointer items-center justify-between rounded-md px-4 py-2 text-sm transition-colors ${
                  isSelected
                    ? 'bg-green-100 font-medium text-ink-900'
                    : 'text-ink-900 hover:bg-green-100 focus:bg-green-100 focus:outline-none'
                }`}
              >
                <span>{option.label}</span>
                {isSelected && (
                  <svg
                    className="h-4 w-4 text-green-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

