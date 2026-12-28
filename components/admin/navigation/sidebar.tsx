'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  BarChart3,
  Store,
  ShieldBan,
  Users2,
  UserCheck,
  PackageCheck,
  Radio,
  QrCode,
  AlertTriangle,
  Scale,
  FileText,
  Wallet,
  FileBarChart2,
  ScanLine,
  MessagesSquare,
  Bell,
  UserRound,
  ChevronDown,
  Menu,
  X,
  LogOut,
  type LucideIcon,
} from 'lucide-react';
import { EventHubLogoIcon } from '@/components/shared/icons/LocationIcons';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

interface SidebarNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  onClick?: () => void;
}

interface SidebarProps {
  onOpenGeofenceModal?: () => void;
  onOpenGuestRsvpModal?: () => void;
  onOpenQrScannerModal?: () => void;
  selectedEvent?: string;
  onSelectedEventChange?: (event: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  onOpenGeofenceModal,
  onOpenGuestRsvpModal,
  onOpenQrScannerModal,
  selectedEvent: selectedEventProp,
  onSelectedEventChange,
}) => {
  const pathname = usePathname();
  const router = useRouter();
  const [localSelectedEvent, setLocalSelectedEvent] = useState('Perera–Silva wedding');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const selectedEvent = selectedEventProp ?? localSelectedEvent;
  const [signOutError, setSignOutError] = useState('');

  async function signOut() {
    setSignOutError('');
    try {
      const { error } = await createBrowserSupabaseClient().auth.signOut();
      if (error) throw error;
      router.replace('/login');
      router.refresh();
    } catch {
      setSignOutError('Could not end your session. Please try again.');
    }
  }

  const availableEvents = [
    'All events',
    'Perera–Silva wedding',
    'Galle Fort Jazz Night',
    'Fonseka anniversary',
    'Jayasuriya homecoming',
    'Wickrama birthday',
  ];

  const navItems: SidebarNavItem[] = [
    { label: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
    { label: 'Analytics', href: '/admin/analytics', icon: BarChart3 },
    { label: 'Vendors', href: '/admin/vendors', icon: Store },
    { label: 'Blacklist', href: '/admin/blacklist', icon: ShieldBan },
    { label: 'Staff', href: '/admin/staff', icon: Users2 },
    { label: 'Users', href: '/admin/users', icon: UserCheck },
    { label: 'Packages', href: '/admin/packages', icon: PackageCheck },
    { label: 'War Room', href: '/admin/warroom', icon: Radio },
    { label: 'Check-in', href: '/checkin', icon: QrCode },
    { label: 'Incidents', href: '/admin/incidents', icon: AlertTriangle },
    { label: 'Disputes', href: '/admin/disputes', icon: Scale },
    { label: 'Audit logs', href: '/admin/audit-logs', icon: FileText },
    { label: 'Finance', href: '/admin/finance', icon: Wallet },
    { label: 'Reports', href: '/admin/reports', icon: FileBarChart2 },
    { label: 'Gate scans', href: '/gates', icon: ScanLine },
    { label: 'Chat', href: '/chats', icon: MessagesSquare },
    { label: 'Notifications', href: '/notifications', icon: Bell },
    { label: 'Profile', href: '/profile', icon: UserRound },
  ];

  return (
    <>
      {/* Mobile Top Header Toggle Bar */}
      <div className="lg:hidden flex items-center justify-between p-4 bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <EventHubLogoIcon size={24} color="var(--color-primary)" />
          <span className="font-serif font-bold text-xl text-slate-900 tracking-tight">EventHub</span>
        </div>
        <button
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          className="p-2 text-slate-600 hover:text-emerald-700 rounded-lg transition-colors"
          aria-label="Toggle Navigation"
        >
          {isMobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {/* Backdrop for mobile */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/30 backdrop-blur-xs z-40 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Main Sidebar Container */}
      <aside
        className={`fixed lg:sticky top-0 left-0 h-screen w-64 bg-white border-r border-gray-200 flex flex-col z-50 transition-transform duration-200 ease-in-out ${
          isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        {/* Brand Header */}
        <div className="px-6 pt-7 pb-4">
          <div className="flex items-center gap-2.5">
            <EventHubLogoIcon size={26} color="var(--color-primary)" />
            <h1 className="font-serif font-bold text-2xl text-slate-900 tracking-tight">
              EventHub
            </h1>
          </div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-400 mt-1 uppercase">
            EVENT MANAGER
          </p>
        </div>

        {/* Active Event Dropdown */}
        <div className="px-5 py-3 relative">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Event
          </label>
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className={`w-full bg-white border rounded-lg px-3 py-2 text-left text-[13px] text-ink-900 flex items-center justify-between shadow-2xs focus:outline-none focus-visible:border-green-600 transition-colors ${
                isDropdownOpen ? 'border-green-500' : 'border-line hover:border-green-500'
              }`}
            >
              <span className="truncate font-normal">{selectedEvent}</span>
              <ChevronDown
                size={14}
                className={`text-slate-400 transition-transform duration-150 ${
                  isDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isDropdownOpen && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-md shadow-lg py-1 z-30">
                {availableEvents.map((evt) => (
                  <button
                    key={evt}
                    type="button"
                    onClick={() => {
                      setLocalSelectedEvent(evt);
                      onSelectedEventChange?.(evt);
                      setIsDropdownOpen(false);
                    }}
                    className={`w-full rounded-md text-left px-3 py-2 text-xs transition-colors hover:bg-[var(--color-primary-tint)] ${
                      selectedEvent === evt
                        ? 'font-medium text-[var(--color-ink)] bg-[var(--color-primary-tint)]'
                        : 'text-[var(--color-ink)]'
                    }`}
                  >
                    {evt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 overflow-y-auto px-0 py-2 space-y-0.5 text-[14px]">
          {navItems.map((item) => {
            const isActive =
              item.href === '/admin/dashboard'
                ? pathname === '/admin/dashboard'
                : pathname === item.href;

            const Icon = item.icon;

            return (
              <div key={item.label} className="relative">
                {item.href.startsWith('/') ? (
                  <Link
                    href={item.href}
                    onClick={() => setIsMobileOpen(false)}
                    className={`flex items-center gap-3 px-6 py-2.5 transition-all text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-700 font-medium border-l-4 border-green-500'
                        : 'border-l-4 border-transparent'
                    }`}
                  >
                    <Icon size={17} className={isActive ? 'text-emerald-700' : 'text-slate-400'} />
                    <span>{item.label}</span>
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (item.onClick) item.onClick();
                      setIsMobileOpen(false);
                    }}
                    className="w-full flex items-center gap-3 px-6 py-2.5 transition-all text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 border-l-4 border-transparent text-left"
                  >
                    <Icon size={17} className="text-slate-400" />
                    <span>{item.label}</span>
                  </button>
                )}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-gray-100 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2">
            <Link
              href="/profile"
              onClick={() => setIsMobileOpen(false)}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-md py-1 transition-colors hover:text-emerald-700"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
                SG
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-800">Shehan Gunawardena</span>
                <span className="mt-0.5 block text-xs text-slate-500">Event Manager</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={signOut}
              aria-label="Log out"
              title="Log out"
              className="rounded-md p-2 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
            >
              <LogOut size={17} />
            </button>
          </div>
          {signOutError && <p role="alert" className="mt-2 text-xs text-red-700">{signOutError}</p>}
        </div>
      </aside>
    </>
  );
};
