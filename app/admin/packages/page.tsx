'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Sidebar } from '@/components/admin/navigation/sidebar';

type QueueStatus = 'waiting' | 'approved' | 'rejected';
type Decision = 'approve' | 'reject';

interface PackageItem {
  vendor_id: string;
  vendor_name: string;
  service_name: string;
  quantity: number;
  agreed_price: number;
}

interface PackageRequest {
  request_id: string;
  vendor_id: string;
  vendor_name: string;
  request_status: string;
  response_deadline: string | null;
  responded_at: string | null;
}

interface PackageHistory {
  action: string;
  remarks: string | null;
  created_at: string;
}

interface PackageReview {
  id: string;
  name: string;
  status: QueueStatus;
  packageStatus: string;
  total: number;
  createdAt: string;
  eventName: string;
  eventDate: string;
  venue: string | null;
  clientName: string;
  items: PackageItem[];
  requests: PackageRequest[];
  history: PackageHistory[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readPackage(value: unknown): PackageReview | null {
  if (!isRecord(value) || !isRecord(value.event)) return null;
  const status =
    value.package_status === 'pending_review'
      ? 'waiting'
      : value.package_status === 'rejected'
        ? 'rejected'
        : value.package_status === 'approved' || value.package_status === 'booked'
          ? 'approved'
          : null;
  if (
    !status ||
    typeof value.package_id !== 'string' ||
    typeof value.package_name !== 'string' ||
    typeof value.package_status !== 'string' ||
    typeof value.total_amount !== 'number' ||
    typeof value.created_at !== 'string' ||
    typeof value.event.event_name !== 'string' ||
    typeof value.event.event_date !== 'string' ||
    !Array.isArray(value.items) ||
    !Array.isArray(value.requests) ||
    !Array.isArray(value.review_history)
  ) {
    return null;
  }

  return {
    id: value.package_id,
    name: value.package_name,
    status,
    packageStatus: value.package_status,
    total: value.total_amount,
    createdAt: value.created_at,
    eventName: value.event.event_name,
    eventDate: value.event.event_date,
    venue: typeof value.event.venue === 'string' ? value.event.venue : null,
    clientName: typeof value.client_name === 'string' ? value.client_name : 'Client',
    items: value.items.filter(
      (item): item is PackageItem =>
        isRecord(item) &&
        typeof item.vendor_id === 'string' &&
        typeof item.vendor_name === 'string' &&
        typeof item.service_name === 'string' &&
        typeof item.quantity === 'number' &&
        typeof item.agreed_price === 'number',
    ),
    requests: value.requests.filter(
      (request): request is PackageRequest =>
        isRecord(request) &&
        typeof request.request_id === 'string' &&
        typeof request.vendor_id === 'string' &&
        typeof request.vendor_name === 'string' &&
        typeof request.request_status === 'string' &&
        (request.response_deadline === null || typeof request.response_deadline === 'string') &&
        (request.responded_at === null || typeof request.responded_at === 'string'),
    ),
    history: value.review_history.filter(
      (item): item is PackageHistory =>
        isRecord(item) &&
        typeof item.action === 'string' &&
        typeof item.created_at === 'string' &&
        (item.remarks === null || typeof item.remarks === 'string'),
    ),
  };
}

async function readData(response: Response): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('The Manager API returned an invalid response.');
  }
  if (
    !response.ok ||
    !isRecord(body) ||
    body.success !== true ||
    !isRecord(body.data)
  ) {
    throw new Error(
      isRecord(body) && isRecord(body.error) && typeof body.error.message === 'string'
        ? body.error.message
        : 'The Manager request failed.',
    );
  }
  return body.data;
}

function money(value: number) {
  return new Intl.NumberFormat('en-LK', {
    style: 'currency',
    currency: 'LKR',
    maximumFractionDigits: 2,
  }).format(value);
}

export default function PackageApprovalsPage() {
  const [packages, setPackages] = useState<PackageReview[]>([]);
  const [activeTab, setActiveTab] = useState<QueueStatus>('waiting');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [remarks, setRemarks] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await readData(
        await fetch('/api/manager/packages', {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        }),
      );
      if (!Array.isArray(data.packages)) {
        throw new Error('The Manager API returned an invalid package queue.');
      }
      setPackages(
        data.packages
          .map(readPackage)
          .filter((item): item is PackageReview => item !== null),
      );
    } catch (cause) {
      console.error('Failed to load package requests.', cause);
      setError(cause instanceof Error ? cause.message : 'Failed to load package requests.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => void refresh());
    return () => window.cancelAnimationFrame(frame);
  }, [refresh]);

  const queue = useMemo(
    () => packages.filter((item) => item.status === activeTab),
    [packages, activeTab],
  );
  const selected = queue.find((item) => item.id === selectedId) ?? queue[0] ?? null;
  const counts = {
    waiting: packages.filter((item) => item.status === 'waiting').length,
    approved: packages.filter((item) => item.status === 'approved').length,
    rejected: packages.filter((item) => item.status === 'rejected').length,
  };

  const decide = async (action: Decision, decisionRemarks: string | null) => {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      await readData(
        await fetch(`/api/manager/packages/${encodeURIComponent(selected.id)}/review`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, remarks: decisionRemarks }),
        }),
      );
      setRejectOpen(false);
      setRemarks('');
      setActiveTab(action === 'approve' ? 'approved' : 'rejected');
      setSelectedId(selected.id);
      setToast(
        action === 'approve'
          ? `${selected.name} approved. Vendor requests are now available.`
          : `${selected.name} rejected. The client has been notified.`,
      );
      await refresh();
    } catch (cause) {
      console.error('Failed to save package review.', cause);
      setError(cause instanceof Error ? cause.message : 'Failed to save package review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] flex font-sans antialiased text-slate-800">
      <Sidebar />
      <main className="flex-1 p-6 md:p-8 lg:p-10 max-w-7xl mx-auto space-y-6">
        <header className="space-y-1">
          <h1 className="font-serif text-3xl md:text-4xl font-bold tracking-tight text-slate-900">
            Package approvals
          </h1>
          <p className="text-slate-500 text-sm">
            Approve client requests before vendors can respond. The booking confirms after every selected vendor accepts.
          </p>
        </header>

        {toast && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{toast}</p>}
        {error && (
          <div role="alert" className="flex items-center justify-between rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            <span>{error}</span>
            <button type="button" onClick={() => void refresh()} className="font-semibold underline">Retry</button>
          </div>
        )}

        <nav className="flex items-center gap-6 border-b border-gray-200 text-sm pt-2" aria-label="Package status">
          {(['waiting', 'approved', 'rejected'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                setSelectedId(packages.find((item) => item.status === tab)?.id ?? null);
              }}
              className={`pb-3 font-medium transition-colors ${activeTab === tab ? 'text-emerald-700 border-b-2 border-green-500 font-semibold' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {tab[0].toUpperCase() + tab.slice(1)} ({counts[tab]})
            </button>
          ))}
        </nav>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <section className="lg:col-span-5 overflow-hidden rounded-lg border border-gray-100 bg-white shadow-2xs">
            {loading && <p className="p-8 text-center text-sm text-slate-500">Loading package requests…</p>}
            {!loading && queue.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`block w-full border-b border-slate-100 p-4 text-left last:border-0 ${selected?.id === item.id ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span>
                    <span className="block font-semibold text-slate-900">{item.eventName}</span>
                    <span className="mt-1 block text-xs text-slate-500">{item.clientName} · {item.eventDate}</span>
                  </span>
                  <span className="whitespace-nowrap text-xs font-medium text-slate-700">{money(item.total)}</span>
                </span>
                <span className="mt-2 block text-xs text-slate-500">{item.items.length} package item(s) · {item.packageStatus.replace('_', ' ')}</span>
              </button>
            ))}
            {!loading && queue.length === 0 && <p className="p-10 text-center text-sm text-slate-500">No packages in the {activeTab} queue.</p>}
          </section>

          <section className="lg:col-span-7 rounded-lg border border-gray-100 bg-white p-5 shadow-2xs">
            {selected ? (
              <div className="space-y-5">
                <header className="border-b border-slate-100 pb-3">
                  <h2 className="font-serif text-2xl font-bold text-slate-900">{selected.name}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {selected.eventName} · {selected.eventDate}
                    {selected.venue ? ` · ${selected.venue}` : ''}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Requested by {selected.clientName}</p>
                </header>

                <div>
                  <h3 className="font-serif text-lg font-bold text-slate-900">Selected vendors</h3>
                  <ul className="mt-2 divide-y divide-slate-100">
                    {selected.items.map((item, index) => (
                      <li key={`${item.vendor_id}-${index}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="text-slate-700">{item.vendor_name} · {item.service_name} × {item.quantity}</span>
                        <span className="whitespace-nowrap font-medium text-slate-900">{money(item.agreed_price * item.quantity)}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-sm font-semibold">
                    <span>Total</span><span>{money(selected.total)}</span>
                  </p>
                </div>

                <div>
                  <h3 className="font-serif text-lg font-bold text-slate-900">Vendor responses</h3>
                  <ul className="mt-2 space-y-1">
                    {selected.requests.map((request) => (
                      <li key={request.request_id} className="flex justify-between gap-3 text-xs">
                        <span className="text-slate-600">{request.vendor_name}</span>
                        <span className="font-medium text-slate-700">{request.request_status.replace('_', ' ')}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="font-serif text-lg font-bold text-slate-900">Review history</h3>
                  {selected.history.length ? (
                    <ol className="mt-2 space-y-2">
                      {selected.history.map((entry, index) => (
                        <li key={`${entry.created_at}-${index}`} className="rounded-md bg-slate-50 px-3 py-2 text-xs">
                          <p className="font-semibold text-slate-800">{entry.action.replace('_', ' ')} · {new Date(entry.created_at).toLocaleString()}</p>
                          {entry.remarks && <p className="mt-1 whitespace-pre-wrap text-slate-600">{entry.remarks}</p>}
                        </li>
                      ))}
                    </ol>
                  ) : <p className="mt-2 text-xs text-slate-500">No previous review actions.</p>}
                </div>

                {activeTab === 'waiting' && (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <button type="button" disabled={busy} onClick={() => void decide('approve', null)} className="rounded-md bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                      {busy ? 'Saving…' : 'Approve package'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setRemarks('');
                        setRejectOpen(true);
                      }}
                      className="rounded-md border border-rose-200 px-5 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      Reject with reason
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="p-8 text-center text-sm text-slate-500">Select a package request to review.</p>
            )}
          </section>
        </div>
      </main>

      {rejectOpen && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="package-reject-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h2 id="package-reject-title" className="font-serif text-xl font-bold text-slate-900">Reject package request</h2>
            <p className="mt-1 text-xs text-slate-500">The client will receive this reason and it will be saved to review history.</p>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Reason</span>
              <textarea value={remarks} onChange={(event) => setRemarks(event.target.value)} maxLength={2000} rows={4} className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none" />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setRejectOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs text-slate-700">Cancel</button>
              <button type="button" disabled={busy || !remarks.trim()} onClick={() => void decide('reject', remarks.trim())} className="rounded-md bg-rose-700 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {busy ? 'Saving…' : 'Reject package'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
