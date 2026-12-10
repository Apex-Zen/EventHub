'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { createBrowserStore, isRecord, isText } from '../browser-store';
import { baseSlots, blockedDatesStore } from '../diary/store';
import { initialPackageRequests, type PackageRequest } from './request-data';

type Decision = 'accepted' | 'rejected';
const decisionsStore = createBrowserStore<Partial<Record<string, Decision>>>(
  'package-decisions',
  {},
  (value): value is Partial<Record<string, Decision>> =>
    isRecord(value) && Object.entries(value).every(([id, decision]) =>
      isText(id, 100) && (decision === 'accepted' || decision === 'rejected')),
);

function subscribeToClock(refresh: () => void) {
  const timer = window.setInterval(refresh, 1_000);
  return () => window.clearInterval(timer);
}

function currentSecond() {
  return Math.floor(Date.now() / 1_000) * 1_000;
}

function requestStatus(request: PackageRequest, decision: Decision | undefined, now: number) {
  if (decision) return decision;
  if (request.status === 'pending' && request.holdUntil && now >= Date.parse(request.holdUntil)) {
    return 'expired';
  }
  return request.status;
}

export function usePackageRequests() {
  const decisions = decisionsStore.useValue();
  const now = useSyncExternalStore(subscribeToClock, currentSecond, () => 0);
  return useMemo(() => initialPackageRequests.map((request) => ({
    ...request,
    status: requestStatus(request, decisions[request.id], now),
  })), [decisions, now]);
}

export function decidePackageRequest(id: string, decision: Decision) {
  const request = initialPackageRequests.find((entry) => entry.id === id);
  if (!request || requestStatus(request, decisionsStore.getSnapshot()[id], Date.now()) !== 'pending') {
    return 'This request is no longer pending.';
  }
  if (decision === 'accepted' && request.diaryDate && request.slot) {
    const date = Date.parse(request.diaryDate);
    if (baseSlots[date]?.[request.slot] === 'booked') {
      return 'This diary slot is already booked.';
    }
    if (blockedDatesStore.getSnapshot().some((entry) => entry.date === date && entry.slots.includes(request.slot!))) {
      return 'This diary slot is blocked.';
    }
    const decisions = decisionsStore.getSnapshot();
    const conflictingRequest = initialPackageRequests.find((entry) =>
      entry.id !== id &&
      entry.diaryDate === request.diaryDate &&
      entry.slot === request.slot &&
      (decisions[entry.id] ?? entry.status) === 'accepted',
    );
    if (conflictingRequest) {
      return 'This diary slot was already accepted for another request.';
    }
  }
  if (!decisionsStore.set((current) => ({ ...current, [id]: decision }))) {
    return 'The decision could not be saved. Browser storage is unavailable or full.';
  }
}
