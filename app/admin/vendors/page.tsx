'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type ReviewStatus = 'waiting' | 'approved' | 'rejected';
type ReviewAction = 'approve' | 'reject' | 'request_changes';

interface ReviewHistoryItem {
  action: string;
  remarks: string | null;
  created_at: string;
}

interface Vendor {
  id: string;
  name: string;
  category: string;
  location: string;
  owner: string;
  submitted: string;
  status: ReviewStatus;
  verificationStatus: string;
}

interface VendorDetails {
  vendorId: string;
  businessRegistrationNumber: string;
  maskedNicNumber: string | null;
  identityDocumentAvailable: boolean;
  history: ReviewHistoryItem[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function joinedRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return isRecord(value[0]) ? value[0] : null;
  return isRecord(value) ? value : null;
}

function mapVendor(value: unknown): Vendor | null {
  if (!isRecord(value)) return null;
  const category = joinedRecord(value.service_categories);
  const owner = joinedRecord(value.users);
  const verificationStatus = value.verification_status;
  const status =
    verificationStatus === 'verified'
      ? 'approved'
      : verificationStatus === 'rejected'
        ? 'rejected'
        : verificationStatus === 'pending' || verificationStatus === 'under_review'
          ? 'waiting'
          : null;

  if (
    typeof value.vendor_id !== 'string' ||
    typeof value.business_name !== 'string' ||
    typeof verificationStatus !== 'string' ||
    !status
  ) {
    return null;
  }

  return {
    id: value.vendor_id,
    name: value.business_name,
    category:
      typeof category?.category_name === 'string'
        ? category.category_name
        : 'Uncategorized',
    location: typeof value.district === 'string' ? value.district : 'Not provided',
    owner: typeof owner?.full_name === 'string' ? owner.full_name : 'Not provided',
    submitted:
      typeof value.created_at === 'string'
        ? new Date(value.created_at).toLocaleDateString()
        : 'Date unavailable',
    status,
    verificationStatus,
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

export default function VendorsPage() {
  const [activeTab, setActiveTab] = useState<ReviewStatus>('waiting');
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [details, setDetails] = useState<VendorDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dialogAction, setDialogAction] = useState<Exclude<ReviewAction, 'approve'> | null>(null);
  const [remarks, setRemarks] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await readData(
        await fetch('/api/manager/vendors', {
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        }),
      );
      if (!Array.isArray(data.vendors)) {
        throw new Error('The Manager API returned an invalid vendor list.');
      }
      setVendors(data.vendors.map(mapVendor).filter((vendor): vendor is Vendor => vendor !== null));
    } catch (cause) {
      console.error('Failed to load vendor registrations.', cause);
      setError(cause instanceof Error ? cause.message : 'Failed to load vendor registrations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => void refresh());
    return () => window.cancelAnimationFrame(frame);
  }, [refresh]);

  const queue = useMemo(
    () => vendors.filter((vendor) => vendor.status === activeTab),
    [vendors, activeTab],
  );
  const selected = queue.find((vendor) => vendor.id === selectedId) ?? queue[0] ?? null;
  const selectedDetails =
    selected && details?.vendorId === selected.id ? details : null;
  const selectedVendorId = selected?.id ?? null;

  useEffect(() => {
    if (!selectedVendorId) return;

    const controller = new AbortController();
    void (async () => {
      try {
        const data = await readData(
          await fetch(`/api/manager/vendors/${encodeURIComponent(selectedVendorId)}`, {
            cache: 'no-store',
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }),
        );
        if (!isRecord(data.vendor) || !Array.isArray(data.reviewHistory)) {
          throw new Error('The Manager API returned invalid vendor details.');
        }
        setDetails({
          vendorId: selectedVendorId,
          businessRegistrationNumber:
            typeof data.vendor.business_registration_number === 'string'
              ? data.vendor.business_registration_number
              : 'Not provided',
          maskedNicNumber:
            typeof data.vendor.masked_nic_number === 'string'
              ? data.vendor.masked_nic_number
              : null,
          identityDocumentAvailable: data.vendor.identity_document_available === true,
          history: data.reviewHistory.filter(
            (item): item is ReviewHistoryItem =>
              isRecord(item) &&
              typeof item.action === 'string' &&
              typeof item.created_at === 'string' &&
              (item.remarks === null || typeof item.remarks === 'string'),
          ),
        });
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        console.error('Failed to load vendor review details.', cause);
        setError(cause instanceof Error ? cause.message : 'Failed to load vendor details.');
      }
    })();
    return () => controller.abort();
  }, [selectedVendorId]);

  const counts = {
    waiting: vendors.filter((vendor) => vendor.status === 'waiting').length,
    approved: vendors.filter((vendor) => vendor.status === 'approved').length,
    rejected: vendors.filter((vendor) => vendor.status === 'rejected').length,
  };

  const submitReview = async (action: ReviewAction, reviewRemarks: string | null) => {
    if (!selected || busy) return;
    setBusy(true);
    setError(null);
    try {
      await readData(
        await fetch(`/api/manager/vendors/${encodeURIComponent(selected.id)}/review`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, remarks: reviewRemarks }),
        }),
      );
      setDialogAction(null);
      setRemarks('');
      setActiveTab(action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'waiting');
      setSelectedId(selected.id);
      setToast(
        action === 'approve'
          ? `${selected.name} approved.`
          : action === 'reject'
            ? `${selected.name} rejected.`
            : `Changes requested from ${selected.name}.`,
      );
      await refresh();
    } catch (cause) {
      console.error('Failed to save vendor review.', cause);
      setError(cause instanceof Error ? cause.message : 'Failed to save vendor review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspacePageLayout
      title="Vendor approval"
      description="Review vendor registrations and keep decisions, notifications, and history in the database."
    >
      {toast && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {toast}
        </p>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <span>{error}</span>
          <button type="button" onClick={() => void refresh()} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}

      <div className="-mt-1 flex gap-6 border-b border-slate-200">
        {(['waiting', 'approved', 'rejected'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setActiveTab(tab);
              setSelectedId(vendors.find((vendor) => vendor.status === tab)?.id ?? null);
            }}
            className={`pb-2.5 text-sm transition-colors ${activeTab === tab ? 'border-b-2 border-[var(--color-primary)] font-semibold text-[var(--color-primary-pressed)]' : 'text-slate-500 hover:text-[var(--ink-muted)]'}`}
          >
            {tab[0].toUpperCase() + tab.slice(1)} ({counts[tab]})
          </button>
        ))}
      </div>

      <section className="grid min-h-[440px] grid-cols-1 gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          {loading && <p className="px-4 py-8 text-center text-sm text-slate-500">Loading registrations…</p>}
          {!loading && queue.map((vendor) => (
            <button
              key={vendor.id}
              type="button"
              onClick={() => setSelectedId(vendor.id)}
              className={`flex w-full items-center gap-3 border-b border-slate-100 px-3 py-3 text-left transition-colors last:border-b-0 ${selected?.id === vendor.id ? 'border-l-4 border-l-[var(--color-primary)] bg-[var(--color-primary-tint)]' : 'border-l-4 border-l-transparent hover:bg-slate-50'}`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">
                {vendor.name.split(' ').map((word) => word[0]).slice(0, 2).join('')}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-800">{vendor.name}</span>
                <span className="mt-0.5 block truncate text-xs text-slate-500">{vendor.category} · {vendor.submitted}</span>
              </span>
              {selected?.id === vendor.id && <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-[var(--color-primary-pressed)]">Selected</span>}
            </button>
          ))}
          {!loading && queue.length === 0 && (
            <p className="px-4 py-8 text-center text-sm text-slate-500">No vendors in this queue.</p>
          )}
        </div>

        {selected && (
          <article className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-serif text-2xl font-bold text-slate-900">{selected.name}</h2>
                <p className="mt-1 text-xs text-slate-500">{selected.category} · {selected.location}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">
                {selected.verificationStatus.replace('_', ' ')}
              </span>
            </div>

            <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2 py-4 text-sm">
              <dt className="text-slate-500">Owner</dt>
              <dd className="text-right text-slate-700">{selected.owner}</dd>
              <dt className="text-slate-500">Business registration</dt>
              <dd className="text-right text-slate-700">
                {selectedDetails?.businessRegistrationNumber ?? 'Loading…'}
              </dd>
              <dt className="text-slate-500">NIC</dt>
              <dd className="text-right text-slate-700">{selectedDetails?.maskedNicNumber ?? 'Not provided'}</dd>
              <dt className="text-slate-500">Submitted</dt>
              <dd className="text-right text-slate-700">{selected.submitted}</dd>
            </dl>

            <div className="border-t border-slate-100 pt-3">
              <h3 className="font-serif text-lg font-bold text-slate-900">Identity evidence</h3>
              {selectedDetails?.identityDocumentAvailable ? (
                <a
                  href={`/api/manager/vendors/${encodeURIComponent(selected.id)}/evidence`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex text-sm font-medium text-emerald-700 underline"
                >
                  Open submitted document
                </a>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No document uploaded; the registration used a NIC number.</p>
              )}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="font-serif text-lg font-bold text-slate-900">Review history</h3>
              {selectedDetails?.history.length ? (
                <ol className="mt-2 space-y-2">
                  {selectedDetails.history.map((item, index) => (
                    <li key={`${item.created_at}-${index}`} className="rounded-md bg-slate-50 px-3 py-2 text-xs">
                      <p className="font-semibold text-slate-800">
                        {item.action.replace('_', ' ')} · {new Date(item.created_at).toLocaleString()}
                      </p>
                      {item.remarks && <p className="mt-1 whitespace-pre-wrap text-slate-600">{item.remarks}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No previous review actions.</p>
              )}
            </div>

            {activeTab === 'waiting' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !selectedDetails}
                  onClick={() => void submitReview('approve', null)}
                  className="rounded-md bg-[var(--color-primary-pressed)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary)] disabled:opacity-50"
                >
                  Approve vendor
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setRemarks('');
                    setDialogAction('reject');
                  }}
                  className="rounded-md border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Reject with reason
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setRemarks('');
                    setDialogAction('request_changes');
                  }}
                  className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:border-emerald-200 hover:bg-[var(--color-primary-tint)] disabled:opacity-50"
                >
                  Request changes
                </button>
              </div>
            )}
          </article>
        )}
      </section>

      {dialogAction && selected && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-[1px]">
          <section role="dialog" aria-modal="true" aria-labelledby="vendor-review-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <h2 id="vendor-review-title" className="font-serif text-xl font-bold text-slate-900">
              {dialogAction === 'reject' ? 'Reject vendor registration' : 'Request registration changes'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              This message will be sent to {selected.name} and saved in the review history.
            </p>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                {dialogAction === 'reject' ? 'Reason' : 'Changes needed'}
              </span>
              <textarea
                autoFocus
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
                maxLength={2000}
                rows={4}
                className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-emerald-500 focus:outline-none"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setDialogAction(null)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !remarks.trim()}
                onClick={() => void submitReview(dialogAction, remarks.trim())}
                className="rounded-md bg-[var(--color-primary-pressed)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary)] disabled:opacity-50"
              >
                {busy ? 'Saving…' : dialogAction === 'reject' ? 'Reject' : 'Send request'}
              </button>
            </div>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
