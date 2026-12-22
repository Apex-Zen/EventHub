'use client';

import { ArrowDownToLine, ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';

const monthlyValues = [
  { month: 'May', value: 4.8 },
  { month: 'Jun', value: 5.4 },
  { month: 'Jul', value: 6.1 },
  { month: 'Aug', value: 7.3 },
  { month: 'Sep', value: 7.9 },
  { month: 'Oct', value: 8.6 },
];

const categories = [
  ['Venues', '38%'],
  ['Catering', '24%'],
  ['Photography', '14%'],
  ['Decoration', '11%'],
  ['Sound and lights', '8%'],
  ['Other', '5%'],
] as const;

const vendors = [
  ['Waters Edge', 'Venue', '24', 'LKR 9.8 M', '4.7', '0'],
  ['Ceylon Spice Caterers', 'Catering', '31', 'LKR 6.2 M', '4.6', '1'],
  ['Lens & Light Studio', 'Photography', '22', 'LKR 3.9 M', '4.8', '0'],
  ['Petal & Frame Decor', 'Decoration', '19', 'LKR 2.7 M', '4.3', '4'],
] as const;

export default function AnalyticsPage() {
  const router = useRouter();
  const exportReport = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Gross booking value', 'LKR 48.6 M'],
      ['Commission earned', 'LKR 5.1 M'],
      ['Bookings', '214'],
      ['Cancellation rate', '4.2%'],
    ];
    const csv = rows.map((row) => row.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'executive-analytics.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <WorkspacePageLayout
      title="Executive analytics"
      description="How the marketplace is doing."
    >
      <div className="-mt-1 flex justify-end gap-2">
        <button type="button" className="inline-flex h-9 items-center gap-2 rounded-md border border-emerald-200 bg-white px-3 text-xs font-semibold text-emerald-800">
          Last 6 months
          <ChevronDown size={14} />
        </button>
        <button type="button" onClick={exportReport} className="inline-flex h-9 items-center gap-2 rounded-md bg-[var(--color-primary-pressed)] px-4 text-xs font-semibold text-white hover:bg-[var(--color-primary)]">
          <ArrowDownToLine size={14} />
          Export report
        </button>
      </div>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Analytics summary">
        {[
          ['Gross booking value', 'LKR 48.6 M', '+18% vs last period'],
          ['Commission earned', 'LKR 5.1 M', '10.5% average'],
          ['Bookings', '214', '38 this month'],
          ['Cancellation rate', '4.2%', '9 of 214'],
        ].map(([label, value, detail]) => (
          <article key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-2 font-sans text-2xl font-semibold tracking-tight text-[var(--color-ink)] tabular-nums">{value}</p>
            <p className="mt-1 font-sans text-[11px] font-medium text-slate-500 tabular-nums">{detail}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <article className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-slate-900">Gross booking value by month</h2>
            <span className="text-xs text-emerald-700">LKR millions</span>
          </div>
          <div className="mt-3 grid h-44 grid-cols-6 items-end gap-4 border-b border-slate-100 px-3 pb-2">
            {monthlyValues.map((item) => (
              <div key={item.month} className="flex h-full flex-col justify-end gap-2 text-center">
                <div
                  className={`mx-auto w-full max-w-9 rounded-t-sm ${item.month === 'Oct' ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-success-tint)]'}`}
                  style={{ height: `${(item.value / 8.6) * 100}%` }}
                  title={`LKR ${item.value} M`}
                />
                <span className="font-sans text-[11px] font-medium text-slate-500 tabular-nums">{item.month}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="font-serif text-xl font-bold text-slate-900">Top categories</h2>
          <div className="mt-3 divide-y divide-slate-100">
            {categories.map(([name, value]) => (
              <div key={name} className="flex items-center justify-between py-2 text-sm">
                <span className="text-slate-600">{name}</span>
                <span className="font-sans text-slate-500 font-medium tabular-nums">{value}</span>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="font-serif text-xl font-bold text-slate-900">Top vendors</h2>
          <button type="button" onClick={() => router.push('/admin/vendors')} className="text-xs font-medium text-emerald-800 transition hover:text-emerald-950">View all</button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>{['Vendor', 'Category', 'Bookings', 'Revenue', 'Score', 'Late check-ins'].map((heading) => <th key={heading} className="px-4 py-2 font-semibold">{heading}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendors.map((row) => (
                <tr key={row[0]} className="hover:bg-emerald-50/40">
                  {row.map((cell, index) => (
                    <td key={`${row[0]}-${index}`} className={`px-4 py-2.5 ${index === 0 ? 'font-medium text-slate-800' : 'text-slate-600'} ${index >= 2 ? 'tabular-nums' : ''}`}>
                      {index === 5 && cell !== '0' ? <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">{cell}</span> : cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </WorkspacePageLayout>
  );
}
