'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Phone } from 'lucide-react';
import { WorkspacePageLayout } from '../../../components/navigation/WorkspacePageLayout';
import {
  CheckInVendor,
  getCheckInVendors,
  INITIAL_CHECKIN_VENDORS,
  saveCheckInVendors,
} from '../../../services/checkinApi';

export default function VendorCallPage() {
  const router = useRouter();
  const [vendors, setVendors] = useState<CheckInVendor[]>(INITIAL_CHECKIN_VENDORS);
  const [vendorId, setVendorId] = useState('');

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      setVendorId(params.get('vendor') ?? '');
      setVendors(getCheckInVendors());
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const vendor = vendors.find((item) => item.id === vendorId);

  const checkInVendor = () => {
    if (!vendor) return;
    const time = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date());
    const updated = vendors.map((item) => item.id === vendor.id
      ? { ...item, status: 'Arrived' as const, checkedIn: time, method: 'Manager check-in' }
      : item);
    setVendors(updated);
    saveCheckInVendors(updated);
  };

  return (
    <WorkspacePageLayout title="Vendor call" description="Perera–Silva wedding · Waters Edge, Battaramulla">
      <button
        type="button"
        onClick={() => router.push('/checkin')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
      >
        <ArrowLeft size={14} /> Return to Check-in
      </button>
      {vendor ? (
        <section className="max-w-2xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 p-5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{vendor.category}</p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-slate-900">{vendor.name}</h2>
              <p className="mt-1 text-xs text-slate-500">Contact: {vendor.contactPerson}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${
              vendor.status === 'Arrived' ? 'bg-emerald-50 text-emerald-800' :
                vendor.status === 'Late' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'
            }`}>{vendor.status}</span>
          </div>
          <dl className="grid gap-x-6 gap-y-4 p-5 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-slate-500">Call time</dt><dd className="mt-1 font-medium text-slate-800">{vendor.callTime}</dd></div>
            <div><dt className="text-xs text-slate-500">Check-in time</dt><dd className="mt-1 font-medium text-slate-800">{vendor.checkedIn}</dd></div>
            <div><dt className="text-xs text-slate-500">Check-in method</dt><dd className="mt-1 font-medium text-slate-800">{vendor.method}</dd></div>
            <div><dt className="text-xs text-slate-500">Last known distance</dt><dd className="mt-1 font-medium text-slate-800">{vendor.distance}</dd></div>
            <div><dt className="text-xs text-slate-500">Phone</dt><dd className="mt-1 font-medium text-slate-800">{vendor.phone}</dd></div>
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 p-5">
            <a href={`tel:${vendor.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2 rounded-md bg-emerald-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-900">
              <Phone size={14} /> Call vendor
            </a>
            {vendor.status !== 'Arrived' && (
              <button type="button" onClick={checkInVendor} className="inline-flex items-center gap-2 rounded-md border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
                <Check size={14} /> Mark checked in
              </button>
            )}
            <button type="button" onClick={() => router.push('/checkin')} className="rounded-md border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              Back to Check-in
            </button>
          </div>
        </section>
      ) : (
        <p role="alert" className="max-w-2xl rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          The requested vendor could not be found. Return to Check-in and select a vendor.
        </p>
      )}
    </WorkspacePageLayout>
  );
}
