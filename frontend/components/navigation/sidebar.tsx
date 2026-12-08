'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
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
  ArrowDownToLine,
  type LucideIcon,
} from 'lucide-react';
import { EventHubLogoIcon } from '../icons/LocationIcons';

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
  const [localSelectedEvent, setLocalSelectedEvent] = useState('Perera–Silva wedding');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isReportsOpen, setIsReportsOpen] = useState(false);
  const selectedEvent = selectedEventProp ?? localSelectedEvent;

  const availableEvents = [
    'All events',
    'Perera–Silva wedding',
    'Galle Fort Jazz Night',
    'Fonseka anniversary',
    'Jayasuriya homecoming',
    'Wickrama birthday',
  ];

  const navItems: SidebarNavItem[] = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Analytics', href: '/analytics', icon: BarChart3 },
    { label: 'Vendors', href: '/vendors', icon: Store },
    { label: 'Blacklist', href: '/blacklist', icon: ShieldBan },
    { label: 'Staff', href: '/staff', icon: Users2 },
    { label: 'Users', href: '/users', icon: UserCheck },
    { label: 'Packages', href: '/packages', icon: PackageCheck },
    { label: 'War Room', href: '/warroom', icon: Radio },
    { label: 'Check-in', href: '/checkin', icon: QrCode },
    { label: 'Incidents', href: '/incidents', icon: AlertTriangle },
    { label: 'Disputes', href: '/disputes', icon: Scale },
    { label: 'Audit logs', href: '/audit-logs', icon: FileText },
    { label: 'Finance', href: '/finance', icon: Wallet },
    { label: 'Reports', href: '/reports', icon: FileBarChart2 },
    { label: 'Gate scans', href: '/gates', icon: ScanLine },
    { label: 'Chat', href: '/chats', icon: MessagesSquare },
    { label: 'Notifications', href: '/notifications', icon: Bell },
    { label: 'Profile', href: '/profile', icon: UserRound },
  ];

  const quickReports = [
    { name: 'Event performance', summary: 'Attendance and event activity', records: '18 events' },
    { name: 'Vendor payouts', summary: 'Released and pending payments', records: '42 payouts' },
    { name: 'Gate scan report', summary: 'Check-in and refused scans', records: '1,034 scans' },
  ];

  const downloadQuickReport = (name: string, summary: string, records: string) => {
    const csv = [
      ['Report', 'Summary', 'Records'],
      [name, summary, records],
    ].map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      {/* Mobile Top Header Toggle Bar */}
      <div className="lg:hidden flex items-center justify-between p-4 bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <EventHubLogoIcon size={24} color="#266665" />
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
            <EventHubLogoIcon size={26} color="#266665" />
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
              className="w-full bg-white border border-gray-200 hover:border-emerald-300 rounded-md px-3 py-2 text-left text-[13px] text-slate-800 flex items-center justify-between shadow-2xs focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-colors"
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
                    className={`w-full text-left px-3 py-2 text-xs transition-colors hover:bg-emerald-50 ${
                      selectedEvent === evt
                        ? 'font-medium text-emerald-700 bg-emerald-50'
                        : 'text-slate-600'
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
              item.href === '/dashboard'
                ? pathname === '/dashboard' || pathname === '/'
                : pathname === item.href;

            const Icon = item.icon;

            return (
              <div key={item.label} className="relative">
                {item.href === '/reports' ? (
                  <button
                    aria-haspopup="dialog"
                    aria-expanded={isReportsOpen}
                    className={`w-full flex items-center gap-3 px-6 py-2.5 text-left transition-all hover:bg-emerald-50 hover:text-emerald-800 ${
                      isActive
                        ? 'border-l-4 border-emerald-700 bg-emerald-50 font-medium text-emerald-800'
                        : 'border-l-4 border-transparent text-slate-600'
                    }`}
                    onClick={() => {
                      setIsReportsOpen(true);
                      setIsMobileOpen(false);
                    }}
                    type="button"
                  >
                    <Icon size={17} className={isActive ? 'text-emerald-800' : 'text-slate-400'} />
                    <span>{item.label}</span>
                  </button>
                ) : item.href.startsWith('/') ? (
                  <Link
                    href={item.href}
                    onClick={() => setIsMobileOpen(false)}
                    className={`flex items-center gap-3 px-6 py-2.5 transition-all text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-700 font-medium border-l-4 border-emerald-600'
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

        <Link
          href="/profile"
          onClick={() => setIsMobileOpen(false)}
          className="flex items-center gap-3 border-t border-gray-100 bg-slate-50 px-5 py-4 transition-colors hover:bg-emerald-50"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-semibold text-emerald-700">
            SG
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-800">Shehan Gunawardena</span>
            <span className="mt-0.5 block text-xs text-slate-500">Event Manager</span>
          </span>
        </Link>
      </aside>
      {isReportsOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsReportsOpen(false);
          }}
        >
          <section
            aria-labelledby="quick-reports-title"
            aria-modal="true"
            className="w-full max-w-xl rounded-xl border border-slate-100 bg-white p-5 shadow-2xl md:p-6"
            role="dialog"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-slate-900" id="quick-reports-title">Reports</h2>
                <p className="mt-1 text-sm text-slate-500">Quick summaries · sample data</p>
              </div>
              <button
                aria-label="Close quick reports"
                className="rounded-md p-2 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-800"
                onClick={() => setIsReportsOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </header>
            <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-100 px-4">
              {quickReports.map((report) => (
                <article className="flex flex-wrap items-center justify-between gap-3 py-3" key={report.name}>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-800">{report.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">{report.summary} · {report.records}</p>
                  </div>
                  <button
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-800 px-3 py-2 text-xs font-medium text-white transition hover:bg-emerald-900"
                    onClick={() => downloadQuickReport(report.name, report.summary, report.records)}
                    type="button"
                  >
                    <ArrowDownToLine size={14} />
                    CSV
                  </button>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
};
