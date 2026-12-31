'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { ConversationItem, MessageItem } from '@/components/client/messages/types';

interface ChatWindowProps {
  conversation: ConversationItem;
  onSendMessage?: (conversationId: string, text: string) => void;
}

export default function ChatWindow({ conversation, onSendMessage }: ChatWindowProps) {
  const [inputText, setInputText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [conversation.messages]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    if (onSendMessage) {
      onSendMessage(conversation.id, inputText.trim());
    }
    setInputText('');
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* ── Active Vendor Header ───────────────────────────────── */}
      <div className="flex items-center justify-between px-6 py-3.5 border-b border-gray-200/80">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-full bg-gray-200 border border-gray-100">
            <img
              src={conversation.avatarSrc}
              alt={conversation.vendorName}
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--color-ink)]">
              {conversation.vendorName}
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              {conversation.category} &middot; {conversation.statusNote}
            </p>
          </div>
        </div>

        <Link
          href={`/client/vendors/${conversation.vendorId}`}
          className="inline-flex items-center justify-center rounded-md border border-[var(--color-primary)] bg-white px-5 py-2 text-sm font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary)]/5 no-underline"
        >
          View profile
        </Link>
      </div>

      {/* ── Chat Messages Container ────────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {conversation.messages.length === 0 && (
          <div className="flex justify-center my-6">
            <span className="text-xs text-[var(--ink-muted)] font-medium">
              No messages yet. Say hello to start the conversation.
            </span>
          </div>
        )}

        {conversation.messages.map((msg) => {
          const isUser = msg.sender === 'user';

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              {/* Message Bubble */}
              <div
                className={`max-w-[75%] rounded-md px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'bg-[var(--color-primary-tint)]/60 text-[var(--color-ink)]'
                }`}
              >
                {msg.text}
              </div>

              {/* Timestamp */}
              <span className="text-[11px] text-[var(--ink-muted)] mt-1 px-1">
                {msg.timestamp}
              </span>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* ── Bottom Input Bar ───────────────────────────────────── */}
      <form
        onSubmit={handleSend}
        className="p-4 border-t border-gray-200/80 bg-white flex items-center gap-3"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Write a message..."
          className="flex-1 rounded-md border border-gray-200 px-4 py-2.5 text-sm text-[var(--color-ink)] placeholder-gray-400 focus:outline-none focus:border-[var(--color-primary)] focus:ring-1 focus:ring-[var(--color-primary)] transition-all"
        />
        <button
          type="submit"
          disabled={!inputText.trim()}
          className="inline-flex items-center justify-center rounded-md bg-[var(--color-primary)] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-primary-pressed)] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Send
        </button>
      </form>
    </div>
  );
}

