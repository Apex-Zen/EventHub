'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ConversationItem } from '@/components/client/messages/types';

interface ConversationListProps {
  conversations: ConversationItem[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export default function ConversationList({
  conversations,
  selectedId,
  onSelect,
}: ConversationListProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = conversations.filter((c) =>
    c.vendorName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-white border-r border-gray-200/80">
      {/* Header with Back Button + Search Bar */}
      <div className="p-4 border-b border-gray-100 flex items-center gap-2.5">
        <Link
          href="/client/messages/inbox"
          aria-label="Back to inbox"
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-[var(--color-primary)] shadow-xs transition-colors hover:bg-gray-50 hover:border-[var(--color-primary)]/40 focus:outline-none no-underline"
        >
          <svg
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M15 19l-7-7 7-7"
            />
          </svg>
        </Link>

        <div className="relative flex-1">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <circle cx="11" cy="11" r="8" strokeWidth={2} />
            <path strokeLinecap="round" strokeWidth={2} d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search vendors"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 text-sm text-[var(--color-ink)] placeholder-gray-400 focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)] transition-all"
          />
        </div>
      </div>

      {/* Conversation Items List */}
      <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
        {filtered.map((item) => {
          const isSelected = item.id === selectedId;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-3.5 text-left transition-colors ${
                isSelected
                  ? 'border-l-4 border-[var(--color-primary)] bg-[var(--color-primary-tint)]'
                  : 'border-l-4 border-transparent hover:bg-gray-50'
              }`}
            >
              {/* Vendor Avatar */}
              <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-gray-200 border border-gray-100">
                <img
                  src={item.avatarSrc}
                  alt={item.vendorName}
                  className="h-full w-full object-cover"
                />
              </div>

              {/* Conversation Meta */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <h4 className="text-sm font-semibold text-[var(--color-ink)] truncate">
                    {item.vendorName}
                  </h4>
                  <span className="text-[11px] text-[var(--ink-muted)] flex-shrink-0">
                    {item.lastMessageTime}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-muted)] truncate leading-relaxed">
                  {item.lastMessage}
                </p>
              </div>
            </button>
          );
        })}

        {filtered.length === 0 && (
          <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
            No conversations found.
          </div>
        )}
      </div>
    </div>
  );
}

