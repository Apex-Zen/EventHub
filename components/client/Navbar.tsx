'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import LocationIcon from '@/components/shared/icons/LocationIcon';
import { logout, type NavigationAccount } from "@/lib/dashboard-session";

export default function Navbar({account}: {account?: NavigationAccount}) {
  const pathname = usePathname();
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (!showLogoutModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoggingOut) {
        setShowLogoutModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showLogoutModal, isLoggingOut]);

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      const ok = await logout();
      if (!ok) {
        window.alert("Could not sign out. Try again.");
      }
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  };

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
            className={`client-main-nav-link${isHomeActive ? ' font-semibold' : ''}`}
            aria-current={isHomeActive ? 'page' : undefined}
          >
            Home
          </Link>
          <Link
            href="/client/events"
            className={`client-main-nav-link${isEventsActive ? ' font-semibold' : ''}`}
            aria-current={isEventsActive ? 'page' : undefined}
          >
            My events
          </Link>
          <Link
            href="/payment-progress"
            className={`client-main-nav-link${isPaymentsActive ? ' font-semibold' : ''}`}
            aria-current={isPaymentsActive ? 'page' : undefined}
          >
            Payments
          </Link>
          <Link
            href="/client/messages"
            className={`client-main-nav-link${isMessagesActive ? ' font-semibold' : ''}`}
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
            {!!account?.unread && <span className="ml-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-bold text-white">
              {account.unread}
            </span>}
          </Link>

          <Link
            href="/client/profile"
            className="flex items-center gap-2 rounded-sm focus:outline-none focus-visible:ring-1 focus-visible:ring-green-500"
            aria-label="Your profile"
          >
            {account?.image ? <img src={account.image} alt="" className="h-9 w-9 rounded-full object-cover" /> : <span className="grid h-9 w-9 place-items-center rounded-full bg-teal-700 text-white">{account?.name[0] ?? "?"}</span>}
            <span className="text-sm font-medium text-gray-800">{account?.name ?? "Profile"}</span>
          </Link>
          {account && (
            <button
              type="button"
              className="text-sm text-gray-500 hover:text-teal-700"
              onClick={() => setShowLogoutModal(true)}
            >
              Log out
            </button>
          )}
        </div>
      </div>

      {showLogoutModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="client-logout-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => {
            if (!isLoggingOut) setShowLogoutModal(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-[4px] bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="client-logout-title"
              className="font-serif text-xl font-bold text-[var(--color-ink)]"
            >
              Log out of EventHub?
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Are you sure you want to log out?
            </p>
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={() => setShowLogoutModal(false)}
                className="px-4 py-2 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--color-ink)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isLoggingOut}
                onClick={handleConfirmLogout}
                className="rounded-[4px] bg-[var(--color-primary)] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-pressed)] disabled:opacity-60"
              >
                {isLoggingOut ? 'Logging out…' : 'Log out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}