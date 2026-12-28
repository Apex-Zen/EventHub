export type Filter = 'all' | 'requests' | 'payouts' | 'chat';
type Row = {
  notification_id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string;
};

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});

// Migration 019 has no destination IDs. Only link to known Vendor sections.
function presentation(type: string) {
  switch (type.trim().toLowerCase().replace(/[ -]/g, '_')) {
    case 'request':
    case 'package_request':
    case 'new_package_request':
    case 'package_request_received':
    case 'package_approved':
    case 'package_rejected':
      return { kind: 'requests', type: 'button', label: 'View requests', href: '/vendor/package-requests' };
    case 'payout_failed':
      return { kind: 'payouts', type: 'badge', label: 'Action needed' };
    case 'payout':
    case 'payout_pending':
    case 'payout_released':
    case 'payout_completed':
    case 'payout_transferred':
      return { kind: 'payouts', type: 'link', label: 'View payouts', href: '/vendor/payouts' };
    case 'chat':
    case 'chat_message':
    case 'new_message':
    case 'new_chat_message':
      return { kind: 'chat', type: 'link', label: 'Open chat', href: '/vendor/chat' };
    default:
      return { kind: 'other', type: 'time' };
  }
}

function mapNotification(row: Row) {
  const trailing = presentation(row.notification_type);
  return {
    id: row.notification_id, title: row.title, detail: row.message, unread: !row.is_read,
    italicDetail: trailing.kind === 'chat', trailing, timestamp: clock.format(new Date(row.created_at)),
  };
}

type Item = ReturnType<typeof mapNotification>;
type State = { items: Item[]; loading: boolean; saving: boolean; error: string };
const initial: State = { items: [], loading: true, saving: false, error: '' };

export function inboxView(items: Item[], filter: Filter) {
  return {
    unreadCount: items.filter(item => item.unread).length,
    filteredNotifications: filter === 'all' ? items : items.filter(item => item.trailing.kind === filter),
  };
}

// Scoped to a single mounted profile session. Unsubscribing invalidates late responses.
export function createInbox(vendorId: string) {
  let state = initial;
  let pending: AbortController | undefined;
  const listeners = new Set<() => void>();

  function publish(next: State) {
    state = next;
    listeners.forEach(notify => notify());
  }

  async function request(signal: AbortSignal, path = '') {
    const response = await fetch('/api/vendor/notifications' + path, {
      method: path ? 'PATCH' : 'GET', cache: 'no-store', credentials: 'same-origin', signal,
      headers: { 'X-Expected-Vendor-Id': vendorId },
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (!result.success || !result.data) throw new Error();
    return result.data;
  }

  async function load(action?: 'all' | { id: string }) {
    if (pending || !listeners.size || (action && state.loading)) return;
    pending = new AbortController();
    const { signal } = pending;
    publish(action ? { ...state, saving: true, error: '' } : initial);
    let updated = 0;
    try {
      if (action === 'all') {
        const result = await request(signal, '/read-all');
        if (!Number.isSafeInteger(result.updated_count) || result.updated_count < 0) throw new Error();
        updated = result.updated_count;
      } else if (action) {
        const result = await request(signal, '/' + encodeURIComponent(action.id) + '/read');
        if (result.notification_id !== action.id || result.is_read !== true) throw new Error();
        updated = 1;
      }
      if (signal.aborted) return;
      // Refresh the whole inbox, including alerts that arrived during a mutation.
      const data = await request(signal);
      if (signal.aborted) return;
      const items = data.notifications.map(mapNotification);
      publish({ items, loading: false, saving: false, error: '' });
      return updated;
    } catch {
      if (!signal.aborted) publish({ ...initial, loading: false, error: action
        ? 'Could not confirm your latest notifications.' : 'Could not load notifications.' });
    } finally {
      if (!signal.aborted) pending = undefined;
    }
  }

  return {
    snapshot: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) void load();
      return () => {
        listeners.delete(notify);
        if (!listeners.size) {
          pending?.abort();
          pending = undefined;
          state = initial;
        }
      };
    },
    markRead: (id: string) => load({ id }),
    markAll: () => load('all'),
  };
}
