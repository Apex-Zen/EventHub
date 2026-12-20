'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type Channel = 'Client channel' | 'Vendor channel' | 'Staff only';

interface ChatMessage {
  id: number;
  sender: string;
  time: string;
  text: string;
  isMine?: boolean;
}

interface ChatEvent {
  id: string;
  name: string;
  vendorNames: string[];
  preview: string;
  unread: number;
  messages: Record<Channel, ChatMessage[]>;
}

const initialEvents: ChatEvent[] = [
  {
    id: 'perera-silva',
    name: 'Perera–Silva wedding',
    vendorNames: ['Petal & Frame Decor', 'Lens & Light Studio', 'Ceylon Spice Caterers'],
    preview: 'Dilini: Decor truck is 10 min away',
    unread: 3,
    messages: {
      'Client channel': [
        { id: 1, sender: 'Anjali Perera', time: '3:39 pm', text: 'Can you confirm the reception setup is on schedule?' },
        { id: 2, sender: 'You', time: '3:41 pm', text: 'Yes, the venue team is checking the final details now.', isMine: true },
      ],
      'Vendor channel': [
        { id: 3, sender: 'Dilini R. · Staff', time: '3:42 pm', text: 'Decor truck is 10 min away. Hall setup can start at 4.00 pm.' },
        { id: 4, sender: 'Petal & Frame Decor', time: '3:44 pm', text: 'Sorry for the delay. Crew of 6, we will finish by 5.30 pm.' },
        { id: 5, sender: 'You', time: '3:45 pm', text: 'Thanks. Stage 2 is on hold until you check in at the venue.', isMine: true },
        { id: 6, sender: 'Lens & Light Studio', time: '3:50 pm', text: 'Noted. We will shoot the bride’s prep first.' },
      ],
      'Staff only': [
        { id: 7, sender: 'You', time: '3:30 pm', text: 'Keep an eye on the decor arrival; release stage 2 after vendor check-in.', isMine: true },
      ],
    },
  },
  {
    id: 'fonseka',
    name: 'Fonseka anniversary',
    vendorNames: ['SoundWave LK', 'Silver Spoon Catering'],
    preview: 'Roshan: Can we add 20 guests?',
    unread: 0,
    messages: {
      'Client channel': [{ id: 8, sender: 'Roshan Fonseka', time: '2:12 pm', text: 'Can we add 20 guests to the dinner list?' }],
      'Vendor channel': [{ id: 9, sender: 'Ceylon Spice Caterers', time: '1:55 pm', text: 'The updated menu is ready for your approval.' }],
      'Staff only': [],
    },
  },
  {
    id: 'galle-jazz',
    name: 'Galle Fort Jazz Night',
    vendorNames: ['Gate 2 Lead'],
    preview: 'Tharindu: Gate 2 queue cleared',
    unread: 0,
    messages: {
      'Client channel': [],
      'Vendor channel': [{ id: 10, sender: 'Tharindu · Gate team', time: '8:14 pm', text: 'Gate 2 queue cleared. Scanning is moving smoothly.' }],
      'Staff only': [],
    },
  },
  {
    id: 'wickrama',
    name: 'Wickrama birthday',
    vendorNames: [],
    preview: 'You: Final payout released',
    unread: 0,
    messages: {
      'Client channel': [{ id: 11, sender: 'You', time: 'Yesterday', text: 'Final payout released. Thanks for celebrating with us.', isMine: true }],
      'Vendor channel': [],
      'Staff only': [],
    },
  },
];

const channels: Channel[] = ['Client channel', 'Vendor channel', 'Staff only'];

export default function ChatsPage() {
  const [events, setEvents] = useState(initialEvents);
  const [activeEventId, setActiveEventId] = useState(initialEvents[0].id);
  const [channel, setChannel] = useState<Channel>('Vendor channel');
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const vendor = new URLSearchParams(window.location.search).get('vendor')?.trim().toLowerCase();
      if (!vendor) return;
      const match = initialEvents.find((event) =>
        event.vendorNames.some((name) => name.toLowerCase() === vendor) ||
        event.messages['Vendor channel'].some((message) => message.sender.toLowerCase().includes(vendor))
      );
      if (match) {
        setActiveEventId(match.id);
        setChannel('Vendor channel');
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const activeEvent = events.find((event) => event.id === activeEventId);
  const messages = activeEvent?.messages[channel] ?? [];

  const sendMessage = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !activeEvent) return;

    setEvents((current) =>
      current.map((item) =>
        item.id === activeEvent.id
          ? {
              ...item,
              preview: `You: ${text}`,
              messages: {
                ...item.messages,
                [channel]: [
                  ...item.messages[channel],
                  {
                    id: Date.now(),
                    sender: 'You',
                    time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                    text,
                    isMine: true,
                  },
                ],
              },
            }
          : item
      )
    );
    setDraft('');
  };

  return (
    <WorkspacePageLayout
      title="Chat"
      description="One conversation per event. Separate channels for the client and for vendors."
    >
      <section
        aria-label="Event conversations"
        className="grid min-h-[420px] gap-4 lg:grid-cols-[270px_minmax(0,1fr)]"
      >
        <aside className="h-fit rounded-md border border-slate-100 bg-white p-4 shadow-sm">
          <div className="divide-y divide-slate-100">
            {events.map((event) => (
              <button
                aria-pressed={activeEventId === event.id}
                className={`flex w-full items-center justify-between gap-3 py-3.5 text-left transition first:pt-1 last:pb-1 ${
                  activeEventId === event.id
                    ? 'rounded-md border-l-2 border-emerald-700 bg-emerald-50 px-3 text-emerald-900'
                    : 'px-2 text-slate-800 hover:bg-slate-50'
                }`}
                key={event.id}
                onClick={() => setActiveEventId(event.id)}
                type="button"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{event.name}</span>
                  <span className="mt-1 block truncate text-xs text-slate-400">{event.preview}</span>
                </span>
                {event.unread > 0 && (
                  <span aria-label={`${event.unread} unread messages`} className="flex h-6 min-w-6 items-center justify-center rounded-full bg-emerald-50 px-2 text-xs font-semibold text-emerald-700">
                    {event.unread}
                  </span>
                )}
              </button>
            ))}
          </div>
        </aside>

        <div className="flex min-h-[420px] flex-col rounded-md border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          {activeEvent ? (
            <>
              <header className="border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold text-slate-900">{activeEvent.name}</h2>
                  <Link className="text-sm font-medium text-emerald-700 hover:text-emerald-800" href="/admin/dashboard">
                    Event details
                  </Link>
                </div>
                <div aria-label="Conversation channel" className="mt-3 flex gap-6 overflow-x-auto">
                  {channels.map((item) => (
                    <button
                      aria-pressed={channel === item}
                      className={`border-b-2 px-0.5 pb-2 text-sm transition ${
                        channel === item
                          ? 'border-emerald-600 font-medium text-emerald-700'
                          : 'border-transparent text-slate-500 hover:text-emerald-700'
                      }`}
                      key={item}
                      onClick={() => setChannel(item)}
                      type="button"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </header>
              <div aria-live="polite" className="flex-1 space-y-3 overflow-y-auto py-4">
                {messages.map((message) => (
                  <div className={`flex ${message.isMine ? 'justify-end' : 'justify-start'}`} key={message.id}>
                    <article className={`max-w-[88%] rounded-md border px-3 py-2.5 ${
                      message.isMine ? 'border-emerald-100 bg-emerald-50' : 'border-slate-100 bg-white'
                    }`}>
                      <p className="text-xs text-slate-400">{message.sender} · {message.time}</p>
                      <p className="mt-1 text-sm leading-5 text-slate-600">{message.text}</p>
                    </article>
                  </div>
                ))}
                {messages.length === 0 && <p className="py-12 text-center text-sm text-slate-400">No messages in this channel yet.</p>}
              </div>
              <form className="border-t border-slate-100 pt-3" onSubmit={sendMessage}>
                <label className="mb-2 block text-sm font-medium text-slate-800" htmlFor="chat-draft">
                  {channel === 'Vendor channel' ? 'Message to all vendors' : `Message · ${channel}`}
                </label>
                <div className="flex gap-2">
                  <input
                    className="min-w-0 flex-1 border border-slate-200 px-3 py-2.5 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                    id="chat-draft"
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Type a message"
                    value={draft}
                  />
                  <button
                    className="bg-emerald-700 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={!draft.trim()}
                    type="submit"
                  >
                    Send
                  </button>
                </div>
              </form>
            </>
          ) : (
            <p className="m-auto text-sm text-slate-500">Select an event to view its conversation.</p>
          )}
        </div>
      </section>
    </WorkspacePageLayout>
  );
}
