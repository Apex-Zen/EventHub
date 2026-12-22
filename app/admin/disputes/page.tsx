'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

interface Dispute {
  id: string;
  event: string;
  vendor: string;
  summary: string;
  clientRequest: string;
  vendorResponse: string;
  heldAmount: number;
  disputedAmount: number;
  evidence: { title: string; subtitle: string; preview: string }[];
  status: 'Open' | 'Decided';
  decision?: string;
  decisionReason?: string;
}

const initialDisputes: Dispute[] = [
  {
    id: 'DSP-2026-041',
    event: 'Fonseka anniversary',
    vendor: 'SoundWave LK',
    summary: 'Sound system failed for 40 minutes during speeches',
    clientRequest: '50% refund of the sound fee (LKR 35,000)',
    vendorResponse: 'Venue power cut; generator was the venue’s job',
    heldAmount: 21000,
    disputedAmount: 35000,
    evidence: [
      { title: 'Client video (0:42)', subtitle: 'Video · 4.2 MB', preview: 'The client video documents the sound interruption during the speeches.' },
      { title: 'Venue power log', subtitle: 'PDF · 2 pages', preview: 'Venue log: power outage recorded from 7:12 pm to 7:52 pm.' },
      { title: 'Staff incident note', subtitle: 'Note · Dilini R.', preview: 'No backup generator was connected to the sound system during the outage.' },
    ],
    status: 'Open',
  },
  {
    id: 'DSP-2026-039',
    event: 'Jayawardena wedding',
    vendor: 'Petal & Frame Decor',
    summary: 'Ceremony arch was not completed on schedule',
    clientRequest: 'Partial refund for delayed setup',
    vendorResponse: 'Venue access was delayed by the previous event',
    heldAmount: 18000,
    disputedAmount: 24000,
    evidence: [
      { title: 'Setup photos', subtitle: 'Images · 3 files', preview: 'Photos show the ceremony arch at the scheduled setup time.' },
      { title: 'Venue access log', subtitle: 'PDF · 1 page', preview: 'The venue access log shows the vendor entered at 1:15 pm.' },
    ],
    status: 'Open',
  },
];

const money = (value: number) => `LKR ${value.toLocaleString('en-US')}`;

export default function DisputesPage() {
  const router = useRouter();
  const [disputes, setDisputes] = useState(initialDisputes);
  const [selectedId, setSelectedId] = useState('DSP-2026-041');
  const [activeTab, setActiveTab] = useState<'Open' | 'Decided'>('Open');
  const [percentage, setPercentage] = useState(30);
  const [refundAmount, setRefundAmount] = useState('10500');
  const [reason, setReason] = useState('Power loss was partly the venue’s, but the vendor had no backup as promised.');
  const [preview, setPreview] = useState<Dispute['evidence'][number] | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [evidenceRequest, setEvidenceRequest] = useState('');
  const [feedback, setFeedback] = useState('');

  const currentRows = disputes.filter((dispute) => dispute.status === activeTab);
  const selected = currentRows.find((dispute) => dispute.id === selectedId) ?? currentRows[0];
  const selectTab = (tab: 'Open' | 'Decided') => {
    setActiveTab(tab);
    const first = disputes.find((dispute) => dispute.status === tab);
    if (first) {
      setSelectedId(first.id);
      setRefundAmount(String(Math.round(first.disputedAmount * percentage / 100)));
    }
  };
  const changePercentage = (value: number) => {
    setPercentage(value);
    if (selected) setRefundAmount(String(Math.round(selected.disputedAmount * value / 100)));
  };
  const sendDecision = () => {
    if (!selected) return;
    const amount = Number(refundAmount);
    if (!Number.isFinite(amount) || amount < 0 || amount > selected.disputedAmount) {
      setFeedback(`Refund amount must be between LKR 0 and ${money(selected.disputedAmount)}.`);
      return;
    }
    if (!reason.trim()) {
      setFeedback('Enter a decision reason before sending.');
      return;
    }
    setDisputes((current) => current.map((dispute) => dispute.id === selected.id
      ? {
          ...dispute,
          status: 'Decided',
          decision: `${percentage}% refund · ${money(amount)}`,
          decisionReason: reason.trim(),
        }
      : dispute));
    setFeedback('Decision sent to both parties.');
    selectTab('Decided');
  };

  return (
    <WorkspacePageLayout title="Disputes" description="Client and vendor disagreements. Decide within 48 hours.">
      {feedback && <p role="status" aria-live="polite" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-[var(--color-primary-pressed)]">{feedback}</p>}
      <div className="-mt-1 flex gap-6 border-b border-slate-200">
        {(['Open', 'Decided'] as const).map((tab) => <button key={tab} type="button" onClick={() => selectTab(tab)} className={`pb-2.5 text-sm ${activeTab === tab ? 'border-b-2 border-[var(--color-primary)] font-semibold text-[var(--color-primary-pressed)]' : 'text-slate-500'}`}>{tab} ({disputes.filter((dispute) => dispute.status === tab).length})</button>)}
      </div>
      <section className="grid items-start gap-3 lg:grid-cols-[minmax(270px,0.8fr)_minmax(0,1.4fr)]">
        <div className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {currentRows.map((dispute) => <button key={dispute.id} type="button" onClick={() => { setSelectedId(dispute.id); setRefundAmount(String(Math.round(dispute.disputedAmount * percentage / 100))); }} className={`w-full px-4 py-3 text-left ${selected?.id === dispute.id ? 'bg-emerald-50/70' : 'hover:bg-slate-50'}`}><span className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-slate-800">{dispute.event}</span><span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">{activeTab}</span></span><span className="mt-1 block text-xs text-slate-500">Client vs {dispute.vendor} · opened 2 days ago</span></button>)}
          {!currentRows.length && <p className="p-5 text-sm text-slate-500">No disputes in this view.</p>}
        </div>
        {selected && <article className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3"><h2 className="font-serif text-xl font-bold text-slate-900">{selected.event} · {selected.vendor}</h2><button type="button" onClick={() => router.push(`/chats?vendor=${encodeURIComponent(selected.vendor)}`)} className="shrink-0 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]">Open chat</button></div>
          <dl className="mt-3 space-y-2 text-xs"><div className="flex justify-between gap-4"><dt className="text-slate-500">Claim</dt><dd className="text-right text-slate-700">{selected.summary}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Client asks for</dt><dd className="text-right text-slate-700">{selected.clientRequest}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Vendor says</dt><dd className="text-right text-slate-700">{selected.vendorResponse}</dd></div><div className="flex justify-between gap-4 font-semibold"><dt className="text-slate-700">Held amount</dt><dd className="text-right text-slate-800">Stage 3 · {money(selected.heldAmount)}</dd></div></dl>
          <h3 className="mt-4 font-serif text-base font-semibold text-slate-900">Evidence</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">{selected.evidence.map((item) => <button key={item.title} type="button" onClick={() => setPreview(item)} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-emerald-300 hover:bg-emerald-50"><span className="block text-xs font-semibold text-slate-800">{item.title}</span><span className="mt-1 block text-[11px] text-slate-500">{item.subtitle}</span><span className="mt-1 block text-[11px] font-medium text-[var(--color-primary)]">Preview evidence</span></button>)}</div>
          {activeTab === 'Open' ? <>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Decision<select value={percentage} onChange={(event) => changePercentage(Number(event.target.value))} className="mt-1 block h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-xs font-normal"><option value={0}>No refund</option><option value={30}>Refund 30% to client from stage 3</option><option value={50}>Refund 50% to client</option><option value={100}>Refund 100% to client</option></select></label>
              <label className="text-xs font-semibold text-slate-700">Refund amount<input type="number" min="0" max={selected.disputedAmount} value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} className="mt-1 block h-9 w-full rounded-md border border-slate-200 px-3 text-xs font-normal tabular-nums" /></label>
            </div>
            <label className="mt-3 block text-xs font-semibold text-slate-700">Reason (sent to both parties)<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} className="mt-1 block w-full resize-none rounded-md border border-slate-200 px-3 py-2 text-xs font-normal" /></label>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={sendDecision} className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--color-primary-pressed)]">Send decision</button><button type="button" onClick={() => setAskOpen(true)} className="rounded-md border border-emerald-300 px-4 py-2 text-xs font-semibold text-[var(--color-primary)] hover:bg-emerald-50">Ask for more evidence</button></div>
          </> : <div className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-xs text-[var(--color-primary-pressed)]"><p>Decision: {selected.decision}</p>{selected.decisionReason && <p className="mt-1">Reason: {selected.decisionReason}</p>}</div>}
        </article>}
      </section>

      {preview && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/35 p-4" onMouseDown={(event) => event.target === event.currentTarget && setPreview(null)}><section role="dialog" aria-modal="true" aria-labelledby="evidence-preview-title" className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl"><div className="flex items-start justify-between"><div><h2 id="evidence-preview-title" className="font-sans text-lg font-semibold text-slate-900">{preview.title}</h2><p className="mt-1 text-xs text-slate-500">{preview.subtitle}</p></div><button type="button" aria-label="Close preview" onClick={() => setPreview(null)} className="text-slate-400"><X size={17} /></button></div><div className="mt-4 flex min-h-40 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">{preview.preview}</div><div className="mt-4 flex justify-end"><button type="button" onClick={() => setPreview(null)} className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white">Close preview</button></div></section></div>}
      {askOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/35 p-4" onMouseDown={(event) => event.target === event.currentTarget && setAskOpen(false)}><section role="dialog" aria-modal="true" aria-labelledby="evidence-request-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"><h2 id="evidence-request-title" className="font-sans text-lg font-semibold text-slate-900">Ask for more evidence</h2><p className="mt-1 text-xs text-slate-500">Request specific information from the parties.</p><textarea value={evidenceRequest} onChange={(event) => setEvidenceRequest(event.target.value)} rows={3} placeholder="What evidence do you need?" className="mt-4 w-full resize-none rounded-md border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]" /><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setAskOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Cancel</button><button type="button" disabled={!evidenceRequest.trim()} onClick={() => { setAskOpen(false); setFeedback('Evidence request sent to both parties.'); setEvidenceRequest(''); }} className="rounded-md bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Send request</button></div></section></div>}
    </WorkspacePageLayout>
  );
}
