import { MAX_DURATION_LENGTH, MAX_SERVICE_NAME_LENGTH, MAX_SERVICE_PRICE } from '@/lib/vendor-limits';
export type Service = { id: string; name: string; duration: string; price: string };
export type Fields = Omit<Service, 'id'>;
export type Errors = Partial<Record<keyof Fields, string>>;
type Changes = { service_name?: string; duration?: string | null; base_price?: number };
type Identity = { session: number; profile: { vendorId: string } | null; error: string };
type Profiles = {
  snapshot: () => Identity;
  subscribe: (notify: () => void) => () => void;
  clear: () => void;
  load: () => Promise<void>;
};
type Snapshot = {
  verified: boolean;
  services: Service[];
  loading: boolean;
  busy: boolean;
  error: string;
};

export const initial: Snapshot = { verified: false, services: [], loading: true, busy: false, error: '' };
const endpoint = '/api/vendor/services';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function validateEdit(original: Service | null, draft: Fields, services: Service[]) {
  const errors: Errors = {};
  const changes: Changes = {};
  const name = draft.name.trim();
  const duration = draft.duration.trim();
  const price = draft.price.trim();
  if (!name || name.length > MAX_SERVICE_NAME_LENGTH) {
    errors.name = `Enter a service name of up to ${MAX_SERVICE_NAME_LENGTH} characters`;
  } else if (services.some((item) => item.id !== original?.id && item.name.trim().toLowerCase() === name.toLowerCase())) {
    errors.name = 'A service with this name already exists';
  }
  if (duration.length > MAX_DURATION_LENGTH) {
    errors.duration = `Use up to ${MAX_DURATION_LENGTH} characters`;
  }
  // Validate the text before conversion so fractional cents cannot be rounded away.
  const amount = Number(price.replace(/,/g, ''));
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(price) ||
      !Number.isFinite(amount) || amount > MAX_SERVICE_PRICE) {
    errors.price = `Enter 0 to ${money.format(MAX_SERVICE_PRICE)} with up to two decimal places`;
  }
  if (!original || name !== original.name.trim()) changes.service_name = name;
  if (!original || duration !== original.duration.trim()) changes.duration = duration || null;
  if (!original || amount !== Number(original.price.replace(/,/g, ''))) changes.base_price = amount;
  return { errors, changes };
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readService(row: unknown, active: boolean): Service {
  if (!record(row) || row.is_active !== active ||
      typeof row.service_id !== 'string' || !uuid.test(row.service_id) ||
      typeof row.service_name !== 'string' || !row.service_name.trim() ||
      (row.duration !== null && typeof row.duration !== 'string') ||
      typeof row.base_price !== 'number' || !Number.isFinite(row.base_price) ||
      row.base_price < 0 || row.base_price > MAX_SERVICE_PRICE ||
      Number(row.base_price.toFixed(2)) !== row.base_price) throw new Error();
  return {
    id: row.service_id, name: row.service_name, duration: row.duration ?? '',
    price: money.format(row.base_price),
  };
}

class RecheckIdentity extends Error {}

class RequestError extends Error {
  constructor(message: string, readonly invalidate = false) { super(message); }
}

async function request(vendorId: string, signal: AbortSignal, id?: string | null, changes?: Changes) {
  const response = await fetch(id ? endpoint + '/' + id : endpoint, {
    method: changes ? (id ? 'PATCH' : 'POST') : (id ? 'DELETE' : 'GET'),
    credentials: 'same-origin', cache: 'no-store', signal,
    headers: {
      'X-Expected-Vendor-Id': vendorId,
      ...(changes && { 'Content-Type': 'application/json' }),
    },
    ...(changes && { body: JSON.stringify(changes) }),
  });
  if (response.status === 401) throw new RequestError('Sign in to access your services.', true);
  if (response.status === 403 || response.status === 404) {
    const message = response.status === 403
      ? 'Access denied. Check your Vendor account.' : 'Service unavailable. Refresh your services.';
    if (id) throw new RecheckIdentity(message);
    throw new RequestError(message, true);
  }
  if (response.status === 400) throw new RequestError('Check the service details and try again.');
  if (response.status === 409) {
    const conflict = await response.json().catch(() => null);
    if (changes && conflict?.error?.message === 'An active service with this name already exists.') {
      throw new RequestError('A service with this name already exists.');
    }
    throw new RequestError('Vendor session changed. Reload your services.', true);
  }
  if (!response.ok) throw new Error();
  const result: unknown = await response.json();
  if (!record(result) || result.success !== true || !record(result.data)) throw new Error();
  return result.data;
}

export function createServicesStore(profiles: Profiles) {
  let state = initial;
  let owner: string | undefined;
  let session = -1;
  let rowError = '';
  let pending: AbortController | undefined;
  let blocked: { vendorId: string; message: string } | undefined;
  let unsubscribe: (() => void) | undefined;
  const listeners = new Set<() => void>();
  function publish(next: Snapshot) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  function failure(error: unknown, fallback: string) {
    if (error instanceof RequestError && error.invalidate && owner) {
      // Recheck the shared identity. Don't loop if the same account still lacks access.
      blocked = { vendorId: owner, message: error.message };
      profiles.clear();
      void profiles.load();
      return;
    }
    publish({
      ...state, loading: false, busy: false,
      error: error instanceof RequestError ? error.message : fallback,
    });
  }

  async function refresh() {
    if (!owner) return profiles.load();
    if (state.busy) return;
    blocked = undefined;
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    publish({ ...state, loading: true, error: '' });
    try {
      const data = await request(owner, controller.signal);
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.services)) throw new Error();
      const services = data.services.map((row: unknown) => readService(row, true));
      if (new Set(services.map((item) => item.id)).size !== services.length) throw new Error();
      const error = rowError;
      rowError = '';
      publish({ ...initial, verified: true, services, loading: false, error });
      return true;
    } catch (error) {
      if (!controller.signal.aborted) failure(error, 'Could not refresh services. Please retry.');
      return false;
    }
  }

  function syncOwner() {
    const next = profiles.snapshot();
    if (next.profile && next.session === session && next.profile.vendorId === owner) return;
    pending?.abort();
    if (next.session !== session) rowError = '';
    session = next.session;
    owner = next.profile?.vendorId;
    if (blocked && owner === blocked.vendorId) {
      publish({ ...initial, loading: false, error: blocked.message });
      return;
    }
    publish({ ...initial, loading: !next.error, error: next.error });
    if (owner) void refresh();
  }

  async function mutate(expectedSession: number, id: string | null, changes?: Changes) {
    if (!owner || !state.verified || expectedSession !== session || state.busy || state.loading) return;
    if (id !== null && !state.services.some((item) => item.id === id)) return;
    if (id === null && (!changes?.service_name || changes.base_price === undefined)) return;
    if (changes && !Object.keys(changes).length) return 'unchanged';
    const controller = new AbortController();
    pending = controller;
    publish({ ...state, busy: true, error: '' });
    try {
      const data = await request(owner, controller.signal, id, changes);
      if (controller.signal.aborted) return;
      const service = data.service;
      const saved = readService(service, Boolean(changes));
      if (id === null ? state.services.some(item => item.id === saved.id) : saved.id !== id) throw new Error();
      if (changes && (!record(service) ||
          !Object.entries(changes).every(([field, value]) => service[field] === value))) throw new Error();
      // Commit only after confirmation. A failed follow-up GET must keep this result.
      const services = id === null ? [...state.services, saved] : changes
        ? state.services.map((item) => item.id === id ? saved : item)
        : state.services.filter((item) => item.id !== id);
      publish({ ...state, services, busy: false, loading: true });
      const refreshed = await refresh();
      if (expectedSession !== session || !owner) return;
      return refreshed ? 'confirmed' : 'refresh-failed';
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof RecheckIdentity) {
        // Profile load suspends identity synchronously. Only the same session
        // may recover the draft and row error after a fresh Services GET.
        rowError = error.message;
        await profiles.load();
        return 'failed';
      }
      failure(error, 'Change not confirmed. Refresh services before retrying.');
      return 'failed';
    }
  }

  return {
    snapshot: () => state,
    refresh,
    create: (session: number, changes: Changes) => mutate(session, null, changes),
    update: (session: number, id: string, changes: Changes) => mutate(session, id, changes),
    deactivate: (session: number, id: string) => mutate(session, id),
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!unsubscribe) {
        unsubscribe = profiles.subscribe(syncOwner);
        syncOwner();
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          unsubscribe?.();
          unsubscribe = undefined;
          pending?.abort();
          owner = undefined;
          rowError = '';
          blocked = undefined;
          state = initial;
        }
      };
    },
  };
}
