'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import LocationIcon from '@/components/shared/icons/LocationIcon';
import { removeLegacyVendorDemoData, resetVendorDemoSession } from '@/app/vendor/browser-store';
import { profileStore, useVendorProfile } from '@/app/vendor/profile/store';

const menuItems = [
  { name: 'Dashboard', path: '/vendor/dashboard' },
  { name: 'Package Requests', path: '/vendor/package-requests' },
  { name: 'Profile', path: '/vendor/profile' },
  { name: 'Services', path: '/vendor/services' },
  { name: 'Pricing', path: '/vendor/pricing' },
  { name: 'Portfolio', path: '/vendor/portfolio' },
  { name: 'Diary', path: '/vendor/diary' },
  { name: 'Chat', path: '/vendor/chat' },
  { name: 'Reviews', path: '/vendor/reviews' },
  { name: 'Notifications', path: '/vendor/notifications' },
  { name: 'Check-in', path: '/vendor/check-in' },
  { name: 'Payouts', path: '/vendor/payouts' },
];

export default function VendorSidebar() {
  const { profile } = useVendorProfile();
  const pathname = usePathname();
  const logoutDialogRef = useRef<HTMLDialogElement>(null);

  const [logoutError, setLogoutError] = useState(false);
  useEffect(removeLegacyVendorDemoData, []);

  function handleDemoLogout() {
    if (!resetVendorDemoSession()) {
      setLogoutError(true);
      return;
    }
    profileStore.clear();
    window.location.replace('/');
  }

  return (
    <aside className="flex w-full flex-col border-b border-gray-200 bg-white lg:fixed lg:left-0 lg:top-0 lg:h-screen lg:w-64 lg:justify-between lg:border-b-0 lg:border-r">
      {/* Top Section: Logo and Menu */}
      <div className="min-w-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
        <div className="flex shrink-0 items-center gap-2 p-4 text-xl font-bold text-gray-900 lg:p-6">
          <LocationIcon />
          <span>EventHub</span>
        </div>
        <div className="shrink-0 px-6 text-xs font-semibold text-gray-400 mb-2 tracking-wider">
          VENDOR
        </div>
        <nav className="flex gap-1 overflow-x-auto px-4 pb-3 lg:min-h-0 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:pb-2">
          {menuItems.map((item) => {
            const isActive =
              pathname === item.path || pathname.startsWith(`${item.path}/`);

            return (
              <Link
                key={item.name}
                href={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`shrink-0 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors lg:shrink ${
                  isActive
                    ? 'bg-teal-50 text-teal-700 border-l-4 border-teal-600'
                    : 'text-gray-600 hover:bg-green-50'
                }`}
              >
                {item.name}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Section: User Profile */}
      <div className="flex shrink-0 items-center gap-3 border-t border-gray-200 p-4">
        <Link
          href="/vendor/profile"
          title="View profile"
          aria-current={pathname === '/vendor/profile' || pathname.startsWith('/vendor/profile/') ? 'page' : undefined}
          className="flex flex-1 min-w-0 items-center gap-3 rounded-md p-1 -m-1 hover:bg-gray-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          {/* Profile Avatar with Initials */}
          <div className="w-10 h-10 shrink-0 rounded-full bg-teal-600 text-white font-semibold flex items-center justify-center text-sm shadow-sm">{profile?.photoUrl && <img src={profile.photoUrl} alt="" className="size-full rounded-full object-cover" />}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-gray-900" title={profile?.form.contactName}>{profile?.form.contactName}</div>
            <div className="truncate text-xs text-gray-500" title={profile?.form.businessName}>{profile?.form.businessName}</div>
          </div>
        </Link>
        <button
          type="button"
          className="text-gray-400 hover:text-gray-600"
          title="Logout"
          aria-label="Log out"
          aria-haspopup="dialog"
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setLogoutError(false);
            logoutDialogRef.current?.showModal();
          }}
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        </button>
      </div>

      <dialog
        ref={logoutDialogRef}
        aria-labelledby="vendor-logout-title"
        aria-describedby="vendor-logout-description"
        className="m-auto w-11/12 max-w-sm rounded-xl border border-green-100 bg-white p-6 shadow-lg backdrop:bg-ink-900/40"
      >
        <h2 id="vendor-logout-title" className="font-serif text-xl font-bold text-ink-900">Log out?</h2>
        <p id="vendor-logout-description" className="mt-2 text-sm leading-relaxed text-ink-600">
          Leave the vendor dashboard and reset this browser tab’s demo changes?
        </p>
        {logoutError && <p role="alert" className="mt-3 text-sm text-red-700">The browser prevented the demo reset. Close this tab to end the session.</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => logoutDialogRef.current?.close()}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-ink-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDemoLogout}
            className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
          >
            Log out
          </button>
        </div>
      </dialog>
    </aside>
  );
}
