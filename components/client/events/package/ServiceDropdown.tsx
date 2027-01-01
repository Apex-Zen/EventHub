'use client';

import React, { useState, useRef, useEffect, useId } from 'react';

interface ServiceDropdownProps {
  id?: string;
  value: string;
  options: ReadonlyArray<{ id: string; name: string }>;
  onChange: (value: string) => void;
}

export default function ServiceDropdown({
  id: externalId,
  value,
  options,
  onChange,
}: ServiceDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLUListElement>(null);

  const internalId = useId();
  const dropdownId = externalId || internalId;
  const listboxId = `${dropdownId}-listbox`;
  const selectedOption = options.find((option) => option.id === value);

  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listboxRef.current) {
      const activeElement = listboxRef.current.children[highlightedIndex] as HTMLElement;
      if (activeElement) {
        activeElement.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightedIndex, isOpen]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSelect = (optionId: string) => {
    onChange(optionId);
    setIsOpen(false);
    buttonRef.current?.focus();
  };

  const openDropdown = () => {
    const selectedIndex = options.findIndex((option) => option.id === value);
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setIsOpen(true);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    switch (event.key) {
      case 'Enter':
      case ' ': {
        event.preventDefault();
        if (isOpen) {
          if (highlightedIndex >= 0 && highlightedIndex < options.length) {
            handleSelect(options[highlightedIndex].id);
          }
        } else {
          openDropdown();
        }
        break;
      }
      case 'ArrowDown': {
        event.preventDefault();
        if (!isOpen) {
          openDropdown();
        } else {
          setHighlightedIndex((prev) => (prev < options.length - 1 ? prev + 1 : 0));
        }
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!isOpen) {
          openDropdown();
        } else {
          setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : options.length - 1));
        }
        break;
      }
      case 'Home': {
        if (isOpen) {
          event.preventDefault();
          setHighlightedIndex(0);
        }
        break;
      }
      case 'End': {
        if (isOpen) {
          event.preventDefault();
          setHighlightedIndex(options.length - 1);
        }
        break;
      }
      case 'Escape': {
        if (isOpen) {
          event.preventDefault();
          setIsOpen(false);
          buttonRef.current?.focus();
        }
        break;
      }
      case 'Tab': {
        if (isOpen) {
          setIsOpen(false);
        }
        break;
      }
      default:
        break;
    }
  };

  const activeOptionId =
    isOpen && highlightedIndex >= 0 ? `${dropdownId}-option-${highlightedIndex}` : undefined;

  return (
    <div className="relative inline-block w-full max-w-[210px]" ref={containerRef} onKeyDown={handleKeyDown}>
      <button
        ref={buttonRef}
        id={dropdownId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        onClick={() => (isOpen ? setIsOpen(false) : openDropdown())}
        className={`flex w-full items-center justify-between rounded-lg border bg-white px-3 py-1.5 text-xs text-[var(--color-ink)] transition-colors focus-visible:border-green-600 focus-visible:outline-none ${
          isOpen ? 'border-green-500' : 'border-line hover:border-green-500'
        }`}
      >
        <span className="truncate pr-1.5 text-left">
          {selectedOption?.name ?? 'Select a service'}
        </span>
        <svg
          className={`h-3.5 w-3.5 shrink-0 text-ink-600 transition-transform duration-200 ${
            isOpen ? 'rotate-180 text-green-500' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <ul
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={activeOptionId}
          className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 text-left shadow-lg focus:outline-none"
        >
          {options.map((option, index) => {
            const isSelected = option.id === value;
            const isHighlighted = index === highlightedIndex;

            return (
              <li
                key={option.id}
                id={`${dropdownId}-option-${index}`}
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(option.id)}
                onMouseEnter={() => setHighlightedIndex(index)}
                className={`flex cursor-pointer items-center justify-between rounded-md px-3 py-1.5 text-xs transition-colors ${
                  isHighlighted || isSelected
                    ? 'bg-green-100 font-medium text-ink-900'
                    : 'text-ink-900 hover:bg-green-100'
                }`}
              >
                <span className="truncate mr-2">{option.name}</span>
                {isSelected && (
                  <svg
                    className="h-3.5 w-3.5 shrink-0 text-green-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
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

