'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, X } from 'lucide-react';
import { WorkspacePageLayout } from '../../components/navigation/WorkspacePageLayout';
import { managerApi } from '../../services/managerApi';
import { CheckInVendor, getCheckInVendors, INITIAL_CHECKIN_VENDORS } from '../../services/checkinApi';

const CHECK_IN_CODE = '390 412';

export default function CheckInPage() {
  const router = useRouter();
  const [vendors, setVendors] = useState<CheckInVendor[]>(INITIAL_CHECKIN_VENDORS);
  const [isCodeOpen, setIsCodeOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVendors(getCheckInVendors()));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const arrived = vendors.filter((vendor) => vendor.status === 'Arrived').length;
  const late = vendors.filter((vendor) => vendor.status === 'Late').length;

  const copyCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(CHECK_IN_CODE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice('Could not copy the code. Please select it and copy manually.');
    }
  };

  const callVendor = (vendor: CheckInVendor) => {
    const targetPath = `/checkin/call?vendor=${encodeURIComponent(vendor.id)}`;
    managerApi.addNotification({
      id: `checkin-call-${vendor.id}`,
      title: `Call ${vendor.name}`,
      detail: `${vendor.status} · ${vendor.category} · ${vendor.contactPerson}`,
      time: 'Just now',
      category: 'Event day',
      action: 'Open',
      targetPath,
      isRead: false,
    });
    setNotice(`Call details opened for ${vendor.name}.`);
    router.push(targetPath);
  };

  return (
    <WorkspacePageLayout title="Vendor check-in" description="Perera–Silva wedding · Sat 12 Dec · Waters Edge, Battaramulla">
      {notice && <p role="status" aria-live="polite" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-[#065F46]">{notice}</p>}
      <div className="-mt-1 flex justify-end">
        <button type="button" onClick={() => setIsCodeOpen(true)} className="rounded-md border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">Show check-in code</button>
      </div>
      <section className="grid gap-3 sm:grid-cols-3">
        {[
          ['Checked in', `${arrived} of ${vendors.length}`, ''],
          ['Due in the next hour', '1', 'SoundWave LK at 5:00 pm'],
          ['Late', String(late), 'Petal & Frame Decor'],
        ].map(([label, value, note]) => (
          <article key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 font-sans text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
            {note && <p className="mt-1 text-[11px] text-slate-500">{note}</p>}
          </article>
        ))}
      </section>
      {vendors.some((vendor) => vendor.status === 'Late') && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <strong>Late vendor</strong>
          <p className="mt-1">Petal &amp; Frame Decor was due at 1:00 pm. Last location 2.5 km away. Dilini R. raised an incident at 3:10 pm.</p>
        </div>
      )}
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[720px] text-left text-sm tabular-nums">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
            <tr>{['Vendor', 'Call time', 'Checked in', 'Method', 'Distance', 'Status', ''].map((label) => <th key={label || 'action'} className="px-3 py-2.5 font-semibold">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vendors.map((vendor) => (
              <tr key={vendor.name} className="hover:bg-slate-50/60">
                <td className="px-3 py-3"><p className="font-semibold text-slate-900">{vendor.name}</p><p className="text-xs text-slate-500">{vendor.category}</p></td>
                <td className="px-3 py-3 text-slate-600">{vendor.callTime}</td>
                <td className="px-3 py-3 text-slate-600">{vendor.checkedIn}</td>
                <td className="px-3 py-3 text-slate-600">{vendor.method}</td>
                <td className="px-3 py-3 text-slate-600">{vendor.distance}</td>
                <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${vendor.status === 'Arrived' ? 'bg-emerald-50 text-emerald-800' : vendor.status === 'Late' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'}`}>{vendor.status}</span></td>
                <td className="px-3 py-3 text-right"><button type="button" onClick={() => callVendor(vendor)} className="text-xs font-semibold text-emerald-800 hover:text-emerald-950">Call</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {isCodeOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/35 p-4" onMouseDown={(event) => event.target === event.currentTarget && setIsCodeOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="checkin-code-title" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between"><div><h2 id="checkin-code-title" className="font-serif text-xl font-bold text-slate-900">Today’s check-in code</h2><p className="mt-1 text-xs text-slate-500">Share with vendors whose location is off.</p></div><button type="button" aria-label="Close" onClick={() => setIsCodeOpen(false)} className="text-slate-400 hover:text-slate-700"><X size={17} /></button></div>
            <div className="my-4 rounded-lg bg-emerald-50 py-5 text-center font-sans text-3xl font-semibold tracking-widest text-[#065F46] tabular-nums">{CHECK_IN_CODE}</div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setIsCodeOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700">Close</button><button type="button" onClick={copyCode} className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-4 py-2 text-xs font-semibold text-white hover:bg-[#065F46]"><Copy size={14} />{copied ? 'Copied!' : 'Copy code'}</button></div>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
