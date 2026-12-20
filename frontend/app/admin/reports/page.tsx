'use client';

import { useState } from 'react';
import { ArrowDownToLine, FileBarChart2 } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

const reports = [
  { name: 'Event performance', period: 'October 2026', rows: '18 events', status: 'Ready' },
  { name: 'Vendor payouts', period: 'October 2026', rows: '42 payouts', status: 'Ready' },
  { name: 'Guest check-in summary', period: 'October 2026', rows: '1,284 guests', status: 'Ready' },
];

export default function ReportsPage() {
  const [downloadMessage, setDownloadMessage] = useState('');

  const downloadReport = (reportName: string) => {
    const csv = [
      ['Report', 'Period', 'Records'],
      [reportName, 'October 2026', reports.find((report) => report.name === reportName)?.rows ?? ''],
    ]
      .map((row) => row.map((value) => `"${value.replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${reportName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-october-2026.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloadMessage(`${reportName} report downloaded.`);
  };

  return (
    <WorkspacePageLayout
      title="Reports"
      description="Quick summaries from your event workspace."
    >
      {downloadMessage && (
        <p aria-live="polite" className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700" role="status">
          {downloadMessage}
        </p>
      )}
      <section aria-label="Available reports" className="grid gap-3 md:grid-cols-3">
        {reports.map((report) => (
          <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm" key={report.name}>
            <div className="flex items-start justify-between gap-4">
              <span className="rounded-md bg-emerald-100 p-2 text-emerald-800"><FileBarChart2 size={18} /></span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800">{report.status}</span>
            </div>
            <h2 className="mt-3 text-lg font-semibold text-slate-900">{report.name}</h2>
            <p className="mt-1 text-xs text-slate-500">{report.period} · {report.rows}</p>
            <button
              className="mt-3 inline-flex items-center gap-2 rounded-md bg-emerald-800 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-900"
              onClick={() => downloadReport(report.name)}
              type="button"
            >
              <ArrowDownToLine size={16} />
              Download CSV
            </button>
          </article>
        ))}
      </section>
    </WorkspacePageLayout>
  );
}
