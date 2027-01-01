'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  NotificationHeader,
  NotificationTabs,
  NotificationItemCard,
  NotificationEventSidebar,
  NotificationItem,
  NotificationFilter,
  EventSummary,
} from '@/components/shared/notifications';

interface ApiNotificationRow {
  notification_id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
}

function mapNotificationType(rawType: string): {
  type: NotificationItem['type'];
  category: NotificationItem['category'];
} {
  const t = rawType.toLowerCase();
  if (t.includes('message') || t.includes('chat')) {
    return { type: 'message', category: 'message' };
  }
  if (
    t.includes('payment') ||
    t.includes('deposit') ||
    t.includes('balance') ||
    t.includes('refund') ||
    t.includes('receipt')
  ) {
    return { type: 'warning', category: 'payment' };
  }
  if (t.includes('reject') || t.includes('expir')) {
    return { type: 'rejected', category: 'package' };
  }
  if (t.includes('accept')) {
    return { type: 'accepted', category: 'package' };
  }
  return { type: 'warning', category: 'package' };
}

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeEvent, setActiveEvent] = useState<EventSummary | null>(null);
  const [activeTab, setActiveTab] = useState<NotificationFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/client/events?status=upcoming&limit=1')
      .then(async (res) => {
        if (!res.ok) return;
        const result = await res.json();
        const ev = result?.data?.events?.[0];
        if (!ev || cancelled) return;

        const waitRes = await fetch(
          `/api/client/events/${encodeURIComponent(ev.event_id)}/waiting`,
          { cache: 'no-store' }
        );
        const waitJson = waitRes.ok ? await waitRes.json() : null;
        if (cancelled) return;

        const requests: Array<{ request_status?: string }> = Array.isArray(waitJson?.data?.requests)
          ? waitJson.data.requests
          : [];
        const packageStatus = waitJson?.data?.package?.package_status;
        const acceptedCount = requests.filter((request) => request.request_status === 'accepted').length;
        const workflowStatus = !waitJson?.success
          ? 'Status unavailable'
          : packageStatus === 'pending_review'
            ? 'Awaiting Manager review'
            : packageStatus === 'approved'
              ? `${acceptedCount} of ${requests.length} vendors accepted`
              : packageStatus === 'booked'
                ? 'Booking confirmed'
                : packageStatus === 'rejected'
                  ? 'Package closed'
                  : 'No package request yet';
        const dateLabel = ev.event_date
          ? new Date(`${ev.event_date}T00:00:00`).toLocaleDateString('en-US', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : 'TBD';

        setActiveEvent({
          title: ev.event_name || ev.event_type || 'Your event',
          imageSrc: '/images/private-event.jpg',
          imageAlt: ev.event_name || 'Upcoming event',
          date: dateLabel,
          workflowStatus,
          packageStatusHref: `/client/events/${encodeURIComponent(ev.event_id)}/waiting`,
        });
      })
      .catch(() => {
        // Leave sidebar hidden if no active event can be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch('/api/client/notifications')
      .then(async (res) => {
        const result = await res.json();
        if (!res.ok || !result?.success) {
          throw new Error(
            result?.error?.message ?? 'Could not load notifications. Please sign in and try again.'
          );
        }
        if (cancelled) return;
        const rows: ApiNotificationRow[] = Array.isArray(result.data?.notifications)
          ? result.data.notifications
          : [];
        const mapped: NotificationItem[] = rows.map((row) => {
          const { type, category } = mapNotificationType(row.notification_type);
          return {
            id: row.notification_id,
            title: row.title,
            description: row.message,
            timestamp: new Date(row.created_at).toLocaleString(),
            isRead: row.is_read,
            type,
            category,
            link: category === 'message' ? '/client/messages' : '/client/events',
          };
        });
        setNotifications(mapped);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Network error loading notifications.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const filteredNotifications = useMemo(() => {
    if (activeTab === 'all') return notifications;
    return notifications.filter((n) => n.category === activeTab);
  }, [notifications, activeTab]);

  const hasUnread = useMemo(() => {
    return notifications.some((n) => !n.isRead);
  }, [notifications]);

  const counts = useMemo(() => {
    return {
      all: notifications.length,
      package: notifications.filter((n) => n.category === 'package').length,
      payment: notifications.filter((n) => n.category === 'payment').length,
      message: notifications.filter((n) => n.category === 'message').length,
    };
  }, [notifications]);

  const handleMarkAllAsRead = async () => {
    setErrorMessage(null);
    try {
      const res = await fetch('/api/client/notifications/read-all', {
        method: 'PATCH',
      });
      const result = await res.json();
      if (!res.ok || !result?.success) {
        setErrorMessage(result?.error?.message ?? 'Could not mark notifications as read.');
        return;
      }
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    } catch {
      setErrorMessage('Network error while marking notifications as read.');
    }
  };

  const handleToggleRead = async (id: string) => {
    const target = notifications.find((item) => item.id === id);
    if (!target || target.isRead) return;
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/client/notifications/${encodeURIComponent(id)}/read`,
        { method: 'PATCH' }
      );
      const result = await res.json();
      if (!res.ok || !result?.success) {
        setErrorMessage(result?.error?.message ?? 'Could not update notification.');
        return;
      }
      setNotifications((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item))
      );
    } catch {
      setErrorMessage('Network error while updating notification.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Page Header */}
        <NotificationHeader
          title="Notifications"
          onMarkAllAsRead={handleMarkAllAsRead}
          hasUnread={hasUnread}
        />

        {/* Filter Tabs */}
        <NotificationTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={counts}
        />

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {/* Main Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pt-1">
          {/* Left Column: Notification Item List */}
          <div className={activeEvent ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <div className="rounded-xl border border-gray-200/80 bg-white shadow-xs overflow-hidden divide-y divide-gray-100">
              {isLoading ? (
                <div className="py-12 px-6 text-center text-sm text-[var(--ink-muted)]">
                  Loading notifications…
                </div>
              ) : filteredNotifications.length > 0 ? (
                filteredNotifications.map((notif) => (
                  <NotificationItemCard
                    key={notif.id}
                    notification={notif}
                    onToggleRead={handleToggleRead}
                  />
                ))
              ) : (
                <div className="py-12 px-6 text-center text-sm text-[var(--ink-muted)]">
                  No notifications in this category.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Real Event Summary Sidebar (hidden when no active event) */}
          {activeEvent && (
            <div className="lg:col-span-4 lg:sticky lg:top-6">
              <NotificationEventSidebar event={activeEvent} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
