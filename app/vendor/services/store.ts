'use client';

import { useSyncExternalStore } from 'react';
import { profileStore, useVendorProfile } from '../profile/store';
import { createServicesStore, initial } from './client';

export const servicesStore = createServicesStore(profileStore);

export function useVendorServices() {
  const { session } = useVendorProfile();
  const state = useSyncExternalStore(servicesStore.subscribe, servicesStore.snapshot, () => initial);
  const message = state.error || (state.loading ? 'Loading services…' :
    !state.services.length ? 'No active services.' : '');
  return { ...state, session, message };
}
