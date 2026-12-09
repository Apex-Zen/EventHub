'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Info,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  Send,
  Star,
  X,
} from 'lucide-react';
import { Sidebar } from '../../components/navigation/sidebar';
import { managerApi } from '../../services/managerApi';

const CHECK_IN_CODE = '390 412';
const eventNames: Record<string, string> = {
  'perera-silva': 'Perera–Silva wedding',
  'galle-jazz': 'Galle Fort Jazz Night',
  fonseka: 'Fonseka anniversary',
  jayasuriya: 'Jayasuriya homecoming',
  wickrama: 'Wickrama birthday',
};
const eventIds: Record<string, string> = {
  'perera-silva': 'ev-today-01',
  'galle-jazz': 'ev-today-02',
  fonseka: 'ev-today-03',
  jayasuriya: 'ev-today-04',
  wickrama: 'ev-today-05',
};
const incidentNames: Record<string, string> = {
  'inc-01': 'Petal & Frame Decor is 2.5 h late',
  'inc-02': 'Generator noise near the stage',
  'inc-03': 'Gate 2 QR scanner network drop',
};

const vendors = [
  {
    name: 'Lens & Light Studio',
    category: 'Photography',
    status: 'Arrived',
    callTime: '4.30 pm',
    detail: 'Checked in 4.52 pm by GPS, 140 m from venue.',
    initials: '📷',
    phone: 'Not provided',
    email: 'Not provided',
  },
  {
    name: 'Ceylon Spice Caterers',
    category: 'Catering',
    status: 'Arrived',
    callTime: '3.30 pm',
    detail: 'Checked in 3.18 pm with code 390 412 (location off).',
    initials: '🍲',
    phone: 'Not provided',
    email: 'Not provided',
  },
  {
    name: 'Petal & Frame Decor',
    category: 'Decoration',
    status: 'Late',
    callTime: '3.00 pm',
    detail: 'Not checked in, 2 h 12 m after call time. Last location 2.1 km away.',
    initials: '🌸',
    phone: 'Not provided',
    email: 'Not provided',
  },
  {
    name: 'SoundWave LK',
    category: 'Sound and lighting',
    status: 'Pending',
    callTime: '6.00 pm',
    detail: 'Not due yet. Call time in 48 min.',
    initials: '🎵',
    phone: 'Not provided',
    email: 'Not provided',
  },
] as const;

const stageThreePayments = [
  { vendor: 'Lens & Light Studio', amount: 'LKR 54,000' },
  { vendor: 'Ceylon Spice Caterers', amount: 'LKR 240,000' },
  { vendor: 'Petal & Frame Decor', amount: 'LKR 60,000' },
  { vendor: 'SoundWave LK', amount: 'LKR 28,500' },
];

type Toast = {
  message: string;
  type: 'success' | 'info' | 'error';
};

type ChatMessage = {
  text: string;
  sentAt: string;
  direction: 'sent' | 'system';
};

export default function WarRoomPage() {
  const router = useRouter();
  const [isCodeModalOpen, setIsCodeModalOpen] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [isCompletionModalOpen, setIsCompletionModalOpen] = useState(false);
  const [activeVendor, setActiveVendor] = useState<(typeof vendors)[number] | null>(null);
  const [chatDraft, setChatDraft] = useState('');
  const [chatMessages, setChatMessages] = useState<Record<string, ChatMessage[]>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [selectedIncident, setSelectedIncident] = useState('');
  const [selectedEvent, setSelectedEvent] = useState('perera-silva');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (message: string, type: Toast['type'] = 'success') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      if (navigationTimer.current) clearTimeout(navigationTimer.current);
    },
    []
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      const incidentId = params.get('incidentId') || params.get('incident') || '';
      const eventId = params.get('eventId') || params.get('event') || '';
      if (incidentId in incidentNames) setSelectedIncident(incidentId);
      if (eventId in eventNames) {
        setSelectedEvent(eventId);
      } else {
        const eventMatch = Object.entries(eventNames).find(([, name]) => name === eventId);
        if (eventMatch) setSelectedEvent(eventMatch[0]);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!activeVendor) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveVendor(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeVendor]);

  const openVendorChat = (vendor: (typeof vendors)[number]) => {
    setActiveVendor(vendor);
    setChatDraft('');
    setChatMessages((current) =>
      current[vendor.name]
        ? current
        : {
            ...current,
            [vendor.name]: [
              {
                text: 'This conversation is ready. Messages you send will appear here.',
                sentAt: 'Now',
                direction: 'system',
              },
            ],
          }
    );
  };

  const sendChatMessage = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = chatDraft.trim();
    if (!activeVendor || !text) return;

    setChatMessages((current) => ({
      ...current,
      [activeVendor.name]: [
        ...(current[activeVendor.name] ?? []),
        {
          text,
          sentAt: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
          direction: 'sent',
        },
      ],
    }));
    setChatDraft('');
  };

  const copyCheckInCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is unavailable');
      }
      await navigator.clipboard.writeText(CHECK_IN_CODE);
      setCodeCopied(true);
      window.setTimeout(() => setCodeCopied(false), 2000);
      showToast('Check-in code copied. You’re all set!', 'success');
    } catch {
      showToast('Could not copy the code. Please select it and copy manually.', 'error');
    }
  };

  const handleCompleteEvent = () => {
    managerApi.completeEventAndReleasePayout(eventIds[selectedEvent], eventNames[selectedEvent]);
    setIsCompletionModalOpen(false);
    showToast(`${eventNames[selectedEvent]} completed — stage 3 released. Opening Finance…`, 'success');
    navigationTimer.current = setTimeout(() => router.push('/finance'), 1100);
  };

  const statusStyles = {
    Arrived: {
      card: 'border-t-4 border-t-emerald-300',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    },
    Pending: {
      card: 'border-t-4 border-t-amber-300',
      badge: 'bg-amber-50 text-amber-700 border-amber-100',
    },
    Late: {
      card: 'border-t-4 border-t-rose-300',
      badge: 'bg-rose-50 text-rose-700 border-rose-100',
    },
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-800">
      <Sidebar />

      <main className="min-w-0 flex-1 p-5 md:p-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-center md:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900">
                  Live War Room
                </h1>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  LIVE 5.12 pm
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                {eventNames[selectedEvent]} · Sat 12 Dec 2026 · Waters Edge, Battaramulla · Guests from 6.30 pm
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setCodeCopied(false);
                  setIsCodeModalOpen(true);
                }}
                className="rounded-lg border border-emerald-200 bg-white px-4 py-2.5 text-sm font-medium text-emerald-800 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                Show check-in code
              </button>
              <button
                type="button"
                onClick={() => setIsCompletionModalOpen(true)}
                className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
              >
                Mark event completed
              </button>
            </div>
          </header>

          {selectedIncident && (
            <section aria-label="Selected incident" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3">
              <p className="text-xs font-semibold text-rose-800">Incident focus · {selectedIncident}</p>
              <p className="mt-1 text-sm text-rose-900">{incidentNames[selectedIncident]}</p>
            </section>
          )}

          <section aria-label="Vendor check-in summary" className="grid gap-4 md:grid-cols-3">
            {[
              { count: 2, label: 'Arrived', color: 'border-emerald-300', text: 'text-emerald-700', tint: 'bg-emerald-50' },
              { count: 1, label: 'Pending', color: 'border-amber-400', text: 'text-amber-700', tint: 'bg-amber-50' },
              { count: 1, label: 'Late / alert', color: 'border-rose-300', text: 'text-rose-700', tint: 'bg-rose-50' },
            ].map((item) => (
              <div
                key={item.label}
                className={`flex items-center gap-4 rounded-xl border-l-4 ${item.color} bg-white p-5 shadow-sm transition-shadow hover:shadow-md`}
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-full ${item.tint} text-2xl font-bold ${item.text}`}>
                  {item.count}
                </span>
                <span className="font-serif text-lg font-semibold text-slate-800">{item.label}</span>
              </div>
            ))}
          </section>

          <p className="flex items-center gap-2 text-xs text-slate-500">
            <RefreshCw size={14} className="text-emerald-600" />
            Refreshes automatically. No need to call each vendor.
          </p>

          <section className="grid items-start gap-6 lg:grid-cols-3">
            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-2">
              {vendors.map((vendor) => {
                const styles = statusStyles[vendor.status];
                return (
                  <article
                    key={vendor.name}
                    className={`flex flex-col justify-between rounded-xl border border-slate-200/80 ${styles.card} bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md`}
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {vendor.category}
                        </span>
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${styles.badge}`}>
                          {vendor.status}
                        </span>
                      </div>
                      <div className="mb-3 flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-lg" aria-hidden="true">
                          {vendor.initials}
                        </div>
                        <div>
                          <h2 className="text-sm font-semibold text-slate-900">{vendor.name}</h2>
                          <p className="text-[11px] text-slate-400">Call time {vendor.callTime}</p>
                        </div>
                      </div>
                      <p className="mb-4 text-sm leading-relaxed text-slate-600">{vendor.detail}</p>
                    </div>
                    <div className="flex gap-2 border-t border-slate-100 pt-3">
                      <button
                        type="button"
                        onClick={() => showToast(`Call details for ${vendor.name} are not configured yet.`, 'info')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                      >
                        <Phone size={14} /> Call
                      </button>
                      <button
                        type="button"
                        onClick={() => openVendorChat(vendor)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-50"
                      >
                        <MessageCircle size={14} /> Message
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            <aside className="space-y-5">
              <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-slate-800">Check-in code for today</h2>
                  <button
                    type="button"
                    onClick={copyCheckInCode}
                    aria-label="Copy check-in code"
                    className="rounded-md p-2 text-slate-500 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                  >
                    <Copy size={16} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={copyCheckInCode}
                  className="w-full rounded-lg border border-emerald-100 bg-emerald-50 py-5 text-center text-3xl font-bold tracking-widest text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  {CHECK_IN_CODE}
                </button>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  For vendors whose GPS fails. Or show the venue QR at the entrance.
                </p>
              </section>

              <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
                <h2 className="mb-4 font-serif text-lg font-semibold text-slate-900">Activity</h2>
                <ul className="space-y-4 text-sm">
                  <li className="flex items-start gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                    <p className="text-slate-700">
                      <span className="mb-0.5 block text-xs text-slate-400">5.10 pm</span>
                      Petal &amp; Frame Decor marked <strong className="text-rose-600">Late</strong> (2 h past call time)
                    </p>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <p className="text-slate-700">
                      <span className="mb-0.5 block text-xs text-slate-400">4.52 pm</span>
                      Lens &amp; Light Studio arrived. Stage 2 released.
                    </p>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                    <p className="text-slate-700">
                      <span className="mb-0.5 block text-xs text-slate-400">3.18 pm</span>
                      Ceylon Spice Caterers arrived by code. Stage 2 released.
                    </p>
                  </li>
                </ul>
              </section>
            </aside>
          </section>
        </div>
      </main>

      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-[70] flex max-w-sm items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg animate-fade-in ${
            toast.type === 'error'
              ? 'border-rose-200 bg-white text-rose-800'
              : toast.type === 'info'
                ? 'border-slate-200 bg-white text-slate-700'
                : 'border-emerald-200 bg-white text-emerald-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle size={18} className="shrink-0 text-rose-600" />
          ) : toast.type === 'info' ? (
            <Info size={18} className="shrink-0 text-emerald-600" />
          ) : (
            <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="ml-auto rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {activeVendor && (
        <div className="fixed inset-0 z-[55] flex justify-end bg-slate-950/25 backdrop-blur-[2px]">
          <button
            type="button"
            aria-label="Close vendor chat"
            onClick={() => setActiveVendor(null)}
            className="absolute inset-0 h-full w-full cursor-default"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="vendor-chat-title"
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-emerald-50/60 px-5 py-5">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Vendor conversation</p>
                <h2 id="vendor-chat-title" className="mt-1 truncate text-lg font-semibold text-slate-900">
                  {activeVendor.name}
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">{activeVendor.category}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveVendor(null)}
                aria-label="Close chat"
                className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-white hover:text-slate-800"
              >
                <X size={18} />
              </button>
            </header>

            <section aria-label="Vendor contact details" className="grid gap-2 border-b border-slate-100 px-5 py-4 text-sm">
              <p className="flex items-center gap-2 text-slate-600">
                <Phone size={15} className="shrink-0 text-emerald-700" />
                <span>Phone: {activeVendor.phone}</span>
              </p>
              <p className="flex items-center gap-2 text-slate-600">
                <Mail size={15} className="shrink-0 text-emerald-700" />
                <span className="break-all">Email: {activeVendor.email}</span>
              </p>
            </section>

            <div
              aria-live="polite"
              aria-label="Chat messages"
              className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 px-5 py-5"
            >
              {(chatMessages[activeVendor.name] ?? []).map((message, index) => (
                <div
                  key={`${message.sentAt}-${index}`}
                  className={`flex ${message.direction === 'sent' ? 'justify-end' : 'justify-center'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                      message.direction === 'sent'
                        ? 'rounded-br-md bg-emerald-700 text-white'
                        : 'border border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
                    <p className={`mt-1 text-right text-[11px] ${message.direction === 'sent' ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {message.sentAt}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={sendChatMessage} className="border-t border-slate-200 bg-white p-4">
              <label htmlFor="vendor-chat-input" className="sr-only">
                Type a message
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  id="vendor-chat-input"
                  value={chatDraft}
                  onChange={(event) => setChatDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  rows={2}
                  placeholder="Write a message..."
                  className="max-h-32 min-h-11 flex-1 resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                />
                <button
                  type="submit"
                  disabled={!chatDraft.trim()}
                  className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-medium text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  <Send size={15} /> Send
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-400">Messages are shown in this page only.</p>
            </form>
          </aside>
        </div>
      )}

      {isCodeModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkin-code-title"
            className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl sm:p-8 animate-scale-up"
          >
            <h2 id="checkin-code-title" className="font-serif text-2xl font-bold text-slate-900">
              Today’s check-in code
            </h2>
            <p className="mt-2 text-sm text-slate-500">
              Read this to a vendor whose location is off. It changes at midnight.
            </p>
            <div className="my-5 rounded-xl border border-emerald-100 bg-emerald-50 py-5 text-center text-4xl font-bold tracking-widest text-emerald-800">
              {CHECK_IN_CODE}
            </div>
            <p className="text-sm leading-relaxed text-slate-500">
              Vendors enter it on their Check-in screen. Each use shows in the War Room feed.
            </p>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCodeModalOpen(false)}
                className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Close
              </button>
              <button
                type="button"
                onClick={copyCheckInCode}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700"
              >
                <Copy size={15} /> {codeCopied ? 'Copied!' : 'Copy code'}
              </button>
            </div>
          </section>
        </div>
      )}

      {isCompletionModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="completion-title"
            className="w-full max-w-xl rounded-2xl border border-slate-100 bg-white p-6 shadow-2xl sm:p-8 animate-scale-up"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="completion-title" className="font-serif text-2xl font-bold text-slate-900">
                  Release stage 3 for {eventNames[selectedEvent]}?
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Staff marked the event completed. This releases the final 30% to each vendor.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCompletionModalOpen(false)}
                aria-label="Close completion dialog"
                className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-5 space-y-3 rounded-xl bg-slate-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Stage 3 (30%) is released to every vendor
              </p>
              {selectedEvent === 'perera-silva'
                ? stageThreePayments.map((payment) => (
                    <div key={payment.vendor} className="flex items-center justify-between gap-4 text-sm">
                      <span className="text-slate-600">{payment.vendor}</span>
                      <span className="font-semibold text-slate-800">{payment.amount}</span>
                    </div>
                  ))
                : <p className="text-sm text-slate-600">The Stage 3 release for {eventNames[selectedEvent]} will be recorded in Finance.</p>}
            </div>

            <p className="mt-4 flex items-center gap-2 text-sm text-slate-600">
              <Star size={16} className="shrink-0 text-amber-500" />
              The client can now rate each vendor 1–5 stars.
            </p>

            <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-900">
              <AlertCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />
              <p>
                Petal &amp; Frame Decor never checked in. Their stage 2 stays held. Refunds are not handled in this version.
              </p>
            </div>

            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsCompletionModalOpen(false)}
                className="rounded-lg border border-slate-200 px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCompleteEvent}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700"
              >
                <CheckCircle2 size={16} /> Mark completed
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
