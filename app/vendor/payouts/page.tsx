'use client';

import React from 'react';
import Link from 'next/link';
import {useRecords,type Stage} from '@/services/paymentApi'
const formatLkr=(value:number)=>value.toLocaleString('en-LK',{maximumFractionDigits:2})
export default function VendorPayouts(){
 const {items,error,loading}=useRecords<Stage>('vendor/payments')
 const ledger=items.filter(r=>r.payout_id).map(r=>({id:r.payout_id!,stage:r.milestone_name,event:r.event_name,gross:r.amount,net:r.net??0,commission:r.commission_amount??0,status:r.payout_status,dateLabel:r.transferred_at?new Date(r.transferred_at).toLocaleDateString():'—',date:r.transferred_at}))
 const period=(date:Date)=>date.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'Asia/Colombo'})
 const month=period(new Date())
 const paid=ledger.filter(p=>p.status==='transferred'&&p.date&&period(new Date(p.date))===month)
 const receipts=ledger.filter(p=>p.status==='transferred')
 const payoutSummary=loading||error?null:{paidAmount:paid.reduce((a,b)=>a+b.net,0),paidCount:paid.length,reportingPeriod:month,pendingAmount:ledger.filter(p=>['pending','processing','on_hold'].includes(p.status??'')).reduce((a,b)=>a+b.net,0),escrowAmount:items.filter(r=>r.milestone_status==='held').reduce((a,b)=>a+b.amount,0)}


  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Payouts</h1>
          <p className="text-sm text-ink-600">
            {loading?'Loading payouts…':error||'One row per released stage.'}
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
          <p className="text-xs text-ink-400">Awaiting transfer</p>
        </div>

        <div className="bg-white p-5 rounded-sm shadow-sm border border-line">
          <p className="text-xs text-ink-500 mb-1">Held milestones</p>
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
              {ledger.map((payout) => (
                <tr key={payout.id}>
                  <td className="py-4 px-5 font-medium text-ink-900">{payout.event}</td>
                  <td className="py-4 px-5 text-ink-600">{payout.stage}</td>
                  <td className="py-4 px-5 text-ink-600">{formatLkr(payout.gross)}</td>
                  <td className="py-4 px-5 text-ink-600">{formatLkr(payout.commission)}</td>
                  <td className="py-4 px-5 font-medium text-ink-900">{formatLkr(payout.net)}</td>
                  <td className="py-4 px-5">
                    <span className={`px-2.5 py-0.5 rounded-sm text-[11px] font-medium ${
                      payout.status === 'transferred'
                        ? 'border border-green-500 bg-green-50 text-green-800'
                        : payout.status === 'pending'
                          ? 'border border-amber-400 bg-amber-50 text-amber-800'
                          : 'border border-red-400 bg-red-50 text-red-700'
                    }`}>
                      {payout.status==='transferred'?'Paid':payout.status?.replace('_',' ')}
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
          Commission is deducted from the gross milestone amount.
        </div>
        <div className="p-4 bg-gray-100/80 border border-line rounded-sm text-xs font-mono text-ink-600 leading-relaxed">
          Verify your bank details before release. <Link href="/vendor/payouts/account" className="underline font-medium text-ink-900 hover:text-green-600">View payout account</Link>.
        </div>
      </div>

      {/* Payout Receipts Card */}
      <div className="bg-white p-6 rounded-sm shadow-sm border border-line">
        <div className="flex justify-between items-center mb-4">
          <h2 className="font-serif font-bold text-lg text-ink-900">Payout receipts</h2>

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
              {receipts.map((receipt) => (
                <tr key={receipt.id}>
                  <td className="py-3.5 px-4 font-mono text-ink-700">{receipt.id}</td>
                  <td className="py-3.5 px-4 text-ink-900">{receipt.event}</td>
                  <td className="py-3.5 px-4 text-ink-600">{receipt.stage}</td>
                  <td className="py-3.5 px-4 text-ink-900">LKR {formatLkr(receipt.net)}</td>
                  <td className="py-3.5 px-4 text-ink-500">{receipt.dateLabel}</td>
                  <td className="py-3.5 px-4 text-right">
                    <a href={`/api/vendor/payouts/${receipt.id}/receipt`} download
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
