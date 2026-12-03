'use client';

import { useState } from 'react';
import { WorkspacePageLayout } from '../../components/navigation/WorkspacePageLayout';

type NotificationFilter = 'All' | 'Approvals' | 'Event day' | 'Money';
type NotificationCategory = Exclude<NotificationFilter, 'All'>;

interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  category: NotificationCategory;
  action?: 'Review' | 'Open' | 'Release' | 'Check' | 'View';
  badge?: 'Overdue';
  isRead: boolean;
}

const initialNotifications: NotificationItem[] = [
  { id: 'package', title: 'New package to approve', detail: 'Perera–Silva wedding · stage 1 · LKR 122,400', time: '12 min ago', category: 'Approvals', action: 'Review', isRead: false },
  { id: 'incident', title: 'High incident raised by Dilini R.', detail: 'Petal & Frame Decor is 2.5 h late', time: '24 min ago', category: 'Event day', action: 'Open', isRead: false },
  { id: 'completed', title: 'Event marked completed', detail: 'Wickrama birthday · stage 3 ready', time: '1 h ago', category: 'Money', action: 'Release', isRead: false },
  { id: 'documents', title: 'Vendor documents submitted', detail: 'Ceylon Spice Caterers', time: '2 h ago', category: 'Approvals', action: 'Check', isRead: true },
  { id: 'dispute', title: 'Dispute overdue', detail: 'Fonseka anniversary · opened 2 days ago', time: 'Yesterday', category: 'Money', badge: 'Overdue', isRead: true },
  { id: 'payout', title: 'Payout failed', detail: 'SoundWave LK · bank rejected the transfer', time: 'Yesterday', category: 'Money', action: 'View', isRead: false },
];

const filters: NotificationFilter[] = ['All', 'Approvals', 'Event day', 'Money'];

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [filter, setFilter] = useState<NotificationFilter>('All');
  const [message, setMessage] = useState('');
  const visibleNotifications = notifications.filter(
    (notification) => filter === 'All' || notification.category === filter
  );

  const markAllRead = () => {
    setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
    setMessage('All notifications marked as read.');
  };

  const handleAction = (notification: NotificationItem) => {
    setNotifications((current) =>
      current.map((item) => item.id === notification.id ? { ...item, isRead: true } : item)
    );
    setMessage(`${notification.action ?? 'Notification'}: ${notification.title}`);
  };

  return (
    <WorkspacePageLayout title="Notifications" description="Things that need you.">
      <div className="flex justify-end">
        <button
          className="text-sm font-medium text-emerald-700 transition hover:text-emerald-800 disabled:text-slate-400"
          disabled={notifications.every((item) => item.isRead)}
          onClick={markAllRead}
          type="button"
        >
          Mark all as read
        </button>
      </div>
      <div aria-label="Notification filters" className="flex flex-wrap gap-2">
        {filters.map((item) => (
          <button
            aria-pressed={filter === item}
            className={`rounded-full px-4 py-2 text-sm transition ${
              filter === item
                ? 'bg-emerald-800 font-medium text-white shadow-sm'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
            }`}
            key={item}
            onClick={() => setFilter(item)}
            type="button"
          >
            {item}
          </button>
        ))}
      </div>
      {message && <p aria-live="polite" className="text-sm text-emerald-700" role="status">{message}</p>}
      <section aria-label={`${filter} notifications`} className="overflow-hidden rounded-xl border border-slate-100 bg-white px-5 shadow-sm md:px-6">
        <div className="divide-y divide-slate-100">
          {visibleNotifications.map((notification) => (
            <article className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between" key={notification.id}>
              <div className="flex min-w-0 items-start gap-3">
                {!notification.isRead && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-600" />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-800">{notification.title}</h2>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-800">
                      {notification.category}
                    </span>
                    {notification.badge && (
                      <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700">
                        {notification.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500">{notification.detail}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{notification.time}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center justify-end">
                {notification.action ? (
                  <button
                    className={notification.action === 'Review'
                      ? 'min-w-[88px] rounded-md bg-emerald-800 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-emerald-900'
                      : 'px-1 text-sm font-medium text-emerald-700 transition hover:text-emerald-800'}
                    onClick={() => handleAction(notification)}
                    type="button"
                  >
                    {notification.action}
                  </button>
                ) : null}
              </div>
            </article>
          ))}
          {visibleNotifications.length === 0 && (
            <p className="py-12 text-center text-sm text-slate-500">No notifications in this category.</p>
          )}
        </div>
      </section>
    </WorkspacePageLayout>
  );
}
