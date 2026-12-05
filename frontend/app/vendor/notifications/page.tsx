'use client';

import React, { useState } from 'react';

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
      href: '/vendor/dashboard/package-request/accept',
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

export default function VendorNotifications() {
  const [notifications] = useState<NotificationItem[]>(initialNotifications);

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      
      {/* Top Header Section */}
      <div className="flex justify-between items-start mb-6">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Notifications</h1>
          <p className="text-sm text-ink-600">Package requests, payout releases and chat alerts.</p>
        </div>
        <button className="text-xs font-medium text-green-600 hover:underline">
          Mark all as read
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center space-x-6 border-b border-line pb-3 mb-6 text-sm">
        <button className="font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600">All</button>
        <button className="text-ink-600 hover:text-ink-900 font-medium transition-colors">Requests</button>
        <button className="text-ink-600 hover:text-ink-900 font-medium transition-colors">Payouts</button>
        <button className="text-ink-600 hover:text-ink-900 font-medium transition-colors">Chat</button>
      </div>

      {/* Notifications List Card */}
      <div className="bg-white rounded-sm shadow-sm border border-line divide-y divide-line">
        {notifications.map((item) => (
          <div
            key={item.id}
            className={
              item.trailing.type === 'time'
                ? 'p-4 sm:p-5 flex justify-between items-center gap-4 hover:bg-green-50/20 transition-colors'
                : 'p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-green-50/20 transition-colors'
            }
          >
            <div>
              <h2 className="text-sm font-bold text-ink-900 mb-0.5">{item.title}</h2>
              <p className={item.italicDetail ? 'text-xs text-ink-500 italic' : 'text-xs text-ink-500'}>
                {item.detail}
              </p>
            </div>
            {item.trailing.type === 'button' && (
              <button className="px-4 py-2 bg-green-600 text-white font-medium rounded-sm text-xs hover:bg-[#14532d] transition-colors flex-shrink-0">
                {item.trailing.label}
              </button>
            )}
            {item.trailing.type === 'link' && (
              <button className="text-xs font-medium text-green-600 hover:underline flex-shrink-0">
                {item.trailing.label}
              </button>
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

    </div>
  );
}