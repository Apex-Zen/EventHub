'use client';

import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type UserStatus = 'Active' | 'Dispute open' | 'Suspended';
type UserRole = 'Clients' | 'Vendors' | 'Staff';

const users = [
  { name: 'Nadeesha Perera', email: 'nadeesha.p@gmail.com', provider: 'Google sign-in', joined: '2 Sep 2026', bookings: 2, status: 'Active' as UserStatus, role: 'Clients' as UserRole },
  { name: 'Roshan Fonseka', email: 'roshan.f@yahoo.com', provider: 'Email', joined: '11 Aug 2026', bookings: 1, status: 'Dispute open' as UserStatus, role: 'Clients' as UserRole },
  { name: 'Dinuka Wickrama', email: 'dinukaw@gmail.com', provider: 'Google sign-in', joined: '3 Jun 2026', bookings: 3, status: 'Active' as UserStatus, role: 'Clients' as UserRole },
  { name: 'Spam account', email: 'win-prize@mail.ru', provider: 'Email', joined: '20 Oct 2026', bookings: 0, status: 'Suspended' as UserStatus, role: 'Clients' as UserRole },
  { name: 'Ceylon Spice Caterers', email: 'contact@ceylonspice.lk', provider: 'Email', joined: '14 Oct 2026', bookings: 8, status: 'Active' as UserStatus, role: 'Vendors' as UserRole },
  { name: 'Dilini Rajapaksa', email: 'dilini@eventhub.lk', provider: 'Email', joined: '21 Sep 2026', bookings: 0, status: 'Active' as UserStatus, role: 'Staff' as UserRole },
];

export default function UsersPage() {
  const [userList, setUserList] = useState(users);
  const [tab, setTab] = useState<'Clients' | 'Vendors' | 'Staff'>('Clients');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'All' | UserStatus>('All');
  const [joined, setJoined] = useState('Any time');
  const [selected, setSelected] = useState<(typeof users)[number] | null>(null);
  const [feedback, setFeedback] = useState('');
  const filtersApplied = tab !== 'Clients' || search !== '' || status !== 'All' || joined !== 'Any time';

  const visibleUsers = userList.filter((user) =>
    user.role === tab &&
    (status === 'All' || user.status === status) &&
    (joined === 'Any time' || (() => {
      const joinedDate = new Date(user.joined);
      const cutoff = new Date();
      if (joined === 'Last 30 days') cutoff.setDate(cutoff.getDate() - 30);
      else cutoff.setMonth(cutoff.getMonth() - 6);
      return !Number.isNaN(joinedDate.getTime()) && joinedDate >= cutoff && joinedDate <= new Date();
    })()) &&
    `${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase())
  );
  const exportUsers = () => {
    const columns = ['Name', 'Email', 'Provider', 'Joined', 'Bookings', 'Status'];
    const rows = visibleUsers.map((user) => [
      user.name, user.email, user.provider, user.joined, String(user.bookings), user.status,
    ]);
    const csv = [columns, ...rows]
      .map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'eventhub-users.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const updateSelectedUserStatus = () => {
    if (!selected) return;
    const updatedStatus: UserStatus = selected.status === 'Suspended' ? 'Active' : 'Suspended';
    const updatedUser = { ...selected, status: updatedStatus };
    setUserList((current) => current.map((user) => user.email === selected.email ? updatedUser : user));
    setSelected(updatedUser);
    setFeedback(`${selected.name} is now ${updatedStatus.toLowerCase()}.`);
  };

  return (
    <WorkspacePageLayout title="Users" description="Every account on EventHub.">
      <div className="-mt-1 flex items-center justify-between gap-3">
        <div className="flex gap-5 border-b border-slate-200">
          {(['Clients', 'Vendors', 'Staff'] as const).map((item) => (
            <button key={item} type="button" onClick={() => setTab(item)} aria-pressed={tab === item} className={`pb-2.5 text-sm ${tab === item ? 'border-b-2 border-[var(--color-primary)] font-semibold text-[var(--color-primary-pressed)]' : 'text-slate-500'}`}>
              {item} ({item === 'Clients' ? '1,284' : item === 'Vendors' ? '151' : '6'})
            </button>
          ))}
        </div>
        {feedback && <p role="status" aria-live="polite" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{feedback}</p>}
        <button type="button" onClick={exportUsers} className="rounded-md border border-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-[var(--color-primary-pressed)] hover:bg-[var(--color-primary-tint)]">Export CSV</button>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_220px_180px_auto]">
        <label className="text-xs font-semibold text-slate-700">Search<div className="relative mt-1.5"><Search size={14} className="absolute left-3 top-2.5 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, email or phone" className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-xs font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]" /></div></label>
        <label className="text-xs font-semibold text-slate-700">Status<select value={status} onChange={(event) => setStatus(event.target.value as 'All' | UserStatus)} className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"><option>All</option><option>Active</option><option>Dispute open</option><option>Suspended</option></select></label>
        <label className="text-xs font-semibold text-slate-700">Joined<select value={joined} onChange={(event) => setJoined(event.target.value)} className="mt-1.5 h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"><option>Any time</option><option>Last 30 days</option><option>Last 6 months</option></select></label>
        {filtersApplied && <button type="button" onClick={() => { setTab('Clients'); setSearch(''); setStatus('All'); setJoined('Any time'); }} className="mt-6 h-9 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">Reset</button>}
      </div>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Email</th><th className="px-4 py-2.5">Joined</th><th className="px-4 py-2.5">Bookings</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Action</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleUsers.map((user) => (
              <tr key={user.email} className="hover:bg-slate-50/70">
                <td className="px-4 py-3"><p className="font-semibold text-[var(--color-ink)]">{user.name}</p><p className="mt-0.5 text-xs text-slate-500">{user.provider}</p></td>
                <td className="px-4 py-3 text-slate-600">{user.email}</td>
                <td className="px-4 py-3 text-slate-600">{user.joined}</td>
                <td className="px-4 py-3 text-slate-600">{user.bookings}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${user.status === 'Active' ? 'bg-[var(--color-primary-tint)] text-[var(--color-primary-pressed)]' : user.status === 'Dispute open' ? 'bg-[var(--color-pending-tint)] text-[var(--color-pending)]' : 'bg-[var(--color-error-tint)] text-[var(--color-error)]'}`}>{user.status}</span></td>
                <td className="px-4 py-3"><button type="button" onClick={() => setSelected(user)} className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">View · {user.status === 'Suspended' ? 'Restore' : 'Suspend'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {selected && (
        <div className="fixed inset-0 z-[80] bg-slate-900/20" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <aside role="dialog" aria-modal="true" className="absolute right-0 top-0 h-full w-full max-w-sm border-l border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">User details</p><h2 className="mt-1 font-sans text-xl font-semibold text-[var(--color-ink)]">{selected.name}</h2></div><button type="button" aria-label="Close" onClick={() => setSelected(null)} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100"><X size={17} /></button></div>
            <dl className="mt-5 divide-y divide-slate-100 text-sm"><div className="flex justify-between py-3"><dt className="text-slate-500">Email</dt><dd className="text-slate-700">{selected.email}</dd></div><div className="flex justify-between py-3"><dt className="text-slate-500">Joined</dt><dd className="text-slate-700 tabular-nums">{selected.joined}</dd></div><div className="flex justify-between py-3"><dt className="text-slate-500">Bookings</dt><dd className="text-slate-700 tabular-nums">{selected.bookings}</dd></div><div className="flex justify-between py-3"><dt className="text-slate-500">Status</dt><dd><span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{selected.status}</span></dd></div></dl>
            <button type="button" onClick={updateSelectedUserStatus} className={`mt-5 w-full rounded-md px-4 py-2 text-xs font-semibold text-white ${selected.status === 'Suspended' ? 'bg-[var(--color-primary)] hover:bg-[var(--color-primary-pressed)]' : 'bg-[var(--color-error)] hover:bg-[var(--color-error)]'}`}>{selected.status === 'Suspended' ? 'Restore account' : 'Suspend account'}</button>
          </aside>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
