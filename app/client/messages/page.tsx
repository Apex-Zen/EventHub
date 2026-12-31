'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ConversationList,
  ChatWindow,
  ConversationItem,
} from '@/components/client/messages';

interface ApiConversationSummary {
  id: string;
  participantUserId: string | null;
  vendorId?: string | null;
  name: string;
  roleOrCategory: string;
  avatarSrc: string | null;
  category: 'vendor' | 'team' | 'client';
  lastMessage: string;
  lastMessageAt: string;
}

interface ApiMessage {
  id: string;
  sender: 'user' | 'vendor';
  text: string;
  timestamp: string;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function ClientMessagesContent() {
  const searchParams = useSearchParams();
  const requestedConvId = searchParams.get('conversation');
  const requestedVendorId = searchParams.get('vendorId');

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [isLoadingConvs, setIsLoadingConvs] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingConvs(true);
    setErrorMessage(null);

    const load = async () => {
      let targetConvId = requestedConvId;

      if (!targetConvId && requestedVendorId) {
        const createRes = await fetch('/api/client/messages/conversations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ vendorId: requestedVendorId }),
        });
        const createResult = await createRes.json().catch(() => null);
        if (!createRes.ok || !createResult?.success) {
          throw new Error(
            createResult?.error?.message ?? 'Could not start conversation with this vendor.'
          );
        }
        targetConvId = createResult.data?.conversationId ?? null;
      }

      const res = await fetch('/api/client/messages/conversations');
      const result = await res.json();
      if (!res.ok || !result?.success) {
        throw new Error(
          result?.error?.message ?? 'Could not load conversations. Please sign in and try again.'
        );
      }
      if (cancelled) return;
      const rows: ApiConversationSummary[] = Array.isArray(result.data?.conversations)
        ? result.data.conversations
        : [];
      const mapped: ConversationItem[] = rows.map((row) => ({
        id: row.id,
        vendorId: row.vendorId ?? row.participantUserId ?? row.id,
        vendorName: row.name,
        category: row.roleOrCategory,
        statusNote: row.category === 'vendor' ? 'Vendor' : row.category === 'team' ? 'EventHub' : 'Client',
        avatarSrc: row.avatarSrc ?? '/images/profile-pic.jpg',
        lastMessage: row.lastMessage,
        lastMessageTime: formatTime(row.lastMessageAt),
        packageDetails: {
          title: 'No linked package',
          imageSrc: '/images/private-event.jpg',
          imageAlt: 'EventHub conversation',
          price: '—',
          date: '—',
          status: 'Accepted',
          noticeText:
            'Chat does not change a package or create a booking. Changes go through a new package request.',
        },
        messages: [],
      }));
      setConversations(mapped);
      if (mapped.length > 0) {
        const matched = targetConvId
          ? mapped.find((c) => c.id === targetConvId)
          : null;
        setActiveId(matched ? matched.id : mapped[0].id);
      }
    };

    load()
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Network error loading conversations.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingConvs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [requestedConvId, requestedVendorId]);

  // Load real messages when active conversation changes
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    fetch(`/api/client/messages/conversations/${encodeURIComponent(activeId)}`)
      .then(async (res) => {
        const result = await res.json();
        if (!res.ok || !result?.success || cancelled) return;
        const msgs: ApiMessage[] = Array.isArray(result.data?.messages)
          ? result.data.messages
          : [];
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeId
              ? {
                  ...c,
                  messages: msgs.map((m) => ({
                    id: m.id,
                    sender: m.sender,
                    text: m.text,
                    timestamp: formatTime(m.timestamp),
                  })),
                }
              : c,
          ),
        );
      })
      .catch(() => {
        // Keep UI responsive; errors surface on send.
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  const handleSendMessage = async (conversationId: string, text: string) => {
    const targetId = conversationId || activeId;
    if (!targetId || !text.trim()) return;
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/client/messages/conversations/${encodeURIComponent(targetId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message_text: text.trim() }),
        },
      );
      const result = await res.json();
      if (!res.ok || !result?.success) {
        setErrorMessage(result?.error?.message ?? 'Could not send message.');
        return;
      }
      const created: ApiMessage | undefined = result.data?.message;
      if (!created) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetId
            ? {
                ...c,
                lastMessage: created.text,
                lastMessageTime: formatTime(created.timestamp),
                messages: [
                  ...c.messages,
                  {
                    id: created.id,
                    sender: 'user',
                    text: created.text,
                    timestamp: formatTime(created.timestamp),
                  },
                ],
              }
            : c,
        ),
      );
    } catch {
      setErrorMessage('Network error while sending message.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {isLoadingConvs ? (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-[var(--ink-muted)]">
            Loading messages…
          </div>
        ) : conversations.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-[var(--ink-muted)]">
            No conversations yet. Start a conversation from a vendor or booking page.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <ConversationList
                conversations={conversations}
                selectedId={activeId}
                onSelect={setActiveId}
              />
            </div>

            <div className="lg:col-span-8">
              {activeConversation ? (
                <ChatWindow
                  conversation={activeConversation}
                  onSendMessage={handleSendMessage}
                />
              ) : (
                <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-sm text-[var(--ink-muted)]">
                  Select a conversation to start messaging.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ClientMessagesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[var(--background)] p-8 text-sm text-[var(--ink-muted)]">
          Loading messages…
        </div>
      }
    >
      <ClientMessagesContent />
    </Suspense>
  );
}
