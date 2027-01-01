import React from 'react';

interface WaitingTimerProps {
  deadline: string;
}

export default function WaitingTimer({ deadline }: WaitingTimerProps) {
  const deadlineLabel = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(deadline));

  return (
    <div className="bg-[var(--color-primary)] text-white rounded-lg px-6 py-4 flex items-center gap-3.5 shadow-sm">
      <svg
        className="w-7 h-7 text-white flex-shrink-0"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="10" strokeWidth="2" />
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6l4 2" />
      </svg>
      <div>
        <div className="text-[10px] font-semibold tracking-wider uppercase text-white/80">
          Vendor response deadline
        </div>
        <div className="font-serif text-2xl sm:text-3xl font-bold leading-tight tracking-tight">
          {deadlineLabel}
        </div>
      </div>
    </div>
  );
}

