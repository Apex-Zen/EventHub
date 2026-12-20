'use client';

import { useEffect, useState } from 'react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';
import { CheckInVendor, getCheckInVendors, INITIAL_CHECKIN_VENDORS } from '../../services/checkinApi';

export default function CheckInPage() {
  const [vendors, setVendors] = useState<CheckInVendor[]>(INITIAL_CHECKIN_VENDORS);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setVendors(getCheckInVendors()));
    return () => window.cancelAnimationFrame(frame);
  }, []);
  const arrived = vendors.filter((vendor) => vendor.status === 'Arrived').length;
  const late = vendors.filter((vendor) => vendor.status === 'Late').length;

  return (
    <WorkspacePageLayout title="Vendor check-in" description="Perera–Silva wedding · Sat 12 Dec · Waters Edge, Battaramulla">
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
            <tr>{['Vendor', 'Call time', 'Checked in', 'Method', 'Distance', 'Status'].map((label) => <th key={label} className="px-3 py-2.5 font-semibold">{label}</th>)}</tr>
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
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </WorkspacePageLayout>
  );
}
