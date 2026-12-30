'use client';

import { TOAST_DURATION_MS } from '@/lib/vendor-limits';
import { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { profileStore, useVendorProfile } from '../profile/store';
import { createInbox, inboxView, type Filter } from './client';

export default function VendorNotifications() {
  const { profile, session, error } = useVendorProfile();
  if (!profile) return error
    ? <p role="alert">{error} <button className="underline" onClick={profileStore.load}>Retry</button></p>
    : <p role="status">Loading notifications…</p>;

  return <Inbox key={session + ':' + profile.vendorId} vendorId={profile.vendorId} session={session} />;
}

function Inbox({ vendorId, session }: { vendorId: string; session: number }) {
  const router = useRouter();
  const [inbox] = useState(() => createInbox(vendorId));
  const { items, loading, saving, error } = useSyncExternalStore(inbox.subscribe, inbox.snapshot, inbox.snapshot);
  const [activeTab, setActiveTab] = useState<Filter>('all');
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const { unreadCount, filteredNotifications } = inboxView(items, activeTab);
  const hasUnreadNotifications = unreadCount > 0 && !saving;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function sameOwner() {
    const owner = profileStore.snapshot();
    return owner.session === session && owner.profile?.vendorId === vendorId;
  }

  async function handleMarkAllAsRead() {
    if (!hasUnreadNotifications || !sameOwner()) return;
    const count = await inbox.markAll();
    if (count === undefined || !sameOwner()) return;
    setToast({
      title: inbox.snapshot().items.some(item => item.unread) ? 'Notifications updated' : 'All caught up',
      message: `${count} notification${count === 1 ? '' : 's'} marked as read.`,
    });
  }

  async function handleMarkAsRead(id: string, href?: string) {
    if (saving || !sameOwner()) return;
    const updated = await inbox.markRead(id);
    if (updated && href && sameOwner()) router.push(href);
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">

      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-start gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Notifications</h1>
          <p className="text-sm text-ink-600">Package requests, payout releases and chat alerts.{!loading && !error && ' · ' + unreadCount + ' unread'}</p>
        </div>
        <button
          type="button"
          onClick={handleMarkAllAsRead}
          disabled={!hasUnreadNotifications}
          aria-disabled={!hasUnreadNotifications}
          className={
            hasUnreadNotifications
              ? 'text-xs font-medium text-green-600 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
              : 'text-xs font-medium text-ink-400 cursor-default'
          }
        >
          Mark all as read
        </button>
      </div>

      {/* Filter Tabs */}
      <div role="tablist" className="flex items-center space-x-6 overflow-x-auto border-b border-line pb-3 mb-6 text-sm">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'all'}
          onClick={() => setActiveTab('all')}
          className={activeTab === 'all'
            ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
            : 'text-ink-600 hover:text-ink-900 font-medium transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'requests'}
          onClick={() => setActiveTab('requests')}
          className={activeTab === 'requests'
            ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
            : 'text-ink-600 hover:text-ink-900 font-medium transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'}
        >
          Requests
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'payouts'}
          onClick={() => setActiveTab('payouts')}
          className={activeTab === 'payouts'
            ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
            : 'text-ink-600 hover:text-ink-900 font-medium transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'}
        >
          Payouts
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          onClick={() => setActiveTab('chat')}
          className={activeTab === 'chat'
            ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'
            : 'text-ink-600 hover:text-ink-900 font-medium transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600'}
        >
          Chat
        </button>
      </div>

      {/* Notifications List Card */}
      <div className="bg-white rounded-sm shadow-sm border border-line divide-y divide-line">
        {loading ? (
          <p role="status" className="p-8 text-sm text-ink-600 text-center">Loading notifications…</p>
        ) : error ? (
          <p role="alert" className="p-8 text-sm text-ink-600 text-center">
            {error} <button type="button" className="ml-2 text-green-600 hover:underline" onClick={profileStore.load}>Retry</button>
          </p>
        ) : filteredNotifications.length === 0 ? (
          <p className="p-8 text-sm text-ink-600 text-center">No notifications here.</p>
        ) : filteredNotifications.map((item) => (
          <div
            key={item.id}
            className={
              item.trailing.type === 'time'
                ? 'p-4 sm:p-5 flex justify-between items-center gap-4 hover:bg-green-50/20 transition-colors'
                : 'p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-green-50/20 transition-colors'
            }
          >
            <div className="flex items-start gap-3">
              {item.unread ? (
                <button
                  type="button"
                  disabled={saving}
                  aria-label="Mark as read"
                  title="Mark as read"
                  onClick={() => handleMarkAsRead(item.id)}
                  className="p-1 -m-1 mt-0.5 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
                >
                  <span
                    aria-hidden="true"
                    className="block w-2 h-2 rounded-full bg-green-600"
                  />
                </button>
              ) : (
                <span className="w-2 flex-shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <h2
                  className={
                    item.unread
                      ? 'text-sm font-bold text-ink-900 mb-0.5 break-words'
                      : 'text-sm font-medium text-ink-600 mb-0.5 break-words'
                  }
                >
                  {item.title}
                </h2>
                <p className={item.italicDetail ? 'text-xs text-ink-500 italic' : 'text-xs text-ink-500'}>
                  {item.detail}
                  {item.trailing.type !== 'time' && <span className="text-ink-400"> · {item.timestamp}</span>}
                </p>
              </div>
            </div>
            {item.trailing.type === 'button' && item.trailing.href && (
              <Link
                href={item.trailing.href}
                onNavigate={event => {
                  if (item.unread) {
                    event.preventDefault();
                    void handleMarkAsRead(item.id, item.trailing.href);
                  }
                }}
                className="px-4 py-2 bg-green-600 text-white font-medium rounded-sm text-xs hover:bg-[var(--color-primary-pressed)] transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
              >
                {item.trailing.label}
              </Link>
            )}
            {item.trailing.type === 'link' && item.trailing.href && (
              <Link
                href={item.trailing.href}
                onNavigate={event => {
                  if (item.unread) {
                    event.preventDefault();
                    void handleMarkAsRead(item.id, item.trailing.href);
                  }
                }}
                className="text-xs font-medium text-green-600 hover:underline flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
              >
                {item.trailing.label}
              </Link>
            )}
            {item.trailing.type === 'time' && (
              <span className="text-xs text-ink-400 flex-shrink-0">{item.timestamp}</span>
            )}
            {item.trailing.type === 'badge' && (
              <span className="px-2.5 py-1 bg-red-100 text-red-700 rounded-full text-[10px] font-bold flex-shrink-0">
                {item.trailing.label}
              </span>
            )}
          </div>
        ))}
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-80 z-50 rounded-sm shadow-sm px-4 py-3 text-sm flex items-start gap-3 bg-green-50 border border-green-100 text-green-600"
        >
          <div>
            <p className="font-bold">{toast.title}</p>
            <p>{toast.message}</p>
          </div>
          <button
            type="button"
            aria-label="Close message"
            onClick={() => setToast(null)}
            className="ml-auto text-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
