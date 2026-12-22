'use client';

import { ArrowDownToLine } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

const scansByTime = [
  { time: '5 pm', scans: 78 },
  { time: '6 pm', scans: 246 },
  { time: '7 pm', scans: 392 },
  { time: '8 pm', scans: 211 },
  { time: '9 pm', scans: 84 },
  { time: '10 pm', scans: 23 },
];

const gateRows = [
  { gate: 'Main gate (Fort entrance)', phones: '2 phones', scanned: 712, refused: 14, lastScan: '10.41 pm' },
  { gate: 'VIP gate', phones: '1 phone', scanned: 198, refused: 3, lastScan: '10.12 pm' },
  { gate: 'Side gate (rampart)', phones: '1 phone', scanned: 124, refused: 4, lastScan: '9.58 pm' },
];

function downloadGateReport() {
  const rows = [
    ['Gate scan report', 'Galle Fort Jazz Night'],
    ['Scans by time', 'Scans'],
    ...scansByTime.map(({ time, scans }) => [time, String(scans)]),
    [],
    ['Gate', 'Scan link opened by', 'Scans', 'Refused', 'Last scan'],
    ...gateRows.map(({ gate, phones, scanned, refused, lastScan }) => [
      gate,
      phones,
      String(scanned),
      String(refused),
      lastScan,
    ]),
  ];
  const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'galle-fort-jazz-night-gate-scan-report.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function GatesPage() {
  const maxScans = Math.max(...scansByTime.map(({ scans }) => scans));
  const chartWidth = 640;
  const chartHeight = 220;
  const plotBottom = 174;
  const plotTop = 16;

  return (
    <WorkspacePageLayout
      title="Gate scan report"
      description="Galle Fort Jazz Night · Sat 24 Oct · public event"
    >
      <div className="flex flex-wrap justify-end gap-2">
        <span className="inline-flex items-center border border-emerald-700 bg-white px-4 py-2.5 text-sm font-medium text-emerald-800">
          Galle Fort Jazz Night
        </span>
        <button
          className="inline-flex items-center gap-2 rounded-md bg-green-500 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-green-600"
          onClick={downloadGateReport}
          type="button"
        >
          <ArrowDownToLine size={16} />
          Export CSV
        </button>
      </div>

      <section aria-label="Gate scan summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Tickets sold', value: '1,200', note: '' },
          { label: 'Scanned in', value: '1,034', note: '86%' },
          { label: 'Not yet arrived', value: '166', note: '' },
          { label: 'Refused at gate', value: '21', note: 'already used, wrong event, invalid' },
        ].map((item) => (
          <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm" key={item.label}>
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
              {item.value}
            </p>
            {item.note && <p className="mt-1 text-[11px] text-slate-400">{item.note}</p>}
          </article>
        ))}
      </section>

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.9fr)]">
        <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          <div className="mb-2">
            <h2 className="text-xl font-semibold text-slate-900">Scans by time</h2>
          </div>
          <div className="overflow-x-auto">
            <svg
              aria-label="Scans from 5 pm to 10 pm"
              className="min-w-[450px]"
              height={chartHeight}
              role="img"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              width="100%"
            >
              {[0, 0.5, 1].map((fraction) => {
                const y = plotBottom - fraction * (plotBottom - plotTop);
                return (
                  <g key={fraction}>
                    <line x1="38" x2={chartWidth - 8} y1={y} y2={y} stroke="var(--line)" strokeDasharray="4 5" />
                    <text fill="var(--ink-muted)" fontSize="11" x="0" y={y + 4}>{Math.round(maxScans * fraction)}</text>
                  </g>
                );
              })}
              {scansByTime.map(({ time, scans }, index) => {
                const x = 68 + index * 94;
                const barHeight = (scans / maxScans) * (plotBottom - plotTop);
                return (
                  <g key={time}>
                    <rect
                      fill={index === 2 ? 'var(--color-primary)' : 'var(--color-primary-tint)'}
                      height={barHeight}
                      rx="5"
                      width="38"
                      x={x}
                      y={plotBottom - barHeight}
                    />
                    <text fill="var(--ink-muted)" fontSize="11" textAnchor="middle" x={x + 19} y="199">{time}</text>
                  </g>
                );
              })}
            </svg>
          </div>
        </article>

        <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          <h2 className="text-xl font-semibold text-slate-900">Refused scans</h2>
          <ul className="mt-3 space-y-3">
            {[
              ['Already used', '12'],
              ['Wrong event', '6'],
              ['Invalid or fake code', '3'],
            ].map(([label, count]) => (
              <li className="flex items-center justify-between gap-2" key={label}>
                <span className="text-sm leading-4 text-slate-600">{label}</span>
                <span className="text-sm tabular-nums text-slate-500">{count}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm">
        <div className="px-4 pt-4 md:px-5">
          <h2 className="text-xl font-semibold text-slate-900">By gate</h2>
        </div>
        <div className="overflow-x-auto px-4 pb-4 pt-3 md:px-5">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-emerald-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">Gate</th>
                <th className="px-3 py-3">Scan link opened by</th>
                <th className="px-3 py-3">Scans</th>
                <th className="px-3 py-3">Refused</th>
                <th className="px-3 py-3">Last scan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gateRows.map((row) => (
                <tr className="transition hover:bg-emerald-50/40" key={row.gate}>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">{row.gate}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">{row.phones}</td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">{row.scanned}</td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">{row.refused}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">{row.lastScan}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </WorkspacePageLayout>
  );
}
