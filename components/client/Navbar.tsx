'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import LocationIcon from '@/components/shared/icons/LocationIcon';
import ProfileAvatar from '@/components/client/profile/ProfileAvatar';

export default function Navbar() {
  const pathname = usePathname();

  const isHomeActive = pathname === '/client/dashboard' || pathname === '/';
  const isEventsActive = pathname.startsWith('/client/events');
  const isPaymentsActive =
    pathname.startsWith('/payment-progress') ||
    pathname === '/receipts' ||
    pathname === '/refund-status';
  const isMessagesActive = pathname.startsWith('/client/messages');

  return (
    <nav className="client-main-navbar w-full border-b border-gray-200 bg-white">
      <div className="mx-auto flex min-h-[58px] max-w-[1224px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-0">
        <div className="flex items-center">
          <Link href="/" className="flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-gray-900">
            <LocationIcon />
            EventHub
          </Link>
        </div>

        <div className="hidden items-center gap-8 text-sm font-medium md:flex">
          <Link
            href="/client/dashboard"
            className={isHomeActive ? 'font-semibold text-green-500' : 'text-gray-600 hover:text-[var(--color-primary-pressed)]'}
            aria-current={isHomeActive ? 'page' : undefined}
          >
            Home
          </Link>
          <Link
            href="/client/events"
            className={isEventsActive ? 'font-semibold text-green-500' : 'text-gray-600 hover:text-[var(--color-primary-pressed)]'}
            aria-current={isEventsActive ? 'page' : undefined}
          >
            My events
          </Link>
          <Link
            href="/payment-progress"
            className={isPaymentsActive ? 'font-semibold text-green-500' : 'text-gray-600 hover:text-[var(--color-primary-pressed)]'}
            aria-current={isPaymentsActive ? 'page' : undefined}
          >
            Payments
          </Link>
          <Link
            href="/client/messages"
            className={isMessagesActive ? 'font-semibold text-green-500' : 'text-gray-600 hover:text-[var(--color-primary-pressed)]'}
            aria-current={isMessagesActive ? 'page' : undefined}
          >
            Messages
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-5">
          <Link
            href="/client/notifications"
            className="flex items-center text-gray-500 transition-colors hover:text-[var(--color-primary-pressed)] focus-visible:outline-none"
            aria-label="Notifications"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
            <span className="ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
              3
            </span>
          </Link>

          <Link
            href="/client/profile"
            className="flex items-center gap-2 rounded-sm focus:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
            aria-label="Nadeesha P. profile"
          >
            <ProfileAvatar alt="" className="h-9 w-9 bg-gray-300" />
            <span className="text-sm font-medium text-gray-800">Nadeesha P.</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}