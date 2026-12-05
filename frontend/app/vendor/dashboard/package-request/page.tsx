'use client';

import Link from 'next/link';
import { useState } from 'react';

// TODO: replace with data from GET /api/vendor/package-requests/:id when backend is ready
type PackageRequestData = {
  client: string;
  event: string;
  date: string;
  slot: string;
  venue: string;
  guests: string;
  district: string;
  service: string;
  duration: string;
  price: string;
  received: string;
  holdEnds: string;
  remaining: string;
  note: string;
};

const request: PackageRequestData = {
  client: 'Nadeesha Perera',
  event: 'Perera–Silva wedding',
  date: 'Sat 12 Dec 2026',
  slot: 'Night',
  venue: 'Waters Edge, Battaramulla',
  guests: '250',
  district: 'Colombo',
  service: 'Full-day wedding coverage',
  duration: '10 hours',
  price: 'LKR 180,000',
  received: 'Received Mon 19 Oct, 9.40 pm',
  holdEnds: 'Wed 21 Oct, 9.40 pm',
  remaining: '31 h 12 m left',
  note: 'Venue is Waters Edge, Battaramulla. Ceremony at 7.00 pm.',
};

type EarlierRequest = {
  event: string;
  dateAndPrice: string;
  status: 'Accepted' | 'Expired' | 'Rejected';
};

const earlierRequests: EarlierRequest[] = [
  { event: 'Wickrama birthday', dateAndPrice: 'Sat 7 Nov · LKR 100,000', status: 'Accepted' },
  { event: 'Silva homecoming', dateAndPrice: 'Sun 13 Dec · LKR 95,000', status: 'Expired' },
  { event: 'Jayasinghe engagement', dateAndPrice: 'Sat 19 Dec · LKR 45,000', status: 'Rejected' },
];

export default function PackageRequestDetailPage() {
  const [status, setStatus] = useState<'pending' | 'accepted' | 'rejected'>('pending');

  // TODO: replace with PATCH /api/vendor/package-requests/:id { status: "accepted" | "rejected" } when backend is ready

  return (
    <div className="max-w-7xl mx-auto min-w-0">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <Link
            href="/vendor/dashboard"
            className="inline-block text-sm text-teal-700 hover:text-teal-800 mb-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            ← Dashboard
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold font-serif text-gray-900 break-words">
            Package request from {request.client}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{request.received}</p>
        </div>

        {status === 'pending' ? (
          <div className="w-full md:w-auto bg-amber-50 border border-amber-100 rounded-lg px-4 py-3">
            <p className="text-xs text-amber-700">Hold ends</p>
            <p className="text-sm font-semibold text-gray-900">{request.holdEnds}</p>
            <p className="text-xs font-mono text-amber-700">{request.remaining}</p>
          </div>
        ) : status === 'accepted' ? (
          <div className="w-full md:w-auto bg-green-50 border border-green-200 rounded-lg px-4 py-3">
            <p className="text-xs text-green-700">Status</p>
            <p className="text-sm font-semibold text-gray-900">Accepted</p>
            <p className="text-xs font-mono text-green-700">12 Dec night booked</p>
          </div>
        ) : (
          <div className="w-full md:w-auto bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
            <p className="text-xs text-gray-500">Status</p>
            <p className="text-sm font-semibold text-gray-900">Rejected</p>
            <p className="text-xs font-mono text-gray-500">Date is free again</p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-gray-900 font-serif mb-5">Request details</h2>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-5">
              <div>
                <p className="text-xs text-gray-500">Event</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.event}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Date</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.date}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Slot</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.slot}</p>
              </div>

              <div>
                <p className="text-xs text-gray-500">Venue</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.venue}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Guests</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.guests}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">District</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.district}</p>
              </div>
            </div>

            <div className="border-t border-gray-200 my-5"></div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-5">
              <div>
                <p className="text-xs text-gray-500">Service</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.service}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Duration</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.duration}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Price</p>
                <p className="text-sm font-semibold text-gray-900 break-words">{request.price}</p>
              </div>
            </div>

            <div className="bg-gray-50 rounded-md p-4 mt-5">
              <p className="text-xs text-gray-500 mb-1">Note from client</p>
              <p className="text-sm text-gray-900">{request.note}</p>
            </div>
          </section>

          {status === 'pending' ? (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setStatus('accepted')}
                className="px-6 py-2 bg-teal-700 text-white rounded text-sm font-medium hover:bg-teal-800 transition-colors shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Accept request
              </button>
              <button
                type="button"
                onClick={() => setStatus('rejected')}
                className="px-6 py-2 border border-teal-700 text-teal-700 rounded text-sm font-medium hover:bg-teal-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Reject
              </button>
              <Link
                href="/vendor/chat#nadeesha-perera"
                className="basis-full sm:basis-auto text-sm font-medium text-teal-700 hover:underline sm:ml-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              >
                Message client
              </Link>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className={
                status === 'accepted'
                  ? 'rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-green-50 border border-green-200 text-green-700'
                  : 'rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-gray-50 border border-gray-200 text-gray-700'
              }
            >
              <div className="min-w-0">
                <p className="font-bold">
                  {status === 'accepted' ? 'Request accepted' : 'Request rejected'}
                </p>
                <p className="text-sm mt-1">
                  {status === 'accepted'
                    ? '12 Dec night is now Booked in your diary and the client has been notified.'
                    : 'The date stays free and the client has been notified.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {status === 'accepted' && (
                  <Link
                    href="/vendor/diary"
                    className="px-6 py-2 bg-teal-700 text-white rounded text-sm font-medium hover:bg-teal-800 transition-colors shadow-sm text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                  >
                    View diary
                  </Link>
                )}
                <Link
                  href="/vendor/dashboard"
                  className="px-6 py-2 border border-teal-700 text-teal-700 rounded text-sm font-medium hover:bg-teal-50 transition-colors text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Back to dashboard
                </Link>
                <Link
                  href="/vendor/chat#nadeesha-perera"
                  className="text-sm font-medium text-teal-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
                >
                  Message client
                </Link>
              </div>
            </div>
          )}
        </div>
        <div className="space-y-6">
          <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-gray-900 font-serif mb-3">
              What happens next
            </h2>
            <div className="text-sm text-gray-600 space-y-3">
              <p>
                <span className="font-semibold">Accept:</span> 12 Dec night becomes Booked in your diary and the client sees Accepted. Stage 1 (20%) reaches Payouts after the client&apos;s card payment succeeds.
              </p>
              <p>
                <span className="font-semibold">Reject:</span> the date stays free and the client sees Rejected.
              </p>
              <p>
                <span className="font-semibold">No answer by Wed 21 Oct, 9.40 pm:</span> the request expires and the date stays free.
              </p>
            </div>
          </section>

          <section className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 sm:p-6">
            <h2 className="text-base font-bold text-gray-900 font-serif mb-3">
              Earlier requests
            </h2>
            <ul className="divide-y divide-gray-200">
              {(status === 'accepted'
                ? [
                    {
                      event: 'Perera–Silva wedding',
                      dateAndPrice: 'Sat 12 Dec · LKR 180,000',
                      status: 'Accepted' as const,
                    },
                    ...earlierRequests,
                  ]
                : status === 'rejected'
                  ? [
                      {
                        event: 'Perera–Silva wedding',
                        dateAndPrice: 'Sat 12 Dec · LKR 180,000',
                        status: 'Rejected' as const,
                      },
                      ...earlierRequests,
                    ]
                  : earlierRequests
              ).map((earlierRequest) => (
                <li key={earlierRequest.event} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">{earlierRequest.event}</p>
                    <p className="text-xs text-gray-500">{earlierRequest.dateAndPrice}</p>
                  </div>
                  <span
                    className={
                      earlierRequest.status === 'Accepted'
                        ? 'text-xs px-2.5 py-1 rounded font-mono bg-green-50 text-green-700 border border-green-200 flex-shrink-0'
                        : earlierRequest.status === 'Expired'
                          ? 'text-xs px-2.5 py-1 rounded font-mono bg-gray-50 text-gray-500 border border-gray-200 flex-shrink-0'
                          : 'text-xs px-2.5 py-1 rounded font-mono bg-red-50 text-red-700 border border-red-100 flex-shrink-0'
                    }
                  >
                    {earlierRequest.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
