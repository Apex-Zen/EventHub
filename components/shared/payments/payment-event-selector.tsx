"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export type PaymentEventOption = {
  value: string;
  label: string;
};

export function PaymentEventSelector({
  events,
  value,
  onChange,
}: {
  events: PaymentEventOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const selectorRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionsRef = useRef<HTMLDivElement>(null);
  const selectedEvent = events.find((event) => event.value === value);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !selectorRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      optionsRef.current
        ?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
        ?.focus();
    }
  }, [isOpen]);

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") {
      setIsOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();

    const options = Array.from(
      optionsRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [],
    );
    const currentIndex = options.indexOf(event.currentTarget);
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (currentIndex + direction + options.length) % options.length;
    options[nextIndex]?.focus();
  };

  return (
    <div className="payment-event-selector" ref={selectorRef}>
      <span>Event:</span>
      <div className="payment-event-dropdown">
        <button
          ref={triggerRef}
          type="button"
          className="payment-event-trigger"
          aria-label="Select event"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls="payment-event-options"
          onClick={() => setIsOpen((open) => !open)}
        >
          <span>{selectedEvent?.label ?? "Choose an event"}</span>
          <svg
            aria-hidden="true"
            className="h-4 w-4 shrink-0"
            viewBox="0 0 20 20"
            fill="none"
          >
            <path
              d="m5 7.5 5 5 5-5"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        {isOpen && (
          <div
            ref={optionsRef}
            id="payment-event-options"
            className="payment-event-options"
            role="listbox"
            aria-label="Events"
          >
            {events.map((event) => (
              <button
                key={event.value}
                type="button"
                role="option"
                aria-selected={event.value === value}
                tabIndex={event.value === value ? 0 : -1}
                className="payment-event-option"
                onClick={() => {
                  onChange(event.value);
                  setIsOpen(false);
                  triggerRef.current?.focus();
                }}
                onKeyDown={handleOptionKeyDown}
              >
                {event.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
