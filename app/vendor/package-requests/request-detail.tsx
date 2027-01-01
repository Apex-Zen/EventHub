'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { packageRequestHref, requestStatus } from './request-data';
import { LiveRequests } from './live-requests';
import type { Action, LiveRequest } from './client';

const primaryAction = 'px-6 py-2 bg-green-600 text-white rounded-md text-sm font-medium hover:bg-green-500 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500';
const secondaryAction = 'px-6 py-2 border border-green-500 text-green-600 rounded-md text-sm font-medium hover:bg-green-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500';

export default function PackageRequestDetail({ requestId }: { requestId: string }) {
  return <LiveRequests id={requestId} view={Details} />;
}

function Details({ requests: [request, ...history], decide }: {
  requests: LiveRequest[]; decide: (action: Action) => void;
}) {
  const decisionDialogRef = useRef<HTMLDialogElement>(null);
  const [decisionToConfirm, setDecisionToConfirm] = useState<'accepted' | 'rejected' | null>(null);

  const status = requestStatus[request.status];

  const pending = request.status === 'pending';

  const eventDetails = [
    ['Event', request.event], ['Date', request.date], ['Start', request.start], ['End', request.end],
    ['Venue', request.venue], ['Guests', request.guests], ['District', request.district],
  ];
  const packageDetails = [['Service', request.service], ['Package', request.packageName], ['Price', request.price]];

  return (
    <div className="max-w-7xl mx-auto min-w-0">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <Link href="/vendor/package-requests" className="inline-block text-sm text-green-600 hover:underline mb-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500">
            ← Package Requests
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold font-serif text-ink-900 break-words">
            {request.client ? `Package request from ${request.client}` : request.event}
          </h1>
        </div>

        <div className={`w-full md:w-auto border rounded-md px-4 py-3 ${status.className}`}>
          <p className="text-sm font-semibold">{status.label}</p>
          {request.deadline && <p className="text-xs mt-1">Response deadline {request.deadline}</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white rounded-md border border-line shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-ink-900 font-serif mb-5">Request details</h2>

            <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-5">
              {eventDetails.map(([label, value]) => value && (
                <div key={label}>
                  <dt className="text-xs text-ink-500">{label}</dt>
                  <dd className="text-sm font-semibold text-ink-900 break-words">{value}</dd>
                </div>
              ))}
            </dl>

            <dl className="mt-5 pt-5 border-t border-line grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-5">
              {packageDetails.map(([label, value]) => value && (
                <div key={label}>
                  <dt className="text-xs text-ink-500">{label}</dt>
                  <dd className="text-sm font-semibold text-ink-900 break-words">{value}</dd>
                </div>
              ))}
            </dl>

          </section>

          {pending ? (
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => { setDecisionToConfirm('accepted'); decisionDialogRef.current?.showModal(); }} className={primaryAction}>
                Accept request
              </button>
              <button type="button" onClick={() => { setDecisionToConfirm('rejected'); decisionDialogRef.current?.showModal(); }} className={secondaryAction}>
                Reject
              </button>
            </div>
          ) : (
            <div role="status" className={`rounded-md border p-4 flex flex-wrap items-center justify-between gap-3 ${status.className}`}>
              <p className="font-semibold">Request {status.label.toLowerCase()}</p>
              <div className="flex flex-wrap items-center gap-3">
                {request.status === 'accepted' && <Link href="/vendor/diary" className={secondaryAction}>View diary</Link>}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <section className="bg-white rounded-md border border-line shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-ink-900 font-serif mb-3">What happens next</h2>
            <p className="text-sm leading-relaxed text-ink-600">
              Accepting reserves your availability while the other selected vendors respond. The booking is confirmed only after every vendor accepts. Rejecting closes the package request.
            </p>
          </section>
          <section className="bg-white rounded-md border border-line shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-ink-900 font-serif mb-3">Earlier requests</h2>
            <ul className="divide-y divide-line">
              {history.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link href={packageRequestHref(entry.id)} className="text-sm font-semibold text-ink-900 hover:text-green-600 hover:underline">
                      {entry.event}
                    </Link>
                    <p className="text-xs text-ink-500">{entry.date} · {entry.price}</p>
                  </div>
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${requestStatus[entry.status].className}`}>
                    {requestStatus[entry.status].label}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      <dialog
        ref={decisionDialogRef}
        aria-labelledby="package-request-decision-title"
        aria-describedby="package-request-decision-description"
        className="m-auto w-11/12 max-w-sm rounded-xl border border-green-100 bg-white p-6 shadow-lg backdrop:bg-ink-900/40"
      >
        <h2 id="package-request-decision-title" className="text-xl font-bold font-serif text-ink-900">
          {decisionToConfirm === 'accepted' ? 'Accept this request?' : 'Reject this request?'}
        </h2>
        <p id="package-request-decision-description" className="mt-2 text-sm leading-relaxed text-ink-600">
          {decisionToConfirm === 'accepted'
            ? 'Accepting reserves your availability. The booking is confirmed only after every selected vendor accepts.'
            : 'Rejecting closes the package request and cancels the other pending vendor requests.'}
        </p>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button type="button" onClick={() => decisionDialogRef.current?.close()} className={secondaryAction}>Cancel</button>
          <button
            type="button"
            onClick={() => {
              if (!decisionToConfirm) return;
              decisionDialogRef.current?.close();
              decide(decisionToConfirm === 'accepted' ? 'accept' : 'reject');
            }}
            className={primaryAction}
          >
            {decisionToConfirm === 'accepted' ? 'Accept request' : 'Reject request'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
