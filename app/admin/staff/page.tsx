'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Search, X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type StaffStatus = 'On duty' | 'Off duty' | 'Invite sent' | 'Deactivated';
type StaffRole = 'Event manager' | 'Gate staff' | 'Vendor coordinator' | 'Event staff';

interface StaffMember {
  name: string;
  email: string;
  phone: string;
  events: string[];
  active: string;
  status: StaffStatus;
  role: StaffRole;
}

const initialStaff: StaffMember[] = [
  { name: 'Dilini Rajapaksa', email: 'dilini@eventhub.lk', phone: '077 412 3388', events: ['Perera–Silva wedding'], active: 'Now', status: 'On duty', role: 'Event manager' },
  { name: 'Tharindu Silva', email: 'tharindu@eventhub.lk', phone: '071 220 4410', events: ['Galle Fort Jazz Night'], active: 'Now', status: 'On duty', role: 'Gate staff' },
  { name: 'Amaya Kumari', email: 'amaya@eventhub.lk', phone: '079 900 1123', events: ['Fonseka anniversary'], active: 'Yesterday', status: 'Off duty', role: 'Vendor coordinator' },
  { name: 'Nuwan Bandara', email: 'nuwan@eventhub.lk', phone: '070 118 7785', events: [], active: '21 Oct', status: 'Invite sent', role: 'Event staff' },
  { name: 'Kavindi Perera', email: 'kavindi@eventhub.lk', phone: '078 554 0021', events: [], active: '2 Sep', status: 'Deactivated', role: 'Event staff' },
];

const eventOptions = [
  'Perera–Silva wedding',
  'Galle Fort Jazz Night',
  'Fonseka anniversary',
  'Jayasuriya homecoming',
  'Wickrama birthday',
];

function isStaffMember(value: unknown): value is StaffMember {
  if (typeof value !== 'object' || value === null) return false;
  const member = value as Record<string, unknown>;
  return (
    typeof member.name === 'string' &&
    typeof member.email === 'string' &&
    typeof member.phone === 'string' &&
    Array.isArray(member.events) &&
    member.events.every((event) => typeof event === 'string') &&
    typeof member.active === 'string' &&
    (member.status === 'On duty' ||
      member.status === 'Off duty' ||
      member.status === 'Invite sent' ||
      member.status === 'Deactivated') &&
    (member.role === 'Event manager' ||
      member.role === 'Gate staff' ||
      member.role === 'Vendor coordinator' ||
      member.role === 'Event staff')
  );
}

export default function StaffPage() {
  const [staff, setStaff] = useState(initialStaff);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | StaffStatus>('All');
  const [addOpen, setAddOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState<{ role: StaffRole; event: string }>({ role: 'Event staff', event: '' });
  const [invite, setInvite] = useState({ name: '', email: '', phone: '', event: '' });
  const [feedback, setFeedback] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  const showFeedback = (message: string, isError = false) => {
    setFeedback(message);
    setFeedbackIsError(isError);
  };

  const saveStaff = (updatedStaff: StaffMember[]): boolean => {
    try {
      window.localStorage.setItem('eventhub_staff', JSON.stringify(updatedStaff));
      setStaff(updatedStaff);
      return true;
    } catch {
      showFeedback('Staff changes could not be saved in this browser.', true);
      return false;
    }
  };

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const savedStaff = window.localStorage.getItem('eventhub_staff');
        if (savedStaff) {
          const parsed: unknown = JSON.parse(savedStaff);
          if (!Array.isArray(parsed)) throw new Error('Saved staff data is not a list.');
          setStaff(parsed.filter(isStaffMember));
        }
      } catch (error) {
        setFeedback(error instanceof Error ? error.message : 'Saved staff data could not be loaded.');
        setFeedbackIsError(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const handleStaffAction = (member: StaffMember) => {
    if (member.status === 'Invite sent') {
      const saved = saveStaff(staff.map((item) =>
        item.email === member.email ? { ...item, active: 'Now' } : item
      ));
      if (saved) showFeedback(`Invite resent to ${member.email}.`);
      return;
    }
    if (member.status === 'Deactivated') {
      const saved = saveStaff(staff.map((item) =>
        item.email === member.email ? { ...item, status: 'Off duty', active: 'Now' } : item
      ));
      if (saved) showFeedback(`${member.name} reactivated and set to off duty.`);
      return;
    }
    setEditingStaff(member);
    setEditForm({ role: member.role, event: member.events[0] ?? '' });
    showFeedback('');
  };

  const saveStaffAssignment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingStaff) return;
    const saved = saveStaff(staff.map((member) =>
      member.email === editingStaff.email
        ? { ...member, role: editForm.role, events: editForm.event ? [editForm.event] : [] }
        : member
    ));
    if (saved) showFeedback(`Staff updated for ${editingStaff.name}.`);
    setEditingStaff(null);
  };

  const visibleStaff = staff.filter((member) =>
    (statusFilter === 'All' || member.status === statusFilter) &&
    `${member.name} ${member.email} ${member.phone}`.toLowerCase().includes(search.toLowerCase())
  );
  const activeCount = staff.filter((member) => member.status === 'On duty' || member.status === 'Off duty').length;

  return (
    <WorkspacePageLayout title="Staff" description="Company staff who run events on the day.">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ['Active staff', activeCount, ''],
          ['On duty today', '2', 'Perera–Silva wedding, Galle Fort Jazz Night'],
          ['Invites pending', '1', 'sent 21 Oct'],
        ].map(([label, value, detail]) => (
          <article key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 font-sans text-2xl font-semibold text-[var(--color-ink)] tabular-nums">{value}</p>
            {detail && <p className="mt-1 text-[11px] text-slate-500">{detail}</p>}
          </article>
        ))}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, email or phone" className="h-9 w-full rounded-md border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 outline-none focus:border-[var(--color-primary)]" />
        </div>
        <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'All' | StaffStatus)} className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 outline-none focus:border-[var(--color-primary)]">
          <option>All</option><option>On duty</option><option>Off duty</option><option>Invite sent</option><option>Deactivated</option>
        </select>
        <button type="button" onClick={() => { showFeedback(''); setAddOpen(true); }} className="h-9 rounded-md bg-[var(--color-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">+ Add staff</button>
      </div>
      {feedback && !addOpen && !editingStaff && <p role={feedbackIsError ? 'alert' : 'status'} aria-live="polite" className={`rounded-md border px-3 py-2 text-xs ${feedbackIsError ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{feedback}</p>}

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Phone</th><th className="px-4 py-2.5">Assigned events</th><th className="px-4 py-2.5">Last active</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Action</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleStaff.map((member) => (
              <tr key={member.email} className="hover:bg-slate-50/70">
                <td className="px-4 py-2.5"><p className="font-semibold text-[var(--color-ink)]">{member.name}</p><p className="mt-0.5 text-xs text-slate-500">{member.email}</p><p className="mt-0.5 text-[11px] text-slate-400">{member.role}</p></td>
                <td className="px-4 py-2.5 text-slate-600">{member.phone}</td>
                <td className="max-w-xs px-4 py-2.5 text-slate-600">{member.events.length ? member.events.map((event) => <span key={event} className="mr-1 inline-block rounded bg-slate-100 px-2 py-1 text-xs">{event}</span>) : '—'}</td>
                <td className="px-4 py-2.5 text-slate-600">{member.active}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${member.status === 'On duty' ? 'bg-[var(--color-primary-tint)] text-[var(--color-primary-pressed)]' : member.status === 'Invite sent' ? 'bg-[var(--color-pending-tint)] text-[var(--color-pending)]' : member.status === 'Deactivated' ? 'bg-[var(--color-error-tint)] text-[var(--color-error)]' : 'bg-slate-100 text-slate-600'}`}>{member.status}</span>
                </td>
                <td className="px-4 py-2.5"><button type="button" onClick={() => handleStaffAction(member)} className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">{member.status === 'Invite sent' ? 'Resend' : member.status === 'Deactivated' ? 'Reactivate' : 'Edit · Assign'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {addOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4" onMouseDown={(event) => event.target === event.currentTarget && setAddOpen(false)}>
          <section role="dialog" aria-modal="true" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between"><div><h2 className="font-sans text-xl font-semibold text-[var(--color-ink)]">Add a staff member</h2><p className="mt-1 text-xs text-slate-500">They get an email to set a password.</p></div><button type="button" aria-label="Close" onClick={() => setAddOpen(false)} className="text-slate-400"><X size={17} /></button></div>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const name = invite.name.trim();
                const email = invite.email.trim();
                const phone = invite.phone.trim();
                if (!name || !email || phone.replace(/\D/g, '').length < 7) {
                  showFeedback('Enter a name, valid email, and phone number with at least 7 digits.', true);
                  return;
                }
                if (staff.some((member) => member.email.toLowerCase() === email.toLowerCase())) {
                  showFeedback('A staff member with this email already exists.', true);
                  return;
                }
                const saved = saveStaff([...staff, {
                  name,
                  email,
                  phone,
                  events: invite.event ? [invite.event] : [],
                  active: 'Now',
                  status: 'Invite sent',
                  role: 'Event staff',
                }]);
                if (saved) showFeedback(`Invite sent to ${email}.`);
                window.setTimeout(() => {
                  setInvite({ name: '', email: '', phone: '', event: '' });
                  setAddOpen(false);
                }, 900);
              }}
            >
              {feedback && <p role={feedbackIsError ? 'alert' : 'status'} aria-live="polite" className={`mt-4 rounded-md border px-3 py-2 text-xs ${feedbackIsError ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{feedback}</p>}
              <div className="mt-4 grid gap-3">
                <label className="text-xs font-semibold text-slate-700">Full name<input required minLength={2} value={invite.name} onChange={(event) => setInvite((current) => ({ ...current, name: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]" placeholder="Nuwan Bandara" /></label>
                <label className="text-xs font-semibold text-slate-700">Email<input required type="email" value={invite.email} onChange={(event) => setInvite((current) => ({ ...current, email: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]" placeholder="nuwan@eventhub.lk" /></label>
                <label className="text-xs font-semibold text-slate-700">Phone<input required type="tel" value={invite.phone} onChange={(event) => setInvite((current) => ({ ...current, phone: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]" placeholder="070 118 7785" /></label>
                <label className="text-xs font-semibold text-slate-700">First event (optional)<select value={invite.event} onChange={(event) => setInvite((current) => ({ ...current, event: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"><option value="">No event assigned</option><option>Fonseka anniversary</option><option>Perera–Silva wedding</option><option>Galle Fort Jazz Night</option></select></label>
              </div>
              <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setAddOpen(false); showFeedback(''); }} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Cancel</button><button type="submit" disabled={feedback.startsWith('Invite sent')} className="rounded-md bg-[var(--color-primary-pressed)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)] disabled:opacity-50">Send invite</button></div>
            </form>
          </section>
        </div>
      )}

      {editingStaff && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4" onMouseDown={(event) => event.target === event.currentTarget && setEditingStaff(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="edit-staff-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between"><div><h2 id="edit-staff-title" className="font-sans text-xl font-semibold text-[var(--color-ink)]">Edit staff assignment</h2><p className="mt-1 text-xs text-slate-500">{editingStaff.name}</p></div><button type="button" aria-label="Close" onClick={() => setEditingStaff(null)} className="text-slate-400"><X size={17} /></button></div>
            <form onSubmit={saveStaffAssignment}>
              <div className="mt-4 grid gap-3">
                <label className="text-xs font-semibold text-slate-700">Role<select value={editForm.role} onChange={(event) => setEditForm((current) => ({ ...current, role: event.target.value as StaffRole }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"><option>Event manager</option><option>Gate staff</option><option>Vendor coordinator</option><option>Event staff</option></select></label>
                <label className="text-xs font-semibold text-slate-700">Assigned event<select value={editForm.event} onChange={(event) => setEditForm((current) => ({ ...current, event: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-normal text-slate-800 outline-none focus:border-[var(--color-primary)]"><option value="">No event assigned</option>{eventOptions.map((eventName) => <option key={eventName}>{eventName}</option>)}</select></label>
              </div>
              <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setEditingStaff(null)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Cancel</button><button type="submit" className="rounded-md bg-[var(--color-primary-pressed)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">Save assignment</button></div>
            </form>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
