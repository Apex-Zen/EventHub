'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';
import { managerApi, NotificationItem } from '../../services/managerApi';

type NotificationFilter = 'All' | 'Approvals' | 'Event day' | 'Money';
const filters: NotificationFilter[] = ['All', 'Approvals', 'Event day', 'Money'];

export default function NotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>('All');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setNotifications(managerApi.getNotifications()));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const visibleNotifications = notifications.filter(
    (notification) => filter === 'All' || notification.category === filter
  );

  const markAllRead = () => {
    const updated = notifications.map((item) => ({ ...item, isRead: true }));
    setNotifications(updated);
    managerApi.saveNotifications(updated);
    setMessage('All notifications marked as read.');
  };

  const handleAction = (notification: NotificationItem) => {
    const updated = notifications.map((item) => item.id === notification.id
      ? {
          ...item,
          isRead: true,
          ...(item.action === 'Review' ? { action: 'Release' as const, targetPath: '/admin/finance' } : {}),
        }
      : item);
    setNotifications(updated);
    managerApi.saveNotifications(updated);
    setMessage(`${notification.action ?? 'Notification'}: ${notification.title}`);
    if (notification.targetPath) router.push(notification.targetPath);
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
