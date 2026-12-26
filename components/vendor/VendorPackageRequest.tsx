'use client';

import React from 'react';
import Link from 'next/link';
import { featuredRequestId, packageRequestHref, requestStatus } from '@/app/vendor/package-requests/request-data';
import { usePackageRequests } from '@/app/vendor/package-requests/use-package-requests';

export default function VendorPackageRequest() {
  const requests = usePackageRequests();
  const featuredRequest = requests.find((request) =>
    request.status === 'pending' && request.id === featuredRequestId)
    ?? requests.find((request) => request.status === 'pending');

  if (!featuredRequest) {
    return (
      <div className="bg-white p-6 rounded-lg border border-gray-200 border-l-[4px] border-l-teal-700 shadow-sm relative my-6">
        <h2 className="text-2xl font-bold text-gray-900 font-serif">Package requests</h2>
        <p className="mt-3 text-sm text-gray-500">No pending package requests at the moment.</p>
        <Link href="/vendor/package-requests" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
          View package requests
        </Link>
      </div>
    );
  }

  const status = requestStatus[featuredRequest?.status ?? 'pending'];
  const pending = featuredRequest?.status === 'pending';
  const requestHref = packageRequestHref(featuredRequest.id);

  return (
    <div className="bg-white p-6 rounded-lg border border-gray-200 border-l-[4px] border-l-teal-700 shadow-sm relative my-6">
      
      {/* Card Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-2xl font-bold text-gray-900 font-serif">{pending ? 'New package request' : 'Package request'}</h2>
        <span className={`text-xs px-3 py-1 rounded-full font-medium border ${status.className}`}>
          {pending && featuredRequest.holdEnds ? `Hold ends ${featuredRequest.holdEnds}` : status.label}
        </span>
      </div>

      {/* Card Content Layout */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-6">
        
        {/* Left: Image & Client Details */}
        <Link
          href={requestHref}
          className="group flex items-center gap-6 w-full md:w-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
        >
          <div className="w-24 h-32 rounded bg-gray-100 flex-shrink-0 overflow-hidden">
            <img
              src="https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=200&q=80"
              alt="Wedding Couple"
              className="w-full h-full object-cover"
            />
          </div>
          
          <div className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
            <span className="text-gray-500">Client</span>
            <span className="font-semibold text-gray-900 group-hover:underline">{featuredRequest.client ?? 'Client'}</span>
            
            <span className="text-gray-500">Event</span>
            <span className="font-semibold text-gray-900">{featuredRequest.event}</span>
            
            <span className="text-gray-500">Date</span>
            <span className="font-semibold text-gray-900">{featuredRequest.date}{featuredRequest.slot ? `, ${featuredRequest.slot.toLowerCase()}` : ''}</span>
          </div>
        </Link>

        {/* Divider Line */}
        <div className="hidden md:block h-24 w-px bg-gray-200"></div>

        {/* Right: Service, Price & Action Buttons */}
        <div className="flex flex-col items-end gap-4 w-full md:w-auto">
          
          <div className="grid grid-cols-[max-content_1fr] gap-x-12 gap-y-2 text-sm w-full">
            <span className="text-gray-500 text-left">Service</span>
            <span className="font-semibold text-gray-900 text-right">{featuredRequest.service ?? 'Package service'}</span>
            
            <span className="text-gray-500 text-left">Price</span>
            <span className="font-semibold text-gray-900 text-right">{featuredRequest.price}</span>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-3 mt-2">
            <Link
              href={requestHref}
              className="px-6 py-2 bg-teal-700 text-white rounded text-sm font-medium hover:bg-teal-800 transition-colors shadow-sm"
            >
              {pending ? 'Review request' : 'View request'}
            </Link>
          </div>

        </div>

      </div>
    </div>
  );
}
