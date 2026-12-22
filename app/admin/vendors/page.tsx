'use client';

import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type VendorStatus = 'waiting' | 'approved' | 'rejected';

interface Vendor {
  id: number;
  name: string;
  category: string;
  location: string;
  owner: string;
  nic: string;
  registration: string;
  bank: string;
  submitted: string;
  status: VendorStatus;
  moreDocumentsRequested?: boolean;
  rejectionReason?: string;
}

const vendors: Vendor[] = [
  { id: 1, name: 'Ceylon Spice Caterers', category: 'Catering', location: 'Negombo · Western Province', owner: 'Priyanka Jayawardena', nic: '198754301234', registration: 'PV 00123456', bank: 'Commercial Bank · 4521', submitted: '2 h ago', status: 'waiting' },
  { id: 2, name: 'Blue Lotus Sounds', category: 'Sound and lights', location: 'Kandy · Central Province', owner: 'Amal Fernando', nic: '199312345678', registration: 'PV 00984521', bank: 'HNB · 8810', submitted: 'Yesterday', status: 'waiting' },
  { id: 3, name: 'Araliya Florals', category: 'Decoration', location: 'Galle · Southern Province', owner: 'Nadeesha Silva', nic: '198845679012', registration: 'PV 00451239', bank: 'Sampath · 2234', submitted: '3 days ago', status: 'waiting' },
  { id: 4, name: 'Lens & Light Studio', category: 'Photography', location: 'Colombo · Western Province', owner: 'Malith Perera', nic: '199078965432', registration: 'PV 00892314', bank: 'People’s Bank · 0192', submitted: 'Yesterday', status: 'approved' },
];

export default function VendorsPage() {
  const [activeTab, setActiveTab] = useState<VendorStatus>('waiting');
  const [selectedId, setSelectedId] = useState(1);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestedDocuments, setRequestedDocuments] = useState<string[]>([
    'Business Registration Certificate',
  ]);
  const [requestNote, setRequestNote] = useState('');
  const [vendorList, setVendorList] = useState(vendors);
  const [reason, setReason] = useState('Documents do not match the business name');
  const [details, setDetails] = useState('The BRN certificate is for "Lens and Light (Pvt) Ltd". Please upload the matching certificate.');

  const queue = vendorList.filter((vendor) => vendor.status === activeTab);
  const selected = queue.find((vendor) => vendor.id === selectedId) ?? queue[0];

  const tabCount = (status: VendorStatus) => vendorList.filter((vendor) => vendor.status === status).length;
  const selectTab = (status: VendorStatus) => {
    setActiveTab(status);
    const first = vendorList.find((vendor) => vendor.status === status);
    if (first) setSelectedId(first.id);
  };

  return (
    <WorkspacePageLayout
      title="Vendor approval"
      description="Check documents before a vendor goes live on the marketplace."
    >
      <div className="-mt-1 flex gap-6 border-b border-slate-200">
        {(['waiting', 'approved', 'rejected'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => selectTab(tab)}
            className={`pb-2.5 text-sm transition-colors ${activeTab === tab ? 'border-b-2 border-[var(--color-primary)] font-semibold text-[var(--color-primary-pressed)]' : 'text-slate-500 hover:text-[var(--ink-muted)]'}`}
          >
            {tab[0].toUpperCase() + tab.slice(1)} ({tabCount(tab)})
          </button>
        ))}
      </div>

      <section className="grid min-h-[440px] grid-cols-1 gap-3 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          {queue.map((vendor) => (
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
          {queue.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">No vendors in this queue.</p>}
        </div>

        {selected && (
          <article className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-serif text-2xl font-bold text-slate-900">{selected.name}</h2>
                {selected.moreDocumentsRequested && (
                  <span className="mt-2 inline-flex rounded-full bg-[var(--color-primary-tint)] px-2.5 py-1 text-[10px] font-semibold text-[var(--color-primary-pressed)]">
                    More documents requested
                  </span>
                )}
              </div>
              {selected.status === 'rejected' && selected.rejectionReason && (
                <p className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  Rejected: {selected.rejectionReason}
                </p>
              )}
              <button type="button" className="text-xs font-medium text-emerald-700">View public profile</button>
            </div>

            <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-2 py-4 text-sm tabular-nums">
              {[
                ['Category', selected.category],
                ['Owner', selected.owner],
                ['NIC', selected.nic],
                ['Business registration', selected.registration],
                ['Location', selected.location],
                ['Bank account', selected.bank],
              ].map(([label, value]) => (
                <span key={label} className="contents">
                  <dt className="text-slate-500">{label}</dt>
                  <dd className="text-right text-slate-700">{value}</dd>
                </span>
              ))}
            </dl>

            <h3 className="font-serif text-lg font-bold text-slate-900">Documents</h3>
            <div className="mt-2 overflow-hidden rounded-md border border-slate-100">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr><th className="px-3 py-2">Document</th><th className="px-3 py-2">Uploaded</th><th className="px-3 py-2">Check</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ['NIC (front and back)', '23 Oct', 'Matches', 'emerald'],
                    ['Business registration certificate', '23 Oct', 'Valid', 'emerald'],
                    ['Food safety licence', '23 Oct', 'Expires Jan 2027', 'amber'],
                  ].map(([name, date, check, tone]) => (
                    <tr key={name}>
                      <td className="px-3 py-2.5 text-slate-700">{name}</td>
                      <td className="px-3 py-2.5 tabular-nums text-slate-500">{date}</td>
                      <td className="px-3 py-2.5">
                        <span className={`rounded-full px-2 py-1 text-[10px] font-medium ${tone === 'emerald' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-700'}`}>{check}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeTab === 'waiting' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setVendorList((current) =>
                      current.map((vendor) =>
                        vendor.id === selected.id ? { ...vendor, status: 'approved' } : vendor
                      )
                    );
                    setActiveTab('waiting');
                  }}
                  className="rounded-md bg-[var(--color-primary-pressed)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary)]"
                >
                  Approve vendor
                </button>
                <button type="button" onClick={() => setRejectOpen(true)} className="rounded-md border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-[var(--color-primary-pressed)] hover:bg-[var(--color-primary-tint)]">Reject with reason</button>
                <button type="button" onClick={() => setRequestOpen(true)} className="rounded-md border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:border-emerald-200 hover:bg-[var(--color-primary-tint)]">Ask for more documents</button>
              </div>
            )}
          </article>
        )}
      </section>

      {requestOpen && selected && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-[1px]"
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && setRequestOpen(false)}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="document-request-title"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 id="document-request-title" className="font-serif text-xl font-bold text-slate-900">
                  Request additional documents
                </h2>
                <p className="mt-1 text-xs text-slate-500">Send a clear checklist to {selected.name}.</p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setRequestOpen(false)}
                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X size={17} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                'Business Registration Certificate',
                'NIC Copy',
                'Bank Statement / Passbook',
                'Food Safety / Trade Licence',
              ].map((documentName) => (
                <label
                  key={documentName}
                  className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 px-3 py-2.5 text-xs text-slate-700 hover:border-emerald-200"
                >
                  <input
                    type="checkbox"
                    checked={requestedDocuments.includes(documentName)}
                    onChange={(event) => {
                      setRequestedDocuments((current) =>
                        event.target.checked
                          ? [...current, documentName]
                          : current.filter((item) => item !== documentName)
                      );
                    }}
                    className="mt-0.5 h-3.5 w-3.5 accent-[var(--color-primary)]"
                  />
                  <span>{documentName}</span>
                </label>
              ))}
            </div>

            <label className="mt-3 block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-700">Note (optional)</span>
              <textarea
                value={requestNote}
                onChange={(event) => setRequestNote(event.target.value)}
                rows={3}
                placeholder="Add a short message for the vendor..."
                className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-[var(--color-primary)] focus:outline-none"
              />
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRequestOpen(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setVendorList((current) =>
                    current.map((vendor) =>
                      vendor.id === selected.id
                        ? { ...vendor, moreDocumentsRequested: true }
                        : vendor
                    )
                  );
                  setRequestOpen(false);
                }}
                className="rounded-md bg-[var(--color-primary-pressed)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary)]"
              >
                Send request
              </button>
            </div>
          </section>
        </div>
      )}

      {rejectOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-[1px]" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setRejectOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="reject-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between">
              <h2 id="reject-title" className="font-serif text-2xl font-bold text-slate-900">Reject with a reason</h2>
              <button type="button" aria-label="Close" onClick={() => setRejectOpen(false)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X size={17} /></button>
            </div>
            <p className="mt-1 text-xs text-slate-500">The reason is sent to the vendor and saved in the audit log.</p>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Reason</span>
                <div className="relative">
                  <select value={reason} onChange={(event) => setReason(event.target.value)} className="w-full appearance-none rounded-md border border-slate-300 px-3 py-2 pr-8 text-xs text-slate-800 focus:border-green-500 focus:outline-none">
                    <option>Documents do not match the business name</option>
                    <option>Vendor insurance or safety compliance missing</option>
                    <option>Bank account verification issue</option>
                    <option>Other operational concern</option>
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute right-3 top-2.5 text-slate-400" />
                </div>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Details (shown to them)</span>
                <textarea value={details} onChange={(event) => setDetails(event.target.value)} rows={3} className="w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-green-500 focus:outline-none" />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!selected) return;
                  setVendorList((current) => current.map((vendor) =>
                    vendor.id === selected.id
                      ? { ...vendor, status: 'rejected', rejectionReason: `${reason}: ${details.trim()}` }
                      : vendor
                  ));
                  setActiveTab('rejected');
                  setSelectedId(selected.id);
                  setRejectOpen(false);
                }}
                className="rounded-md bg-green-500 px-5 py-2 text-xs font-semibold text-white hover:bg-green-600"
              >
                Reject
              </button>
            </div>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
