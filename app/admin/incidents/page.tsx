'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Copy, ExternalLink } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

type IncidentStatus = 'Open' | 'Resolved';
interface Incident {
  id: string;
  title: string;
  event: string;
  severity: 'High' | 'Medium';
  reportedBy: string;
  time: string;
  phone: string;
  timeline: string[];
  status: IncidentStatus;
  action?: string;
  clientNotified?: boolean;
  clientNote?: string;
}

const initialIncidents: Incident[] = [
  {
    id: 'inc-01',
    title: 'Petal & Frame Decor is 2.5 h late',
    event: 'Perera–Silva wedding',
    severity: 'High',
    reportedBy: 'Dilini Rajapaksa (staff), 3:10 pm',
    time: '3:10 pm',
    phone: '+94 77 555 0192',
    timeline: ['3:10 pm · Dilini R. — Decor not here. Hall setup must finish by 5:30 pm.', '3:14 pm · System — Vendor last location 2.5 km away, not moving.', '3:20 pm · Shehan G. — Called vendor owner. Truck broke down in Rajagiriya.'],
    status: 'Open',
  },
  {
    id: 'inc-02',
    title: 'Generator noise near the stage',
    event: 'Galle Fort Jazz Night',
    severity: 'Medium',
    reportedBy: 'Kasun Perera (staff), 7:45 pm',
    time: '7:45 pm',
    phone: '+94 71 889 9001',
    timeline: ['7:45 pm · Gate lead — Generator noise affecting stage audio check.'],
    status: 'Open',
  },
  {
    id: 'inc-03',
    title: 'Gate 2 QR scanner network drop',
    event: 'Galle Fort Jazz Night',
    severity: 'Medium',
    reportedBy: 'Gate 2 Lead, 3:10 pm',
    time: '3:10 pm',
    phone: '+94 76 445 5667',
    timeline: ['3:10 pm · Gate 2 Lead — Scanner lost network connection.', '3:25 pm · Shehan G. — Switched scanner station to offline cached mode.'],
    status: 'Resolved',
    action: 'Switched scanner station to Offline Cached Mode.',
  },
];

export default function IncidentsPage() {
  const [incidents, setIncidents] = useState(initialIncidents);
  const [activeTab, setActiveTab] = useState<IncidentStatus>('Open');
  const [selectedId, setSelectedId] = useState('inc-01');
  const [action, setAction] = useState('Book backup vendor');
  const [backup, setBackup] = useState('Araliya Florals (free on 12 Dec)');
  const [isNotifyModalOpen, setIsNotifyModalOpen] = useState(false);
  const [clientNote, setClientNote] = useState('');
  const [feedback, setFeedback] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const incidentId = new URLSearchParams(window.location.search).get('incident');
      const target = initialIncidents.find((incident) => incident.id === incidentId);
      if (!target) return;
      setActiveTab(target.status);
      setSelectedId(target.id);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const rows = incidents.filter((incident) => incident.status === activeTab);
  const selected = rows.find((incident) => incident.id === selectedId) ?? rows[0];
  const setTab = (tab: IncidentStatus) => {
    setActiveTab(tab);
    const first = incidents.find((incident) => incident.status === tab);
    if (first) setSelectedId(first.id);
  };
  const updateIncident = (status: IncidentStatus, actionTaken?: string, notificationNote?: string) => {
    if (!selected) return;
    setIncidents((current) => current.map((incident) => incident.id === selected.id
      ? {
          ...incident,
          status,
          action: actionTaken ?? incident.action,
          clientNotified: actionTaken ? true : incident.clientNotified,
          clientNote: actionTaken ? notificationNote : incident.clientNote,
        }
      : incident));
    setFeedback(actionTaken ? `${action} applied and client notified.` : 'Incident marked resolved.');
    if (status === 'Resolved') {
      setActiveTab('Resolved');
      setSelectedId(selected.id);
    }
  };
  const confirmNotification = () => {
    updateIncident('Open', `${action}: ${backup}`, clientNote.trim());
    setIsNotifyModalOpen(false);
    setClientNote('');
  };
  const copyPhone = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.phone);
      setCopied(true);
      setFeedback('Phone number copied.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback('Could not copy the phone number. Use the call link instead.');
    }
  };

  return (
    <WorkspacePageLayout title="Incidents" description="Problems staff raised on the day.">
      {feedback && <p role="status" aria-live="polite" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-[var(--color-primary-pressed)]">{feedback}</p>}
      <div className="-mt-1 flex gap-6 border-b border-slate-200">
        {(['Open', 'Resolved'] as const).map((tab) => (
          <button key={tab} type="button" onClick={() => setTab(tab)} className={`pb-2.5 text-sm ${activeTab === tab ? 'border-b-2 border-[var(--color-primary)] font-semibold text-[var(--color-primary-pressed)]' : 'text-slate-500 hover:text-slate-800'}`}>
          {tab} (<span className="tabular-nums">{incidents.filter((incident) => incident.status === tab).length}</span>)
          </button>
        ))}
      </div>
      <section className="grid items-start gap-3 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
        <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {rows.map((incident) => (
            <button key={incident.id} type="button" onClick={() => setSelectedId(incident.id)} className={`w-full px-4 py-3 text-left ${selected?.id === incident.id ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}>
              <span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-slate-800">{incident.title}</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${incident.severity === 'High' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{incident.severity}</span></span>
              <span className="mt-1 block text-xs text-slate-500">{incident.event} · <span className="tabular-nums">{incident.time}</span></span>
            </button>
          ))}
          {!rows.length && <p className="p-5 text-sm text-slate-500">No incidents in this view.</p>}
        </div>
        {selected && (
          <article className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-serif text-xl font-bold text-slate-900">{selected.title}</h2>
              <div className="flex shrink-0 flex-col items-end gap-2">
                {selected.clientNotified && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-[var(--color-primary-pressed)]">Client notified</span>}
                <Link
                  href={{
                    pathname: '/admin/warroom',
                    query: {
                      incidentId: selected.id,
                      eventId: selected.event === 'Galle Fort Jazz Night' ? 'galle-jazz' : 'perera-silva',
                    },
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]"
                >
                  Open War Room <ExternalLink size={13} />
                </Link>
              </div>
            </div>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Event</dt><dd className="text-right text-slate-700">{selected.event}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Raised by</dt><dd className="text-right text-slate-700">{selected.reportedBy}</dd></div>
              <div className="flex flex-wrap items-center justify-between gap-2"><dt className="text-slate-500">Vendor phone</dt><dd className="flex items-center gap-2 text-right text-slate-700"><span className="tabular-nums">{selected.phone}</span><button type="button" onClick={copyPhone} className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]"><Copy size={12} />{copied ? 'Copied' : 'Copy'}</button><a href={`tel:${selected.phone.replace(/[^\d+]/g, '')}`} className="font-semibold text-[var(--color-primary)]">Call</a></dd></div>
            </dl>
            <h3 className="mt-4 font-serif text-base font-semibold text-slate-900">Timeline</h3>
            <ol className="mt-2 divide-y divide-slate-100">
              {selected.timeline.map((item) => <li key={item} className="py-2 text-xs leading-5 text-slate-600">{item}</li>)}
            </ol>
            {activeTab === 'Open' ? (
              <>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-700">Action<select value={action} onChange={(event) => setAction(event.target.value)} className="mt-1 block h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option>Book backup vendor</option><option>Call vendor owner</option><option>Pause vendor payment</option></select></label>
                  <label className="text-xs font-semibold text-slate-700">Backup<select value={backup} onChange={(event) => setBackup(event.target.value)} className="mt-1 block h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option>Araliya Florals (free on 12 Dec)</option><option>Petal &amp; Frame Decor</option><option>No backup selected</option></select></label>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setClientNote(''); setIsNotifyModalOpen(true); }} className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">Apply and notify client</button>
                  <button type="button" onClick={() => updateIncident('Resolved')} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><CheckCircle2 size={14} /> Mark resolved</button>
                </div>
              </>
            ) : <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-xs text-[var(--color-primary-pressed)]">Resolved: {selected.action}</p>}
          </article>
        )}
      </section>
      {isNotifyModalOpen && selected && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/35 p-4"
          onMouseDown={(event) => event.target === event.currentTarget && setIsNotifyModalOpen(false)}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="notify-client-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h2 id="notify-client-title" className="font-serif text-xl font-bold text-slate-900">Confirm client notification</h2>
            <p className="mt-1 text-xs text-slate-500">Review the incident action and message before notifying the client.</p>
            <dl className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-100 px-3 text-xs">
              <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">Selected action</dt><dd className="text-right font-medium text-slate-800">{action}</dd></div>
              <div className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">Backup / details</dt><dd className="text-right font-medium text-slate-800">{backup}</dd></div>
            </dl>
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
              <p className="font-semibold text-slate-700">Client notification preview</p>
              <p className="mt-1">We’re responding to “{selected.title}” at {selected.event}. Our action is to {action.toLowerCase()}; backup plan: {backup}.</p>
              {clientNote.trim() && <p className="mt-1">{clientNote.trim()}</p>}
            </div>
            <label className="mt-3 block text-xs font-semibold text-slate-700">
              Optional note
              <textarea
                rows={2}
                value={clientNote}
                onChange={(event) => setClientNote(event.target.value)}
                placeholder="Add a short note for the client"
                className="mt-1 block w-full resize-none rounded-md border border-slate-200 px-3 py-2 text-xs font-normal text-slate-700 outline-none focus:border-[var(--color-primary)]"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setIsNotifyModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">Cancel</button>
              <button type="button" onClick={confirmNotification} className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">Confirm &amp; notify client</button>
            </div>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
