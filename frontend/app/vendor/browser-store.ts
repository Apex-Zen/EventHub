'use client';

import { useSyncExternalStore } from 'react';

// Session storage retains demo catalog and calendar changes across navigation and reloads.
// A browser can copy session storage into an opener-created tab or restore it after reopening.
// Profile, chat, and photo edits are held in this document's memory and never copied to storage.
// Confirmed demo logout ends the session. This store does not represent a signed-in vendor.
const prefix = 'eventhub.vendor.demo.';
const version = 2;
const resets = new Set<() => void>();
let tabId: string | null = null;

function getTabId() {
  if (typeof window === 'undefined') return 'server';
  if (tabId) return tabId;
  try {
    const prefix = 'eventhub-vendor-demo-tab:';
    if (window.name.startsWith(prefix)) {
      tabId = window.name.slice(prefix.length);
    } else {
      tabId = crypto.randomUUID();
      window.name = `${prefix}${tabId}`;
    }
  } catch {
    tabId = crypto.randomUUID();
  }
  return tabId;
}

const legacyNames = [
  'arrival.perera-silva-wedding-2026-12-12', 'blocked-dates', 'chats', 'notifications',
  'package-decisions', 'payout-account', 'portfolio', 'pricing-rules', 'profile', 'services',
];

export function removeLegacyVendorDemoData() {
  try {
    for (const name of legacyNames) window.localStorage.removeItem(`eventhub.vendor.${name}.v1`);
  } catch {
    // Legacy values are never read, including when cleanup is unavailable.
  }
}

export function resetVendorDemoSession() {
  try {
    const storage = window.sessionStorage;
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) storage.removeItem(key);
    }
    tabId = crypto.randomUUID();
    window.name = `eventhub-vendor-demo-tab:${tabId}`;
  } catch {
    return false;
  }
  resets.forEach((reset) => reset());
  removeLegacyVendorDemoData();
  return true;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isText(value: unknown, maxLength: number) {
  return typeof value === 'string' && value.length <= maxLength;
}

export function isPhotoUrl(value: unknown) {
  return typeof value === 'string' && (
    /^\/(?!\/)[\w%./() -]+\.(?:jpe?g|png)$/i.test(value) ||
    (value.length <= 1_400_000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value))
  );
}

type Validator<T> = (value: unknown) => value is T;

export function createBrowserStore<T>(
  name: string,
  initialValue: T,
  isValid: Validator<T>,
  options?: { memoryOnly?: boolean; forStorage?: (value: T) => T },
) {
  const key = () => `${prefix}${version}.${getTabId()}.${name}`;
  const listeners = new Set<() => void>();
  let lastSerialized: string | null = null;
  let value = initialValue;

  function notify() {
    listeners.forEach((listener) => listener());
  }

  resets.add(() => {
    lastSerialized = null;
    value = initialValue;
    notify();
  });

  function getSnapshot() {
    if (options?.memoryOnly || typeof window === 'undefined') return value;

    let serialized: string | null;
    try {
      serialized = window.sessionStorage.getItem(key());
    } catch {
      return value;
    }
    if (serialized === lastSerialized) return value;

    lastSerialized = serialized;
    value = initialValue;
    if (serialized !== null) {
      try {
        const stored: unknown = JSON.parse(serialized);
        if (isRecord(stored) && stored.version === version && isValid(stored.value)) {
          value = stored.value;
        }
      } catch {
        // An unreadable or incompatible entry uses the initial demo data.
      }
    }
    return value;
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  function set(update: T | ((current: T) => T)) {
    const current = getSnapshot();
    const next = typeof update === 'function' ? (update as (current: T) => T)(current) : update;
    if (Object.is(current, next)) return true;
    if (!isValid(next)) return false;

    if (!options?.memoryOnly) {
      try {
        const serialized = JSON.stringify({ version, value: options?.forStorage?.(next) ?? next });
        window.sessionStorage.setItem(key(), serialized);
        lastSerialized = serialized;
      } catch {
        return false;
      }
    }

    value = next;
    notify();
    return true;
  }

  return { getSnapshot, set, useValue: () => useSyncExternalStore(subscribe, getSnapshot, () => initialValue) };
}
