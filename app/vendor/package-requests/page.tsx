'use client';

import Link from 'next/link';
import { useState } from 'react';
import { packageRequestHref, requestStatus, type PackageRequestStatus } from './request-data';
import { LiveRequests } from './live-requests';
import type { LiveRequest } from './client';

const filters = ['all', 'pending', 'accepted', 'rejected', 'expired'] as const;

export default function VendorPackageRequestsPage() {
  return <LiveRequests view={RequestList} />;
}

function RequestList({ requests }: { requests: LiveRequest[] }) {
  const [filter, setFilter] = useState<'all' | PackageRequestStatus>('all');
  const visibleRequests = filter === 'all' ? requests : requests.filter((request) => request.status === filter);

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      <header className="mb-6">
        <h1 className="text-3xl font-bold font-serif text-ink-900 mb-1">Package Requests</h1>
        <p className="text-sm text-ink-600">Review incoming requests and see your previous decisions.</p>
      </header>

      <div role="group" aria-label="Filter requests by status" className="mb-5 flex flex-wrap gap-2">
        {filters.map((option) => {
          const active = filter === option;
          const count = option === 'all' ? requests.length : requests.filter((request) => request.status === option).length;

          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option)}
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 ${
                active ? 'border-green-500 bg-green-50 text-green-600' : 'border-line bg-white text-ink-600 hover:bg-green-50'
              }`}
            >
              {option === 'all' ? 'All' : requestStatus[option].label}
              <span className="text-xs tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {visibleRequests.length === 0 ? (
        <p role="status" className="rounded-md border border-dashed border-line bg-white p-8 text-center text-sm text-ink-600">
          {requests.length ? 'No requests match this filter.' : 'No package requests yet.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibleRequests.map((request) => {
            const status = requestStatus[request.status];

            return (
              <li key={request.id} className="rounded-md border border-line bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-serif text-lg font-bold text-ink-900 break-words">{request.event}</h2>
                    {request.client && <p className="text-sm text-ink-600">{request.client}</p>}
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${status.className}`}>{status.label}</span>
                </div>

                <div className="mt-4 flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
                  <dl className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-ink-900">
                    <div>
                      <dt className="text-xs text-ink-500">Event date</dt>
                      <dd>{request.date}</dd>
                    </div>
                    {request.service && <div><dt className="text-xs text-ink-500">Service</dt><dd>{request.service}</dd></div>}
                    <div><dt className="text-xs text-ink-500">Price</dt><dd className="font-medium">{request.price}</dd></div>
                  </dl>
                  <Link
                    href={packageRequestHref(request.id)}
                    className="inline-flex items-center gap-2 rounded-md border border-green-100 bg-green-50 px-3 py-2 text-sm font-medium text-green-600 hover:border-green-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500"
                  >
                    {request.status === 'pending' ? 'Review request' : 'View request'} <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
