'use client';

import { createBrowserStore, isPhotoUrl, isRecord, isText } from '../browser-store';

import React, { useEffect, useRef, useState } from 'react';

type ChatMessage = { id: string; from: 'them' | 'me'; text: string; time: string };
type Chat = {
  id: string;
  name: string;
  subtitle?: string;
  kind: 'client' | 'team';
  avatar: string;
  preview: string;
  unread: number;
  timeLabel: string;
  messages: ChatMessage[];
};

const initialChats: Chat[] = [
  {
    id: 'nadeesha-perera',
    name: 'Demo client 1',
    subtitle: 'Perera–Silva wedding',
    kind: 'client',
    avatar: '/vendor-images/portfolioimg1.jpg',
    preview: 'Can we visit the venue on the 5th?',
    unread: 2,
    timeLabel: 'Today',
    messages: [
      { id: 'nadeesha-1', from: 'them', text: 'We are planning the Perera–Silva wedding and would like to visit the venue.', time: '9:40 am' },
      { id: 'nadeesha-2', from: 'me', text: 'Of course. I can arrange a visit before the event details are finalized.', time: '10:03 am' },
      { id: 'nadeesha-3', from: 'them', text: 'Can we visit the venue on the 5th?', time: '10:12 am' },
    ],
  },
  {
    id: 'shehan-event-manager',
    name: 'Demo Event Manager',
    kind: 'team',
    avatar: '/vendor-images/portfolioimg2.jpg',
    preview: 'Please confirm your call time for 12 Dec.',
    unread: 1,
    timeLabel: 'Mon',
    messages: [
      { id: 'shehan-1', from: 'them', text: 'We are putting together the photography schedule for the 12 Dec wedding.', time: '2:15 pm' },
      { id: 'shehan-2', from: 'me', text: 'Thanks. I will coordinate the team around the confirmed coverage window.', time: '2:28 pm' },
      { id: 'shehan-3', from: 'them', text: 'Please confirm your call time for 12 Dec.', time: '2:41 pm' },
    ],
  },
  {
    id: 'dinuka-wickrama',
    name: 'Demo client 2',
    subtitle: 'Wickrama birthday',
    kind: 'client',
    avatar: '/vendor-images/portfolioimg3.jpg',
    preview: 'Thanks, photos look great!',
    unread: 0,
    timeLabel: 'Sat',
    messages: [
      { id: 'dinuka-1', from: 'them', text: 'Could you send the edited birthday photos when they are ready?', time: '11:06 am' },
      { id: 'dinuka-2', from: 'me', text: 'The edited album is ready and has been shared with you.', time: '11:32 am' },
      { id: 'dinuka-3', from: 'them', text: 'Thanks, photos look great!', time: '11:45 am' },
    ],
  },
  {
    id: 'roshan-fonseka',
    name: 'Demo client 3',
    subtitle: 'Fonseka anniversary',
    kind: 'client',
    avatar: '/vendor-images/portfolioimg4.jpg',
    preview: 'Is the drone add-on available?',
    unread: 0,
    timeLabel: '12 Oct',
    messages: [
      { id: 'roshan-1', from: 'them', text: 'We are planning photography for our anniversary celebration.', time: '4:16 pm' },
      { id: 'roshan-2', from: 'me', text: 'I can check availability for the drone add-on with the venue.', time: '4:32 pm' },
      { id: 'roshan-3', from: 'them', text: 'Is the drone add-on available?', time: '4:48 pm' },
    ],
  },
];

const chatsStore = createBrowserStore('chats', initialChats, (value): value is Chat[] =>
  Array.isArray(value) && value.every((chat: unknown) => isRecord(chat) &&
    isText(chat.id, 100) && isText(chat.name, 120) && isPhotoUrl(chat.avatar) &&
    (chat.subtitle === undefined || isText(chat.subtitle, 160)) &&
    (chat.kind === 'client' || chat.kind === 'team') && isText(chat.preview, 2000) &&
    typeof chat.unread === 'number' && Number.isSafeInteger(chat.unread) && chat.unread >= 0 &&
    isText(chat.timeLabel, 80) && Array.isArray(chat.messages) &&
    chat.messages.every((message: unknown) => isRecord(message) && isText(message.id, 100) &&
      (message.from === 'me' || message.from === 'them') && isText(message.text, 2000) && isText(message.time, 80))),
{ memoryOnly: true });

export default function VendorChat() {
  const chats = chatsStore.useValue();
  const [saveError, setSaveError] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'clients' | 'team' | 'unread'>('all');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [searchText, setSearchText] = useState('');
  const messageListRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const openedFromListRef = useRef(false);

  function openChat(chatId: string) {
    if (chatId !== activeChatId) {
      setDraft('');
    }
    setActiveChatId(chatId);
    chatsStore.set((current) =>
      current.map((chat) => (chat.id === chatId ? { ...chat, unread: 0 } : chat)),
    );
  }

  function closeConversation() {
    if (openedFromListRef.current) {
      window.history.back();
      openedFromListRef.current = false;
    } else {
      window.history.replaceState(null, '', window.location.pathname);
      setActiveChatId(null);
    }
  }

  useEffect(() => {
    const applyHash = () => {
      const chatId = window.location.hash.replace(/^#/, '');
      if (initialChats.some((chat) => chat.id === chatId)) {
        setDraft('');
        setActiveChatId(chatId);
        chatsStore.set((current) =>
          current.map((chat) => (chat.id === chatId ? { ...chat, unread: 0 } : chat)),
        );
      } else {
        setActiveChatId(null);
      }
    };

    queueMicrotask(applyHash);
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, []);

  function handleSend() {
    const text = draft.trim();
    if (!text || !activeChatId) {
      return;
    }

    const message: ChatMessage = {
      id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      from: 'me',
      text,
      time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
    const saved = chatsStore.set((current) =>
      current.map((chat) =>
        chat.id === activeChatId
          ? { ...chat, preview: text, messages: [...chat.messages, message] }
          : chat,
      ),
    );
    if (!saved) {
      setSaveError('Browser storage is unavailable or full.');
      return;
    }
    setSaveError('');
    setDraft('');
    composerInputRef.current?.focus();
  }

  const unreadCount = chats.filter((chat) => chat.unread > 0).length;
  const searchTerm = searchText.trim().toLowerCase();
  const filteredChats = chats.filter((chat) => {
    const matchesTab =
      activeTab === 'all' ||
      (activeTab === 'clients' && chat.kind === 'client') ||
      (activeTab === 'team' && chat.kind === 'team') ||
      (activeTab === 'unread' && chat.unread > 0);
    const matchesSearch =
      !searchTerm ||
      [chat.name, chat.subtitle ?? '', chat.preview].some((value) =>
        value.toLowerCase().includes(searchTerm),
      );

    return matchesTab && matchesSearch;
  });
  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;
  const activeMessageCount = activeChat?.messages.length ?? 0;

  useEffect(() => {
    const messageList = messageListRef.current;
    if (messageList) {
      messageList.scrollTop = messageList.scrollHeight;
    }
  }, [activeChatId, activeMessageCount]);

  useEffect(() => {
    if (activeChatId) {
      composerInputRef.current?.focus();
    }
  }, [activeChatId]);

  useEffect(() => {
    if (!activeChatId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (openedFromListRef.current) {
          window.history.back();
          openedFromListRef.current = false;
        } else {
          window.history.replaceState(null, '', window.location.pathname);
          setActiveChatId(null);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeChatId]);

  const chatList = (
    <div className="bg-white rounded-sm border border-line shadow-sm overflow-hidden divide-y divide-line">
      {filteredChats.length === 0 && (
        <p className="p-8 text-sm text-ink-600 text-center">
          {searchTerm ? 'No conversations match your search.' : 'No conversations here.'}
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
            openChat(chat.id);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openedFromListRef.current = true;
              window.location.hash = chat.id;
              openChat(chat.id);
            }
          }}
          className={`p-4 flex items-center justify-between hover:bg-green-50/30 transition-colors cursor-pointer ${activeChatId === chat.id ? 'bg-green-50' : ''} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600`}
        >
          <div className="flex items-center space-x-4 min-w-0">
            <div className="w-10 h-10 rounded-full bg-gray-200 overflow-hidden flex-shrink-0">
              <img src={chat.avatar} alt={chat.name.replace(' · Event Manager', '')} className="w-full h-full object-cover" />
            </div>
            <div className="min-w-0">
              <h2 className={chat.unread > 0 ? 'text-sm font-bold text-ink-900' : 'text-sm font-medium text-ink-900'}>{chat.name}</h2>
              <p className={chat.unread > 0 ? 'text-xs text-ink-600' : 'text-xs text-ink-500'}>
                {chat.subtitle ? `${chat.subtitle} · ${chat.preview}` : chat.preview}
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

  if (activeChat) {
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
              <img src={activeChat.avatar} alt={activeChat.name.replace(' · Event Manager', '')} className="w-full h-full object-cover" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-sm font-bold text-ink-900 break-words">{activeChat.name}</h2>
              {activeChat.subtitle && (
                <p className="text-xs text-ink-600">{activeChat.subtitle}</p>
              )}
            </div>
          </div>
          <div ref={messageListRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-gray-50" role="log" aria-live="polite">
            {activeChat.messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.from === 'me' ? 'justify-end' : 'justify-start'}`}
              >
                <div className="max-w-[85%] sm:max-w-[70%]">
                  <div
                    className={
                      message.from === 'me'
                        ? 'bg-green-600 text-white rounded-2xl rounded-br-sm px-4 py-2 text-sm break-words'
                        : 'bg-white text-ink-900 border border-line rounded-2xl rounded-bl-sm px-4 py-2 text-sm break-words'
                    }
                  >
                    {message.text}
                  </div>
                  <p
                    className={`text-[10px] text-ink-400 mt-1 ${message.from === 'me' ? 'text-right' : 'text-left'}`}
                  >
                    {message.time}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="border-t border-line p-2 sm:p-4 flex flex-wrap items-end gap-2 sm:gap-3 flex-shrink-0 bg-white">
            <textarea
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
              disabled={!draft.trim()}
              className="shrink-0 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-full px-4 sm:px-5 py-2.5 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600"
            >
              Save demo message
            </button>
            {saveError && <p role="alert" className="basis-full text-sm text-red-700">{saveError}</p>}
          </div>
        </div>
      </div>
    );
  }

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