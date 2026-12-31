import { useState, useEffect } from "react";
export type Booking = {
  booking_id: string;
  booking_number: string;
  event_id: string;
  event_name: string;
  booking_status: string;
  event_status: string;
  total_amount: number;
  deposit: number;
  balance: number;
  paid: number;
  outstanding: number;
  dues:
    { due_type: string; due_status: string; due_date: string | null }[] | null;
};
export type Transaction = Booking & {
  payment_id: string;
  payment_status: string;
  due_type: string;
  initiated_at: string;
  paid_at: string | null;
  amount: number;
  receipt_number: string | null;
  refunds: { status: string; amount: number }[] | null;
};
export type Stage = {
  event_vendor_assignment_id: string;
  event_id: string;
  event_name: string;
  business_name: string;
  agreed_price: number;
  milestone_id: string;
  milestone_name: string;
  percentage: number;
  amount: number;
  milestone_status: string;
  payout_id: string | null;
  payout_status: string | null;
  transferred_at: string | null;
  net: number | null;
  commission_amount: number | null;
  queued_at: string | null;
  category_name: string;
  customer?: string;
};
export async function paymentRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch("/api/" + path, { ...init, cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success)
    throw Error(json?.error?.message || "Unable to retrieve payment records.");
  return json.data;
}
export async function rows<T>(path: string, signal?: AbortSignal) {
  const records: T[] = [];
  for (let page = 1; page <= 10000; page++) {
    const data = await paymentRequest<{ items: T[]; total: number }>(
      path + (path.includes("?") ? "&" : "?") + "limit=100&page=" + page,
      { signal },
    );
    records.push(...data.items);
    if (!data.items.length || records.length >= data.total) break;
  }
  return records;
}
export function useRecords<T>(path: string) {
  const [state, set] = useState<{ path: string; items: T[]; error?: string }>();
  useEffect(() => {
    const ctrl = new AbortController();
    if (path)
      rows<T>(path, ctrl.signal)
        .then((items) => {
          if (!ctrl.signal.aborted) set({ path, items });
        })
        .catch((err) => {
          if (!ctrl.signal.aborted)
            set({ path, items: [], error: err.message });
        });
    return () => ctrl.abort();
  }, [path]);
  return state?.path === path
    ? { ...state, loading: false }
    : { items: [] as T[], loading: !!path, error: undefined };
}
export const uuid = (v: string | null) =>
  !!v && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
export const stageName = (due: string) =>
  due === "deposit_20"
    ? "Deposit (20%)"
    : due === "balance_80"
      ? "Balance (80%)"
      : due;
export function checkoutKey(id: string, type: string) {
  const name = "eventhub.checkout." + id + "." + type;
  let value = sessionStorage.getItem(name);
  if (!value) {
    value = crypto.randomUUID();
    sessionStorage.setItem(name, value);
  }
  return value;
}
