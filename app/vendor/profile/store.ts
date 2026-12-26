'use client';

import { useSyncExternalStore } from 'react';
import { createProfileStore, initial } from './client';

export const profileStore = createProfileStore();
let consumers = 0;

function refreshSession() {
  if (document.hidden) profileStore.suspend();
  else void profileStore.load();
}

function restorePage(event: PageTransitionEvent) {
  if (event.persisted) refreshSession();
}

function subscribe(notify: () => void) {
  const unsubscribe = profileStore.subscribe(notify);
  if (++consumers === 1) {
    document.addEventListener('visibilitychange', refreshSession);
    window.addEventListener('pagehide', profileStore.suspend);
    window.addEventListener('pageshow', restorePage);
    refreshSession();
  }
  return () => {
    unsubscribe();
    if (--consumers === 0) {
      document.removeEventListener('visibilitychange', refreshSession);
      window.removeEventListener('pagehide', profileStore.suspend);
      window.removeEventListener('pageshow', restorePage);
      profileStore.clear();
    }
  };
}

export function useVendorProfile() {
  return useSyncExternalStore(subscribe, profileStore.snapshot, () => initial);
}
