'use client';

import React from 'react';
import Link from 'next/link';
import { demoLedger, formatLkr, netAmount, useDemoPayoutSummary } from './data';

const demoReceipts = [
  { id: 'EH-P-2026-01102', stage: '2 · 50%', net: '45,000', paid: '7 Nov' },
  { id: 'EH-P-2026-00952', stage: '1 · 20%', net: '18,000', paid: '21 Oct' },
];

export default function VendorPayouts() {
  const payoutSummary = useDemoPayoutSummary();

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Payouts</h1>
          <p className="text-sm text-ink-600">
            Demo payout data · one row per released stage. Commission is 5–10% depending on your plan.
          </p>
        </div>
        <Link href="/vendor/payouts/account" className="px-4 py-2 bg-white border border-line rounded-sm text-xs font-medium text-ink-900 hover:border-green-600 transition-colors self-start sm:self-auto">
          Payout account
        </Link>
      </div>

      {/* Top Stat Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs text-ink-500 mb-1">Paid this month</p>
          <p className="text-2xl font-bold font-serif text-ink-900 mb-1">LKR {payoutSummary ? formatLkr(payoutSummary.paidAmount) : '—'}</p>
          <p className="text-xs text-ink-400">{payoutSummary ? `${payoutSummary.reportingPeriod} · ${payoutSummary.paidCount} payout${payoutSummary.paidCount === 1 ? '' : 's'}` : '—'}</p>
        </div>

        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs text-ink-500 mb-1">Pending</p>
          <p className="text-2xl font-bold font-serif text-ink-900 mb-1">LKR {payoutSummary ? formatLkr(payoutSummary.pendingAmount) : '—'}</p>
          <p className="text-xs text-ink-400">Demo ledger total · no delivery estimate</p>
        </div>

        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs text-ink-500 mb-1">Still held in escrow</p>
          <p className="text-2xl font-bold font-serif text-ink-900 mb-1">LKR {payoutSummary ? formatLkr(payoutSummary.escrowAmount) : '—'}</p>
          <p className="text-xs text-ink-400">Released at arrival and event completion</p>
        </div>
      </div>

      {/* Payouts Table */}
      <div className="bg-white rounded-sm shadow-sm border border-line overflow-hidden mb-6">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line text-[11px] font-medium text-ink-500">
                <th className="py-3.5 px-5">Event</th>
                <th className="py-3.5 px-5">Stage</th>
                <th className="py-3.5 px-5">Gross</th>
                <th className="py-3.5 px-5">Commission</th>
                <th className="py-3.5 px-5">Net</th>
                <th className="py-3.5 px-5">Status</th>
                <th className="py-3.5 px-5">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-xs">
              {demoLedger.map((payout) => (
                <tr key={payout.id}>
                  <td className="py-4 px-5 font-medium text-ink-900">{payout.event}</td>
                  <td className="py-4 px-5 text-ink-600">{payout.stage}</td>
                  <td className="py-4 px-5 text-ink-600">{formatLkr(payout.gross)}</td>
                  <td className="py-4 px-5 text-ink-600">{formatLkr(Math.round(payout.gross * payout.commissionRate))} ({payout.commissionRate * 100}%)</td>
                  <td className="py-4 px-5 font-medium text-ink-900">{formatLkr(netAmount(payout))}</td>
                  <td className="py-4 px-5">
                    <span className={`px-2.5 py-0.5 rounded-sm text-[11px] font-medium ${
                      payout.status === 'paid'
                        ? 'border border-green-500 bg-green-50 text-green-800'
                        : payout.status === 'pending'
                          ? 'border border-amber-400 bg-amber-50 text-amber-800'
                          : 'border border-red-400 bg-red-50 text-red-700'
                    }`}>
                      {payout.status === 'paid' ? 'Paid' : payout.status === 'pending' ? 'Pending' : 'Failed'}
                    </span>
                  </td>
                  <td className="py-4 px-5 text-ink-500">{payout.dateLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Info Note Banners */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="p-4 bg-gray-100/80 border border-line rounded-sm text-xs font-mono text-ink-600 leading-relaxed">
          Wickrama birthday, agreed LKR 100,000 at 10%: vendor receives 18,000 + 45,000 + 27,000 = LKR 90,000. EventHub keeps LKR 10,000.
        </div>
        <div className="p-4 bg-gray-100/80 border border-line rounded-sm text-xs font-mono text-ink-600 leading-relaxed">
          Failed: the bank rejected the transfer for Fonseka anniversary. <Link href="/vendor/payouts/account" className="underline font-medium text-ink-900 hover:text-green-600">View demo payout account</Link>.
        </div>
      </div>

      {/* Payout Receipts Card */}
      <div className="bg-white p-6 rounded-sm shadow-sm border border-line">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-serif font-bold text-lg text-ink-900">Demo payout receipts</h2>
          <a href="/demo-payout-receipts/payout-receipts.zip" download
            className="text-xs font-medium text-ink-900 hover:text-green-600 transition-colors">
            Download all (ZIP)
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-y border-line text-[10px] font-bold uppercase tracking-wider text-ink-500">
                <th className="py-3 px-4">Receipt No.</th>
                <th className="py-3 px-4">Event</th>
                <th className="py-3 px-4">Stage</th>
                <th className="py-3 px-4">Net</th>
                <th className="py-3 px-4">Paid on</th>
                <th className="py-3 px-4 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-xs">
              {demoReceipts.map((receipt) => (
                <tr key={receipt.id}>
                  <td className="py-3.5 px-4 font-mono text-ink-700">{receipt.id}</td>
                  <td className="py-3.5 px-4 text-ink-900">Wickrama birthday</td>
                  <td className="py-3.5 px-4 text-ink-600">{receipt.stage}</td>
                  <td className="py-3.5 px-4 text-ink-900">LKR {receipt.net}</td>
                  <td className="py-3.5 px-4 text-ink-500">{receipt.paid}</td>
                  <td className="py-3.5 px-4 text-right">
                    <a href={`/demo-payout-receipts/${receipt.id}.pdf`} download
                      aria-label={`Download PDF receipt ${receipt.id}`}
                      className="font-medium text-ink-900 hover:text-green-600 transition-colors">
                      Download PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}