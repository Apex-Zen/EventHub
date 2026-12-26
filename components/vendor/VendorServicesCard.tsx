'use client';

import type { Service } from '@/app/vendor/services/client';
import Link from 'next/link';

import { servicesStore, useVendorServices } from '@/app/vendor/services/store';

export default function VendorServicesCard({ initial }: { initial?: Service[] } = {}) {
  const live = useVendorServices();
  const { error } = live;
  const preview = live.session === 0 && live.loading && !error ? initial : undefined;
  const services = preview ?? live.services;
  const message = preview ? (preview.length ? "" : "No services yet.") : live.message;
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-full">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-900 font-serif">Services</h3>
        <Link href="/vendor/services" className="text-xs text-teal-700 font-semibold hover:underline">
          All services
        </Link>
      </div>

      <div className="divide-y divide-gray-100">
        {message && <p role="status" className="text-sm text-gray-600">
          {message}
          {error && <button className="ml-2 underline" onClick={servicesStore.refresh}>Retry</button>}
        </p>}
        {services.map((service) => (
          <div key={service.id} className="py-3 flex items-center justify-between text-sm">
            <span className="font-medium text-gray-800">{service.name}</span>
            <div className="flex items-center gap-6">
              <span className="text-xs text-gray-400">{service.duration || '—'}</span>
              <span className="font-bold text-gray-900 min-w-16 text-right">LKR {service.price}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
