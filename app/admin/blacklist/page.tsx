'use client';

import { useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type BlacklistStatus = 'Blacklisted' | 'Ban lifted';

interface BlacklistRow {
  vendor: string;
  category: string;
  reason: string;
  addedBy: string;
  date: string;
  status: BlacklistStatus;
}

const initialRows: BlacklistRow[] = [
  { vendor: 'Quick Snap Studi', category: 'Photography · Colombo', reason: 'No-show at 2 events in Sept', addedBy: 'Shehan G.', date: '30 Sep', status: 'Blacklisted' as BlacklistStatus },
  { vendor: 'Royal Tents LK', category: 'Equipment hire · Galle', reason: 'Fake business registration', addedBy: 'Shehan G.', date: '14 Aug', status: 'Blacklisted' as BlacklistStatus },
  { vendor: 'DJ Ravi', category: 'Sound · Kurunegala', reason: 'Harassment complaint (upheld)', addedBy: 'Shehan C.', date: '2 Jul', status: 'Blacklisted' as BlacklistStatus },
  { vendor: 'Sunset Caterers', category: 'Catering · Matara', reason: 'Late payments to staff (resolved)', addedBy: 'Shehan G.', date: '10 May', status: 'Ban lifted' as BlacklistStatus },
];

const vendorOptions = [
  { name: 'Ceylon Spice Caterers', category: 'Catering · Negombo' },
  { name: 'Blue Lotus Sounds', category: 'Sound and lights · Kandy' },
  { name: 'Araliya Florals', category: 'Decoration · Galle' },
  { name: 'Lens & Light Studio', category: 'Photography · Colombo' },
];

const blacklistReasons = [
  'No-show at event(s)',
  'Fake business registration',
  'Harassment / policy violation',
  'Late payments / unresolved dispute',
  'Other',
];

export default function BlacklistPage() {
  const [rows, setRows] = useState(initialRows);
  const [filter, setFilter] = useState<'All' | BlacklistStatus>('All');
  const [liftTarget, setLiftTarget] = useState<BlacklistRow | null>(null);
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [selectedVendor, setSelectedVendor] = useState('');
  const [customVendor, setCustomVendor] = useState('');
  const [reason, setReason] = useState(blacklistReasons[0]);
  const [details, setDetails] = useState('');

  const visibleRows = rows.filter((row) =>
    (filter === 'All' || row.status === filter) &&
    `${row.vendor} ${row.category} ${row.reason}`.toLowerCase().includes(search.toLowerCase())
  );

  const closeAddModal = () => {
    setIsAddOpen(false);
    setSelectedVendor('');
    setCustomVendor('');
    setReason(blacklistReasons[0]);
    setDetails('');
  };

  const submitBlacklist = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const vendor = selectedVendor === 'other' ? customVendor.trim() : selectedVendor;
    if (!vendor) return;

    const matchingVendor = vendorOptions.find((option) => option.name === vendor);
    const existing = rows.find((row) => row.vendor.toLowerCase() === vendor.toLowerCase());
    const today = new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
    const nextRow: BlacklistRow = {
      vendor,
      category: matchingVendor?.category ?? existing?.category ?? 'Vendor · Location not specified',
      reason: details.trim() ? `${reason} — ${details.trim()}` : reason,
      addedBy: 'Shehan G.',
      date: today,
      status: 'Blacklisted',
    };

    setRows((current) => {
      const alreadyListed = current.some((row) => row.vendor.toLowerCase() === vendor.toLowerCase());
      return alreadyListed
        ? current.map((row) => row.vendor.toLowerCase() === vendor.toLowerCase() ? nextRow : row)
        : [nextRow, ...current];
    });
    setFilter('Blacklisted');
    setSearch('');
    closeAddModal();
  };

  return (
    <WorkspacePageLayout
      title="Blacklist"
      description="Blacklisted vendors are hidden from search and cannot receive new packages."
    >
      <div className="-mt-1 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {(['All', 'Blacklisted', 'Ban lifted'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${filter === item ? 'bg-[var(--color-primary-tint)] text-[var(--color-primary-pressed)]' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search vendors" className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[var(--color-primary)]" />
        </div>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--background)] px-4 py-3 text-xs text-[var(--ink-muted)]">
        <span>Existing bookings stay active. Clients are told if a vendor on their package is blacklisted.</span>
        <button type="button" onClick={() => setIsAddOpen(true)} className="ml-3 shrink-0 rounded-md bg-[var(--color-primary-pressed)] px-3 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">
          + Blacklist a vendor
        </button>
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-2.5">Vendor</th><th className="px-4 py-2.5">Reason</th><th className="px-4 py-2.5">Added by</th><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Status</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleRows.map((row) => (
              <tr key={row.vendor} className="hover:bg-slate-50/70">
                <td className="px-4 py-3"><p className="font-semibold text-[var(--color-ink)]">{row.vendor}</p><p className="mt-0.5 text-xs text-slate-500">{row.category}</p></td>
                <td className="px-4 py-3 text-slate-600">{row.reason}</td>
                <td className="px-4 py-3 text-slate-600">{row.addedBy}</td>
                <td className="px-4 py-3 text-slate-600">{row.date}</td>
                <td className="px-4 py-3">
                  {row.status === 'Blacklisted' ? (
                    <div className="flex items-center gap-3">
                      <span className="rounded-full bg-[var(--color-error-tint)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-error)]">Blacklisted</span>
                      <button type="button" onClick={() => setLiftTarget(row)} className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">Lift ban</button>
                    </div>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">Ban lifted</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {isAddOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4"
          onMouseDown={(event) => event.target === event.currentTarget && closeAddModal()}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="blacklist-modal-title"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="blacklist-modal-title" className="font-sans text-xl font-semibold text-[var(--color-ink)]">
                  Blacklist a vendor
                </h2>
                <p className="mt-1 text-xs text-slate-500">The vendor will be hidden from search and new packages.</p>
              </div>
              <button type="button" aria-label="Close" onClick={closeAddModal} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100">
                <X size={17} />
              </button>
            </div>

            <form onSubmit={submitBlacklist}>
              <div className="mt-4 space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Vendor
                  <select
                    required
                    value={selectedVendor}
                    onChange={(event) => setSelectedVendor(event.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"
                  >
                    <option value="" disabled>Select vendor</option>
                    {vendorOptions.map((option) => (
                      <option key={option.name} value={option.name}>{option.name} · {option.category}</option>
                    ))}
                    <option value="other">Other · enter vendor name</option>
                  </select>
                </label>

                {selectedVendor === 'other' && (
                  <label className="block text-xs font-semibold text-slate-700">
                    Vendor name
                    <input
                      required
                      autoFocus
                      value={customVendor}
                      onChange={(event) => setCustomVendor(event.target.value)}
                      placeholder="Enter vendor name"
                      className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"
                    />
                  </label>
                )}

                <label className="block text-xs font-semibold text-slate-700">
                  Reason
                  <select
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    className="mt-1.5 h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"
                  >
                    {blacklistReasons.map((item) => <option key={item}>{item}</option>)}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700">
                  Additional details (optional)
                  <textarea
                    value={details}
                    onChange={(event) => setDetails(event.target.value)}
                    rows={3}
                    placeholder="Add context for the history or audit record..."
                    className="mt-1.5 w-full resize-none rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"
                  />
                </label>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={closeAddModal} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  Cancel
                </button>
                <button type="submit" className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">
                  Confirm blacklist
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {liftTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4" onMouseDown={(event) => event.target === event.currentTarget && setLiftTarget(null)}>
          <section role="dialog" aria-modal="true" className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between">
              <h2 className="font-sans text-lg font-semibold text-[var(--color-ink)]">Lift ban confirmation</h2>
              <button type="button" aria-label="Close" onClick={() => setLiftTarget(null)} className="text-slate-400"><X size={17} /></button>
            </div>
            <p className="mt-2 text-sm text-slate-600">Lift the ban for <strong>{liftTarget.vendor}</strong>? They will become visible again.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setLiftTarget(null)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Cancel</button>
              <button type="button" onClick={() => { setRows((current) => current.map((row) => row.vendor === liftTarget.vendor ? { ...row, status: 'Ban lifted' } : row)); setLiftTarget(null); }} className="rounded-md bg-[var(--color-primary-pressed)] px-4 py-2 text-xs font-semibold text-white">Lift ban</button>
            </div>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
