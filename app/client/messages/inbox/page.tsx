'use client';

import React, { useEffect, useState, useMemo } from 'react';
import {
  InboxHeader,
  InboxTabs,
  InboxList,
  InboxItem,
  InboxFilter,
} from '@/components/client/messages';

interface ApiConversationItem {
  id: string;
  name: string;
  roleOrCategory: string;
  avatarSrc: string | null;
  category: 'vendor' | 'team' | 'client';
  lastMessage: string;
  lastMessageAt: string;
  unreadCount: number;
}

export default function MessagesInboxPage() {
  const [items, setItems] = useState<InboxItem[]>([]);
  const [activeTab, setActiveTab] = useState<InboxFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);

    fetch('/api/client/messages/conversations')
      .then(async (res) => {
        const result = await res.json();
        if (!res.ok || !result?.success) {
          throw new Error(
            result?.error?.message ?? 'Could not load conversations. Please sign in and try again.'
          );
        }
        if (cancelled) return;
        const rows: ApiConversationItem[] = Array.isArray(result.data?.conversations)
          ? result.data.conversations
          : [];
        const mapped: InboxItem[] = rows.map((row) => ({
          id: row.id,
          name: row.name,
          roleOrCategory: row.roleOrCategory,
          avatarSrc: row.avatarSrc ?? '/images/profile-pic.jpg',
          lastMessage: row.lastMessage,
          timestamp: new Date(row.lastMessageAt).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          }),
          unreadCount: row.unreadCount || undefined,
          category: row.category === 'team' ? 'team' : 'vendor',
          href: `/client/messages?conversation=${encodeURIComponent(row.id)}`,
        }));
        setItems(mapped);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Network error loading conversations.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const unreadTotal = useMemo(() => {
    return items.reduce((acc, curr) => acc + (curr.unreadCount || 0), 0);
  }, [items]);

  const filteredItems = useMemo(() => {
    switch (activeTab) {
      case 'vendors':
        return items.filter((item) => item.category === 'vendor');
      case 'team':
        return items.filter((item) => item.category === 'team');
      case 'unread':
        return items.filter((item) => (item.unreadCount || 0) > 0);
      case 'all':
      default:
        return items;
    }
  }, [items, activeTab]);

  return (
    <div className="min-h-screen bg-[var(--background)] py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <InboxHeader
          title="Messages"
          subtitle="Vendors in your packages and the EventHub team (staff and Event Manager)."
        />

        <InboxTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          unreadCount={unreadTotal}
        />

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {isLoading ? (
          <div className="rounded-xl border border-gray-200/80 bg-white p-10 text-center text-sm text-[var(--ink-muted)] shadow-xs">
            Loading conversations…
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-gray-200/80 bg-white p-10 text-center text-sm text-[var(--ink-muted)] shadow-xs">
            No conversations yet.
          </div>
        ) : (
          <InboxList items={filteredItems} />
        )}
      </div>
    </div>
  );
}
