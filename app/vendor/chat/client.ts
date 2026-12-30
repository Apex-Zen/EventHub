import { MAX_READ_IDS } from '@/lib/vendor-limits';
import type { Conversation, Message } from '@/app/api/vendor/chat/validation';

const CHAT_POLL_MS = 30_000;

export type Tab = 'all' | 'clients' | 'team' | 'unread';

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

export function formatTime(time: string) {
  return formatter.format(new Date(time));
}

export function chatView(row: Conversation) {
  return {
    id: row.conversation_id, name: row.participant_names.join(', ') || 'Conversation',
    client: row.has_client, team: row.has_team, preview: row.latest_preview ?? '',
    timeLabel: row.latest_sent_at ? formatTime(row.latest_sent_at) : '', unread: row.unread_count,
  };
}

export type Chat = ReturnType<typeof chatView>;

export function filterChats(chats: Chat[], tab: Tab, search: string) {
  const term = search.trim().toLowerCase();
  return chats.filter(chat =>
    (tab === 'all' || (tab === 'clients' && chat.client) || (tab === 'team' && chat.team) ||
      (tab === 'unread' && chat.unread > 0)) &&
    [chat.name, chat.preview].some(value => value.toLowerCase().includes(term)));
}

// Date.parse only retains milliseconds. Include the remaining microseconds before the UUID.
function timestampMicros(time: string) {
  return Date.parse(time) * 1000 + Number((time.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3));
}

export function mergeMessages(current: Message[], page: Message[]) {
  const rows = new Map(current.map(row => [row.message_id, row]));
  for (const row of page) rows.set(row.message_id, row);
  return Array.from(rows.values()).sort((a, b) =>
    timestampMicros(a.sent_at) - timestampMicros(b.sent_at) || a.message_id.localeCompare(b.message_id));
}

export function chatApi(vendorId: string, expire: () => void) {
  return async function request<T>(signal: AbortSignal, path = '', body?: object): Promise<T> {
    signal.throwIfAborted();
    const response = await fetch('/api/vendor/chat' + path, {
      signal, credentials: 'same-origin', cache: 'no-store',
      method: !body ? 'GET' : path.endsWith('/read') ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Expected-Vendor-Id': vendorId },
      body: JSON.stringify(body),
    });
    signal.throwIfAborted();
    if ([401, 403, 409].includes(response.status)) expire();
    if (!response.ok) throw new Error();
    const result = await response.json();
    signal.throwIfAborted();
    if (!result.success || !result.data) throw new Error();
    return result.data;
  };
}

// Coalesce explicit refreshes after writes while a poll is already in flight.
export function poll(load: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  const { signal } = controller;
  let busy = false;
  let queued = false;
  async function refresh() {
    if (signal.aborted || document.hidden) return;
    if (busy) {
      queued = true;
      return;
    }
    busy = true;
    try {
      await load(signal);
    } finally {
      busy = false;
      if (queued) {
        queued = false;
        void refresh();
      }
    }
  }
  const tick = () => { if (!busy) void refresh(); };
  const timer = window.setInterval(tick, CHAT_POLL_MS);
  window.addEventListener('focus', tick);
  document.addEventListener('visibilitychange', tick);
  tick();
  return {
    signal, refresh,
    stop() {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    },
  };
}

export function displayedIds(entries: IntersectionObserverEntry[], seen: Set<string>, id: string) {
  if (document.hidden || !document.hasFocus() || location.hash !== '#' + id) return [];
  return entries.flatMap(entry => {
    const key = (entry.target as HTMLElement).dataset.incoming;
    return entry.isIntersecting && entry.intersectionRatio > 0 && entry.target.isConnected &&
      key && !seen.has(key) ? [key] : [];
  }).slice(0, MAX_READ_IDS);
}

export async function sendOnce(lock: { current: boolean }, send: () => Promise<void>) {
  if (lock.current) return;
  lock.current = true;
  try {
    await send();
  } finally {
    lock.current = false;
  }
}
