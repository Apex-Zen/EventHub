'use client';

import { CHAT_PAGE_SIZE, MAX_MESSAGE_LENGTH } from '@/lib/vendor-limits';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, Message } from '@/app/api/vendor/chat/validation';
import { profileStore, useVendorProfile } from '../profile/store';
import { chatApi, chatView, displayedIds, filterChats, formatTime, mergeMessages, poll, sendOnce,
  type Chat, type Tab } from './client';

function Avatar({ name }: { name: string }) {
  return <span aria-hidden className="grid h-full place-items-center text-sm text-ink-600">
    {name.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}
  </span>;
}

function Retry({ text, retry }: { text: string; retry: () => void }) {
  return <p role="alert" className="p-4 text-sm text-ink-600">{text}
    <button type="button" onClick={retry} className="ml-2 text-green-600 hover:underline">Retry</button>
  </p>;
}

export default function VendorChat() {
  const { session, profile, error } = useVendorProfile();
  if (!profile) return error ? <Retry text={error} retry={profileStore.load} /> : <p role="status">Loading chats…</p>;
  return <Session key={session + ':' + profile.vendorId} vendorId={profile.vendorId} />;
}

function Session({ vendorId }: { vendorId: string }) {
  const [expired, setExpired] = useState(false);
  const api = useMemo(() => chatApi(vendorId, () => setExpired(true)), [vendorId]);
  const [rows, setRows] = useState<Chat[]>();
  const [error, setError] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [activeChatId, setActiveChatId] = useState('');
  const [searchText, setSearchText] = useState('');
  const openedFromListRef = useRef(false);
  const listPoll = useRef<ReturnType<typeof poll> | null>(null);
  const refresh = useCallback(() => { void listPoll.current?.refresh(); }, []);

  useEffect(() => {
    if (expired) return;
    const list = poll(async signal => {
      try {
        const result = await api<{ conversations: Conversation[] }>(signal);
        if (signal.aborted) return;
        setRows(result.conversations.map(chatView));
        setError(false);
      } catch {
        if (!signal.aborted) setError(true);
      }
    });
    listPoll.current = list;
    return list.stop;
  }, [api, expired]);

  function closeConversation() {
    if (openedFromListRef.current) {
      window.history.back();
      openedFromListRef.current = false;
    } else {
      window.history.replaceState(null, '', window.location.pathname);
      setActiveChatId('');
    }
  }

  useEffect(() => {
    const applyHash = () => setActiveChatId(window.location.hash.slice(1));
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && window.location.hash) closeConversation();
    };
    queueMicrotask(applyHash);
    window.addEventListener('hashchange', applyHash);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('hashchange', applyHash);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  if (expired) return <Retry text="Chat access changed." retry={() => window.location.reload()} />;
  const chats = rows ?? [];
  const unreadCount = chats.filter(chat => chat.unread > 0).length;
  const filteredChats = filterChats(chats, activeTab, searchText);
  const activeChat = chats.find(chat => chat.id === activeChatId);
  if (activeChat) return <Thread key={activeChat.id} activeChat={activeChat} api={api}
    refresh={refresh} closeConversation={closeConversation} />;

  const chatList = (
    <div className="bg-white rounded-sm border border-line shadow-sm overflow-hidden divide-y divide-line">
      {error && <Retry text="Could not load chats." retry={refresh} />}
      {!rows && !error && <p className="p-8 text-center text-sm" role="status">Loading chats…</p>}
      {rows && !error && filteredChats.length === 0 && (
        <p className="p-8 text-sm text-ink-600 text-center">
          {searchText.trim() ? 'No conversations match your search.' : 'No conversations here.'}
        </p>
      )}
      {filteredChats.map((chat) => (
        <div
          key={chat.id}
          role="button"
          tabIndex={0}
          onClick={() => {
            openedFromListRef.current = true;
            window.location.hash = chat.id;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openedFromListRef.current = true;
              window.location.hash = chat.id;
            }
          }}
          className={`p-4 flex items-center justify-between hover:bg-green-50/30 transition-colors cursor-pointer ${activeChatId === chat.id ? 'bg-green-50' : ''} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          <div className="flex items-center space-x-4 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gray-200 overflow-hidden flex-shrink-0">
              <Avatar name={chat.name} />
            </div>
            <div className="min-w-0">
              <h2 className={chat.unread > 0 ? 'text-sm font-bold text-ink-900' : 'text-sm font-medium text-ink-900'}>{chat.name}</h2>
              <p className={chat.unread > 0 ? 'text-xs text-ink-600' : 'text-xs text-ink-500'}>
                {chat.preview}
              </p>
            </div>
          </div>
          <div className="shrink-0">
            {chat.unread > 0 ? (
              <span className="px-2.5 py-1 bg-green-100 text-green-800 rounded-full text-[10px] font-bold">
                {chat.unread} new
              </span>
            ) : (
              <span className="text-xs text-ink-400 font-medium">{chat.timeLabel}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page min-w-0">

      {/* Top Header Section */}
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Chat</h1>
        <p className="text-sm text-ink-600">Clients who sent you a package request, plus the EventHub team.</p>
      </div>

      {/* Filter Tabs */}
      <div role="tablist" className="flex items-center space-x-4 sm:space-x-6 border-b border-line pb-3 mb-6 text-sm">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'all'}
          onClick={() => setActiveTab('all')}
          className={`${activeTab === 'all' ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600' : 'text-ink-600 hover:text-ink-900 font-medium transition-colors'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          All
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'clients'}
          onClick={() => setActiveTab('clients')}
          className={`${activeTab === 'clients' ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600' : 'text-ink-600 hover:text-ink-900 font-medium transition-colors'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          Clients
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'team'}
          onClick={() => setActiveTab('team')}
          className={`${activeTab === 'team' ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600' : 'text-ink-600 hover:text-ink-900 font-medium transition-colors'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          EventHub team
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'unread'}
          onClick={() => setActiveTab('unread')}
          className={`${activeTab === 'unread' ? 'font-semibold text-green-600 pb-3 -mb-3 border-b-2 border-green-600' : 'text-ink-600 hover:text-ink-900 font-medium transition-colors'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      <input
        type="search"
        value={searchText}
        onChange={(event) => setSearchText(event.currentTarget.value)}
        placeholder="Search conversations"
        aria-label="Search conversations"
        className="w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500 mb-4"
      />

      {chatList}

    </div>
  );
}

function Thread({ activeChat, api, refresh, closeConversation }: {
  activeChat: Chat; api: ReturnType<typeof chatApi>; refresh: () => void; closeConversation: () => void;
}) {
  const id = activeChat.id;
  const [messages, setMessages] = useState<Message[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [older, setOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [readError, setReadError] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [saveError, setSaveError] = useState('');
  const lock = useRef(false);
  const messageListRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const historyPoll = useRef<ReturnType<typeof poll> | null>(null);
  const seen = useRef(new Set<string>());
  const scrollBottom = useRef(true);
  const anchor = useRef<number | null>(null);
  const newest = useRef<string | undefined>(undefined);

  const loadMessagePage = useCallback(async (signal: AbortSignal, before?: Message) => {
    const cursor = before ? { before_sent_at: before.sent_at, before_message_id: before.message_id } : {};
    const result = await api<{ messages: Message[] }>(signal, '/' + id + '/messages', cursor);
    return result.messages;
  }, [api, id]);

  useEffect(() => {
    composerInputRef.current?.focus();
    const history = poll(async signal => {
      try {
        let batch = await loadMessagePage(signal);
        const incoming = [...batch];
        // Catch up across a burst larger than one page without skipping the gap.
        const previous = newest.current;
        while (previous && batch.length === CHAT_PAGE_SIZE && !batch.some(row => row.message_id === previous)) {
          batch = await loadMessagePage(signal, batch[batch.length - 1]);
          incoming.push(...batch);
        }
        if (signal.aborted) return;
        if (!previous) setOlder(batch.length === CHAT_PAGE_SIZE);
        newest.current = incoming[0]?.message_id;
        setMessages(current => mergeMessages(current, incoming));
        setLoaded(true);
        setHistoryError(false);
      } catch {
        if (!signal.aborted) setHistoryError(true);
      }
    });
    historyPoll.current = history;
    return history.stop;
  }, [loadMessagePage]);

  async function loadOlder() {
    const signal = historyPoll.current?.signal;
    if (!signal || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const batch = await loadMessagePage(signal, messages[0]);
      if (signal.aborted) return;
      anchor.current = messageListRef.current?.scrollHeight ?? null;
      setMessages(current => mergeMessages(current, batch));
      setOlder(batch.length === CHAT_PAGE_SIZE);
      setHistoryError(false);
    } catch {
      if (!signal.aborted) setHistoryError(true);
    } finally {
      if (!signal.aborted) setLoadingOlder(false);
    }
  }

  useLayoutEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    if (anchor.current !== null) list.scrollTop += list.scrollHeight - anchor.current;
    else if (scrollBottom.current) list.scrollTop = list.scrollHeight;
    anchor.current = null;
  }, [messages]);

  useEffect(() => {
    const root = messageListRef.current;
    const signal = historyPoll.current?.signal;
    if (!root || !signal || readError) return;
    const observer = new IntersectionObserver(async entries => {
      const ids = displayedIds(entries, seen.current, id);
      if (!ids.length || signal.aborted) return;
      ids.forEach(key => seen.current.add(key));
      try {
        await api(signal, '/' + id + '/read', { message_ids: ids });
        if (!signal.aborted) refresh();
      } catch {
        ids.forEach(key => seen.current.delete(key));
        if (!signal.aborted) setReadError(true);
      }
    }, { root });
    function observe() {
      observer.disconnect();
      root?.querySelectorAll('[data-incoming]').forEach(node => observer.observe(node));
    }
    observe();
    window.addEventListener('focus', observe);
    return () => {
      observer.disconnect();
      window.removeEventListener('focus', observe);
    };
  }, [api, id, messages, readError, refresh]);

  function handleSend() {
    const signal = historyPoll.current?.signal;
    const text = draft.trim();
    if (!signal || !text || sending || location.hash !== '#' + id) return;
    if (Array.from(text).length > MAX_MESSAGE_LENGTH) {
      setSaveError(`Messages can contain up to ${MAX_MESSAGE_LENGTH.toLocaleString('en-US')} characters.`);
      return;
    }
    void sendOnce(lock, async () => {
      setSending(true);
      setSaveError('');
      try {
        const result = await api<{ message: Message }>(signal, '/' + id + '/send', { message_text: text });
        if (signal.aborted) return;
        scrollBottom.current = true;
        setMessages(current => mergeMessages(current, [result.message]));
        setDraft('');
        refresh();
      } catch {
        if (!signal.aborted) setSaveError('Send not confirmed. Check the conversation before sending again.');
      } finally {
        if (!signal.aborted) {
          setSending(false);
          composerInputRef.current?.focus();
        }
      }
    });
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page min-w-0">
      <div className="bg-white rounded-sm border border-line shadow-sm flex flex-col h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-7rem)] min-h-0">
        <div className="p-4 border-b border-line flex items-center gap-3 flex-shrink-0">
          <button
            type="button"
            aria-label="Back to chats"
            onClick={closeConversation}
            className="p-2 -ml-2 text-ink-600 hover:text-ink-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600"
          >
            ←
          </button>
          <div className="w-10 h-10 rounded-full bg-gray-200 overflow-hidden flex-shrink-0">
            <Avatar name={activeChat.name} />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-bold text-ink-900 break-words">{activeChat.name}</h2>
          </div>
        </div>
        <div ref={messageListRef} onScroll={({ currentTarget: list }) => {
          scrollBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
        }} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-gray-50" role="log" aria-live="polite">
          {historyError && <Retry text="Could not load messages." retry={() => void historyPoll.current?.refresh()} />}
          {!loaded && !historyError && <p role="status">Loading messages…</p>}
          {loaded && !messages.length && <p className="text-center text-sm text-ink-600">No messages yet.</p>}
          {older && <button type="button" disabled={loadingOlder} onClick={loadOlder}
            className="block mx-auto text-sm text-green-600">{loadingOlder ? 'Loading…' : 'Load older messages'}</button>}
          {messages.map((message) => (
            <div
              key={message.message_id}
              data-incoming={message.is_mine ? undefined : message.message_id}
              className={`flex ${message.is_mine ? 'justify-end' : 'justify-start'}`}
            >
              <div className="max-w-[85%] sm:max-w-[70%]">
                <div
                  className={
                    message.is_mine
                      ? 'bg-green-600 text-white rounded-2xl rounded-br-sm px-4 py-2 text-sm break-words'
                      : 'bg-white text-ink-900 border border-line rounded-2xl rounded-bl-sm px-4 py-2 text-sm break-words'
                  }
                >
                  {!message.is_mine && <span className="block text-xs font-medium">{message.sender_name}</span>}
                  <span className="whitespace-pre-wrap">{message.message_text}</span>
                </div>
                <p
                  className={`text-[10px] text-ink-400 mt-1 ${message.is_mine ? 'text-right' : 'text-left'}`}
                >
                  {formatTime(message.sent_at)}
                </p>
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-line p-2 sm:p-4 flex flex-wrap items-end gap-2 sm:gap-3 flex-shrink-0 bg-white">
          {readError && <Retry text="Could not update unread counts." retry={() => setReadError(false)} />}
          <textarea
            readOnly={sending}
            ref={composerInputRef}
            rows={2}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                handleSend();
              }
            }}
            placeholder="Type a message"
            aria-label="Message"
            className="flex-1 min-w-0 resize-y px-4 py-3 border border-line rounded-xl text-sm focus:outline-none focus:border-green-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={sending || !draft.trim()}
            className="shrink-0 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-full px-4 sm:px-5 py-2.5 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600"
          >
            {sending ? 'Sending…' : 'Send'}
          </button>
          {saveError && <p role="alert" className="basis-full text-sm text-red-700">{saveError}</p>}
        </div>
      </div>
    </div>
  );
}
