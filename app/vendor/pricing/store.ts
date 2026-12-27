export type Direction = 'increase' | 'decrease';

export type NewRule = {
  rule_name: string;
  service_id: string | null;
  start_date: string;
  end_date: string;
  direction: Direction;
  adjustment_percent: number;
};

export type PricingRule = NewRule & {
  pricing_rule_id: string;
  enabled: boolean;
  service_name: string | null;
  service_active: boolean | null;
};

type Service = { service_id: string; service_name: string; base_price: number; is_active: boolean };
type Change = NewRule | { pricing_rule_id: string; enabled: boolean };
type Snapshot = {
  services: Service[];
  rules: PricingRule[];
  ready: boolean;
  loading: boolean;
  saving: boolean;
  error: string;
};

export const pricingDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function ruleStatus(rule: PricingRule, today: string) {
  if (!rule.enabled) return 'Paused';
  if (!today) return '—';
  if (today < rule.start_date) return 'Scheduled';
  if (today > rule.end_date) return 'Expired';
  return 'Active';
}

export function adjustedPrice(basePrice: number, direction: Direction, amount: number) {
  return basePrice * (1 + (direction === 'increase' ? amount : -amount) / 100);
}

const initial: Snapshot = { services: [], rules: [], ready: false, loading: true, saving: false, error: '' };

class PricingError extends Error {
  constructor(readonly status: number) {
    super('Pricing request failed');
  }
}

// One in-memory store per mounted Vendor session. Always re-read after a write.
export function createPricingStore(vendorId: string) {
  let current = initial;
  let controller: AbortController | undefined;
  const listeners = new Set<() => void>();

  function publish(next: Snapshot) {
    current = next;
    listeners.forEach(notify => notify());
  }

  async function request(path: string, signal: AbortSignal, change?: Change) {
    const toggle = change && 'pricing_rule_id' in change;
    const response = await fetch('/api/vendor/' + path + (toggle ? '/' + change.pricing_rule_id : ''), {
      method: toggle ? 'PATCH' : change ? 'POST' : 'GET',
      signal, cache: 'no-store', credentials: 'same-origin',
      headers: { 'X-Expected-Vendor-Id': vendorId, ...(change && { 'Content-Type': 'application/json' }) },
      body: change ? JSON.stringify(toggle ? { enabled: change.enabled } : change) : undefined,
    });
    if (!response.ok) throw new PricingError(response.status);
    const result = await response.json();
    if (!result.success || !result.data) throw new PricingError(500);
    return result.data;
  }

  async function refresh(change?: Change) {
    if (controller || !listeners.size || (change && !current.ready)) return false;
    controller = new AbortController();
    const { signal } = controller;
    publish(change ? { ...current, saving: true, error: '' } : initial);
    let error = '';
    let confirmed = false;
    try {
      if (change) {
        try {
          const result = await request('pricing', signal, change);
          if (!result.pricing_rule_id || ('pricing_rule_id' in change &&
              (change.pricing_rule_id !== result.pricing_rule_id || change.enabled !== result.enabled))) {
            throw new PricingError(500);
          }
          confirmed = true;
        } catch (failure) {
          if (signal.aborted) return false;
          error = failure instanceof PricingError && failure.status === 409
            ? 'A matching rule already exists or the service is unavailable.'
            : 'Could not confirm the change. Check your rules before trying again.';
        }
      }
      const [pricing, catalog] = await Promise.all([request('pricing', signal), request('services', signal)]);
      if (!Array.isArray(pricing.rules) || !Array.isArray(catalog.services)) throw new PricingError(500);
      const services = catalog.services.filter((service: Service) => service.is_active);
      if (services.some((service: Service) => !Number.isFinite(service.base_price))) throw new PricingError(500);
      if (!signal.aborted) publish({ rules: pricing.rules, services, ready: true, loading: false, saving: false, error });
    } catch {
      if (!signal.aborted) publish({ ...initial, loading: false, error: confirmed
        ? 'Change saved. Reload to see the latest rules.'
        : 'Could not load pricing. Reload your Vendor profile and try again.' });
    } finally {
      if (!signal.aborted) controller = undefined;
    }
    return confirmed && !signal.aborted;
  }

  return {
    snapshot: () => current,
    subscribe(notify: () => void) {
      listeners.add(notify);
      if (listeners.size === 1) void refresh();
      return () => {
        listeners.delete(notify);
        if (!listeners.size) {
          controller?.abort();
          controller = undefined;
          current = initial;
        }
      };
    },
    save: (change: Change) => refresh(change),
  };
}
