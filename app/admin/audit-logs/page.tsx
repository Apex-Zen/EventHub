'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

interface AuditLog {
  time: string;
  user: string;
  role: string;
  action: string;
  record: string;
  ip: string;
  daysAgo: number;
  detail: string;
}

const logs: AuditLog[] = [
  { time: '24 Oct, 9:12 am', user: 'Shehan G.', role: 'Event Manager', action: 'Approved package (stage 1)', record: 'Perera–Silva wedding', ip: '112.134.8.21', daysAgo: 0, detail: 'Approved the package after client payment verification.' },
  { time: '24 Oct, 8:55 am', user: 'Shehan G.', role: 'Event Manager', action: 'Released stage 3 · LKR 93,420', record: 'Wickrama birthday', ip: '112.134.8.21', daysAgo: 0, detail: 'Released final vendor payment after event completion.' },
  { time: '23 Oct, 6:40 pm', user: 'Dilini R.', role: 'Staff', action: 'Marked event completed', record: 'Wickrama birthday', ip: '175.157.44.9', daysAgo: 1, detail: 'Event completion was submitted from the staff workspace.' },
  { time: '23 Oct, 3:10 pm', user: 'Dilini R.', role: 'Staff', action: 'Raised incident (high)', record: 'Perera–Silva wedding', ip: '175.157.44.9', daysAgo: 1, detail: 'Incident opened for a vendor arrival delay.' },
  { time: '22 Oct, 11:02 am', user: 'Shehan G.', role: 'Event Manager', action: 'Added staff member', record: 'Nuwan Bandara', ip: '112.134.8.21', daysAgo: 2, detail: 'Sent an invitation to join the event staff workspace.' },
  { time: '30 Sep, 4:18 pm', user: 'Shehan G.', role: 'Event Manager', action: 'Blacklisted vendor', record: 'Quick Snap Studio', ip: '112.134.8.21', daysAgo: 24, detail: 'Vendor blacklisted after repeated no-shows.' },
];

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');
  const [user, setUser] = useState('Everyone');
  const [action, setAction] = useState('All actions');
  const [date, setDate] = useState('Last 7 days');
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const hasFilters = search !== '' || user !== 'Everyone' || action !== 'All actions' || date !== 'Last 7 days';
  const visibleLogs = logs.filter((log) =>
    (user === 'Everyone' || log.user === user) &&
    (action === 'All actions' || log.action.toLowerCase().includes(action.toLowerCase())) &&
    (date === 'All time' || (date === 'Last 7 days' ? log.daysAgo <= 7 : log.daysAgo <= 30)) &&
    `${log.user} ${log.action} ${log.record} ${log.ip}`.toLowerCase().includes(search.toLowerCase())
  );
  const reset = () => { setSearch(''); setUser('Everyone'); setAction('All actions'); setDate('Last 7 days'); };

  return (
    <WorkspacePageLayout title="Audit logs" description="Every approval, payout, ban and setting change. Read only.">
      <div className="flex justify-end"><button type="button" className="rounded-md border border-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-[var(--color-primary-pressed)] hover:bg-emerald-50">Export CSV</button></div>
      <section className="grid gap-3 md:grid-cols-[1fr_180px_200px_180px_auto]">
        <label className="text-xs font-semibold text-slate-700">Search<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Record, user or IP" className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-normal outline-none focus:border-[var(--color-primary)]" /></label>
        <label className="text-xs font-semibold text-slate-700">User<select value={user} onChange={(event) => setUser(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option>Everyone</option><option>Shehan G.</option><option>Dilini R.</option></select></label>
        <label className="text-xs font-semibold text-slate-700">Action<select value={action} onChange={(event) => setAction(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option>All actions</option><option>Approved</option><option>Released</option><option>incident</option><option>staff</option><option>Blacklisted</option></select></label>
        <label className="text-xs font-semibold text-slate-700">Date<select value={date} onChange={(event) => setDate(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option>Last 7 days</option><option>Last 30 days</option><option>All time</option></select></label>
        {hasFilters && <button type="button" onClick={reset} className="mt-6 h-9 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">Reset</button>}
      </section>
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr>{['Time', 'User', 'Action', 'Record', 'IP address'].map((heading) => <th key={heading} className="px-4 py-2.5 font-semibold">{heading}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{visibleLogs.map((log) => <tr key={`${log.time}-${log.action}`} onClick={() => setSelected(log)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setSelected(log); }} role="button" tabIndex={0} className="cursor-pointer hover:bg-emerald-50/40"><td className="px-4 py-3 text-slate-600">{log.time}</td><td className="px-4 py-3"><p className="font-semibold text-slate-800">{log.user}</p><p className="text-xs text-slate-500">{log.role}</p></td><td className="px-4 py-3 text-slate-600">{log.action}</td><td className="px-4 py-3 text-slate-600">{log.record}</td><td className="px-4 py-3 text-slate-600">{log.ip}</td></tr>)}</tbody>
        </table>
        {!visibleLogs.length && <p className="p-6 text-center text-sm text-slate-500">No audit records match these filters.</p>}
      </section>
      {selected && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}><section role="dialog" aria-modal="true" aria-labelledby="audit-detail-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"><div className="flex items-start justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Audit record</p><h2 id="audit-detail-title" className="mt-1 font-sans text-lg font-semibold text-slate-900">{selected.action}</h2></div><button type="button" aria-label="Close details" onClick={() => setSelected(null)} className="text-slate-400"><X size={17} /></button></div><dl className="mt-4 divide-y divide-slate-100 text-sm"><div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">User</dt><dd className="text-right text-slate-700">{selected.user} · {selected.role}</dd></div><div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">Time</dt><dd className="text-right text-slate-700 tabular-nums">{selected.time}</dd></div><div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">Record</dt><dd className="text-right text-slate-700">{selected.record}</dd></div><div className="flex justify-between gap-3 py-2.5"><dt className="text-slate-500">IP address</dt><dd className="text-right text-slate-700 tabular-nums">{selected.ip}</dd></div><div className="py-2.5"><dt className="text-slate-500">Details</dt><dd className="mt-1 text-slate-700">{selected.detail}</dd></div></dl><button type="button" onClick={() => setSelected(null)} className="mt-3 w-full rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Close</button></section></div>}
    </WorkspacePageLayout>
  );
}
