'use client';

import { createBrowserStore, isRecord, isText } from '../browser-store';
import { usePackageRequests } from '../package-requests/use-package-requests';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { featuredRequestId, packageRequestHref } from '../package-requests/request-data';

type NotificationKind = 'request' | 'payout' | 'chat' | 'other';

type Trailing = { type: 'button' | 'link' | 'time' | 'badge'; label: string; href?: string };

type NotificationItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  detail: string;
  italicDetail?: boolean;
  trailing: Trailing;
  unread: boolean;
};

const initialNotifications: NotificationItem[] = [
  {
    id: 'n-request-new',
    kind: 'request',
    title: 'New package request from Nadeesha Perera',
    detail: 'Perera–Silva wedding · Sat 12 Dec, night · hold ends in 31 h',
    trailing: {
      type: 'button',
      label: 'Open request',
      href: packageRequestHref(featuredRequestId),
    },
    unread: true,
  },
  {
    id: 'n-payout-released',
    kind: 'payout',
    title: 'Stage 1 payout released',
    detail: 'LKR 32,400 net for Perera–Silva wedding · shows on Payouts as Pending',
    trailing: { type: 'link', label: 'View payout', href: '/vendor/payouts' },
    unread: true,
  },
  {
    id: 'n-package-approved',
    kind: 'request',
    title: 'Package approved by EventHub',
    detail: 'The Event Manager approved the Perera–Silva wedding package',
    trailing: { type: 'time', label: '2 h ago' },
    unread: false,
  },
  {
    id: 'n-chat-dinuka',
    kind: 'chat',
    title: 'New message from Dinuka Wickrama',
    detail: '“Thanks, photos look great!”',
    italicDetail: true,
    trailing: { type: 'link', label: 'Reply', href: '/vendor/chat' },
    unread: true,
  },
  {
    id: 'n-payout-failed',
    kind: 'payout',
    title: 'Payout failed',
    detail: 'Fonseka anniversary · bank rejected the transfer. Update your payout account.',
    trailing: { type: 'badge', label: 'Action needed' },
    unread: true,
  },
  {
    id: 'n-review-new',
    kind: 'other',
    title: 'New review: 5 stars',
    detail: 'Ishara W. · “On time, album came early.”',
    trailing: { type: 'time', label: 'Mon' },
    unread: false,
  },
];

const notificationsStore = createBrowserStore<NotificationItem[]>('notifications', initialNotifications, (value): value is NotificationItem[] =>
  Array.isArray(value) && value.every((item: unknown) => isRecord(item) &&
    isText(item.id, 100) && (item.kind === 'request' || item.kind === 'payout' || item.kind === 'chat' || item.kind === 'other') &&
    isText(item.title, 300) && isText(item.detail, 1000) &&
    (item.italicDetail === undefined || typeof item.italicDetail === 'boolean') &&
    isRecord(item.trailing) && (item.trailing.type === 'button' || item.trailing.type === 'link' || item.trailing.type === 'time' || item.trailing.type === 'badge') &&
    isText(item.trailing.label, 100) &&
    (item.trailing.href === undefined || isText(item.trailing.href, 500)) &&
    typeof item.unread === 'boolean'));

export default function VendorNotifications() {
  const notifications = notificationsStore.useValue();
  const packageRequests = usePackageRequests();
  const [activeTab, setActiveTab] = useState<'all' | 'requests' | 'payouts' | 'chat'>('all');
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const featuredRequest = packageRequests.find((request) => request.id === featuredRequestId);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const displayNotifications = notifications.map((item) => {
    if (item.id !== 'n-request-new' || !featuredRequest) return item;
    const statusLabel = featuredRequest.status === 'accepted'
      ? 'accepted'
      : featuredRequest.status === 'rejected'
        ? 'rejected'
        : featuredRequest.status === 'expired'
          ? 'expired'
          : 'pending';
    const deadlineDetail = featuredRequest.status === 'pending'
      ? featuredRequest.holdEnds ? ` · hold ends ${featuredRequest.holdEnds}` : ''
      : featuredRequest.status === 'expired'
        ? ' · hold expired'
        : '';
    return {
      ...item,
      title: `Package request ${statusLabel}: ${featuredRequest.client ?? featuredRequest.event}`,
      detail: `${featuredRequest.event} · ${featuredRequest.date}${featuredRequest.slot ? ` · ${featuredRequest.slot.toLowerCase()}` : ''}${deadlineDetail}`,
      trailing: {
        type: 'button' as const,
        label: featuredRequest.status === 'pending' ? 'Open request' : 'View request',
        href: packageRequestHref(featuredRequestId),
      },
    };
  });

  const filteredNotifications =
    activeTab === 'all'
      ? displayNotifications
      : displayNotifications.filter((item) =>
          activeTab === 'requests'
            ? item.kind === 'request'
            : activeTab === 'payouts'
              ? item.kind === 'payout'
              : item.kind === 'chat',
        );

  const hasUnreadNotifications = notifications.some((item) => item.unread);

  const handleMarkAllAsRead = () => {
    const unreadCount = notifications.filter((item) => item.unread).length;
    if (unreadCount === 0) return;

    const saved = notificationsStore.set((current) =>
      current.map((item) => (item.unread ? { ...item, unread: false } : item)),
    );
    if (!saved) {
      setToast({
        title: 'Notifications could not be updated',
        message: 'Browser storage is unavailable or full. No notifications were changed.',
      });
      return;
    }
    setToast({
      title: 'All caught up',
      message: `${unreadCount} notification${unreadCount === 1 ? '' : 's'} marked as read.`,
    });

  };

  const handleMarkAsRead = (notificationId: string) => {
    const saved = notificationsStore.set((current) =>
      current.map((item) =>
        item.id === notificationId ? { ...item, unread: false } : item,
      ),
    );

    if (!saved) setToast({ title: 'Could not mark as read', message: 'Browser storage is unavailable or full.' });
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      
      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-start gap-3 mb-6">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Notifications</h1>
          <p className="text-sm text-ink-600">Package requests, payout releases and chat alerts.</p>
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
        {filteredNotifications.length === 0 ? (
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
                </p>
              </div>
            </div>
            {item.trailing.type === 'button' && (
              <Link
                href={item.trailing.href ?? '#'}
                onClick={() => handleMarkAsRead(item.id)}
                className="px-4 py-2 bg-green-600 text-white font-medium rounded-sm text-xs hover:bg-[var(--color-primary-pressed)] transition-colors flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 focus-visible:ring-offset-2"
              >
                {item.trailing.label}
              </Link>
            )}
            {item.trailing.type === 'link' && (
              <Link
                href={
                  item.id === 'n-chat-dinuka'
                    ? '/vendor/chat#dinuka-wickrama'
                    : (item.trailing.href ?? '#')
                }
                onClick={() => handleMarkAsRead(item.id)}
                className="text-xs font-medium text-green-600 hover:underline flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600"
              >
                {item.trailing.label}
              </Link>
            )}
            {item.trailing.type === 'time' && (
              <span className="text-xs text-ink-400 flex-shrink-0">{item.trailing.label}</span>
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
