'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  CalendarDays,
  Check,
  ChevronDown,
  FileSpreadsheet,
  Filter,
  Search,
  X,
} from 'lucide-react';
import { Sidebar } from '@/components/admin/navigation/sidebar';
import {
  FinancePayout,
  FinancePayoutStatus,
  formatLkr,
} from '@/services/financeApi';
import { paymentRequest, rows, type Stage } from '@/services/paymentApi';

type Period = 'This month' | 'Quarter' | 'Year' | 'Custom';
type ExportFormat = 'csv' | 'pdf';

interface DateRange {
  from: string;
  to: string;
}

interface MonthSummary {
  date: Date;
  gross: number;
  commission: number;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STATUS_OPTIONS: FinancePayoutStatus[] = ['Paid', 'Processing', 'On hold', 'Failed'];

function localDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function getPeriodRange(period: Period, customRange: DateRange, now: Date): DateRange {
  if (period === 'Custom') return customRange;

  const firstDay =
    period === 'This month'
      ? new Date(now.getFullYear(), now.getMonth(), 1)
      : period === 'Quarter'
        ? new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
        : new Date(now.getFullYear(), 0, 1);

  return { from: localDateString(firstDay), to: localDateString(now) };
}

function getMonthSummaries(records: FinancePayout[], range: DateRange): MonthSummary[] {
  if (!range.from || !range.to || range.from > range.to) return [];

  const first = new Date(`${range.from}T00:00:00`);
  const last = new Date(`${range.to}T00:00:00`);
  const months: MonthSummary[] = [];

  for (
    let cursor = new Date(first.getFullYear(), first.getMonth(), 1);
    cursor <= last;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
  ) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    const monthlyRecords = records.filter((record) => record.date.slice(0, 7) === key);
    months.push({
      date: new Date(cursor),
      gross: monthlyRecords.reduce((sum, record) => sum + record.gross, 0),
      commission: monthlyRecords.reduce((sum, record) => sum + record.commission, 0),
    });
  }

  return months;
}

function formatPdfText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '-')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function createPdfBlob(reportLines: string[]): Blob {
  const wrappedLines = reportLines.flatMap((line) => {
    if (line.length <= 92) return [line];
    const pieces: string[] = [];
    for (let index = 0; index < line.length; index += 88) {
      pieces.push(line.slice(index, index + 88));
    }
    return pieces;
  });
  const linesPerPage = 48;
  const pageLines: string[][] = [];
  for (let index = 0; index < wrappedLines.length; index += linesPerPage) {
    pageLines.push(wrappedLines.slice(index, index + linesPerPage));
  }
  const pages = pageLines.length ? pageLines : [['EventHub Finance Report']];
  const objects: string[] = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';

  const pageReferences: string[] = [];
  pages.forEach((lines, index) => {
    const pageObjectId = 4 + index * 2;
    const contentObjectId = pageObjectId + 1;
    const textOperations = [
      'BT',
      '/F1 10 Tf',
      '50 790 Td',
      '15 TL',
      ...lines.map((line) => `(${formatPdfText(line)}) Tj T*`),
      'ET',
    ].join('\n');

    objects[pageObjectId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectId} 0 R >>`;
    objects[contentObjectId] =
      `<< /Length ${textOperations.length} >>\nstream\n${textOperations}\nendstream`;
    pageReferences.push(`${pageObjectId} 0 R`);
  });

  objects[2] = `<< /Type /Pages /Kids [${pageReferences.join(' ')}] /Count ${pages.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 1; index < objects.length; index += 1) {
    offsets[index] = pdf.length;
    pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const crossReferenceOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let index = 1; index < objects.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${crossReferenceOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string | number): string {
  const text = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'"+value : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatRangeLabel(range: DateRange): string {
  if (!range.from || !range.to) return 'Choose a date range';
  const formatter = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${formatter.format(new Date(`${range.from}T00:00:00`))} – ${formatter.format(
    new Date(`${range.to}T00:00:00`)
  )}`;
}

function FinanceChart({ summaries }: { summaries: MonthSummary[] }) {
  const chartWidth = Math.max(660, summaries.length * 66 + 36);
  const chartHeight = 250;
  const plotTop = 18;
  const plotBottom = 190;
  const plotHeight = plotBottom - plotTop;
  const maximum = Math.max(1, ...summaries.map(month => Math.max(month.gross, month.commission * 10)));
  const gridValues = [0, 0.5, 1];

  return (
    <div className="overflow-x-auto">
      {summaries.length === 0 ? (
        <div className="flex h-56 items-center justify-center text-sm text-slate-500">
          No monthly activity for this date range.
        </div>
      ) : (
        <svg
          aria-label="Gross and commission by month"
          className="min-w-full"
          height={chartHeight}
          role="img"
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          width={chartWidth}
        >
          {gridValues.map((fraction) => {
            const y = plotBottom - fraction * plotHeight;
            return (
              <g key={fraction}>
                <line x1="30" x2={chartWidth - 8} y1={y} y2={y} stroke="var(--line)" strokeDasharray="3 5" />
                <text x="0" y={y + 4} fill="var(--ink-subtle)" fontSize="10">
                  {fraction === 0 ? '0' : `${Math.round((maximum * fraction) / 1000)}k`}
                </text>
              </g>
            );
          })}
          {summaries.map((month, index) => {
            const center = 52 + index * 66;
            const grossHeight = (month.gross / maximum) * plotHeight;
            const commissionHeight = (month.commission * 10 / maximum) * plotHeight;
            return (
              <g key={`${month.date.getFullYear()}-${month.date.getMonth()}`}>
                <rect
                  x={center - 17}
                  y={plotBottom - grossHeight}
                  width="22"
                  height={grossHeight}
                  rx="5"
                  fill={index === summaries.length-1 ? '#236865' : '#dbecec'}
                />
                <rect
                  x={center + 8}
                  y={plotBottom - commissionHeight}
                  width="14"
                  height={commissionHeight}
                  rx="4"
                  fill={index === summaries.length-1 ? '#123b3b' : '#e2e8f0'}
                />
                <text x={center - 2} y="216" textAnchor="middle" fill="var(--ink-muted)" fontSize="10">
                  {MONTH_NAMES[month.date.getMonth()]}
                </text>
                <text x={center - 2} y="231" textAnchor="middle" fill="var(--ink-subtle)" fontSize="9">
                  {String(month.date.getFullYear()).slice(-2)}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export default function FinancePage() {
  const [payouts, setPayouts] = useState<FinancePayout[]>([]);
  const [referenceDate, setReferenceDate] = useState<Date | null>(null);
  const [period, setPeriod] = useState<Period>('This month');
  const [customRange, setCustomRange] = useState<DateRange>({ from: '', to: '' });
  const [eventFilter, setEventFilter] = useState('All events');
  const [customerFilter, setCustomerFilter] = useState('All customers');
  const [vendorFilter, setVendorFilter] = useState('All vendors');
  const [statusFilter, setStatusFilter] = useState('All statuses');
  const [searchText, setSearchText] = useState('');
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [includeTotals, setIncludeTotals] = useState(true);
  const [includeCategoryBreakdown, setIncludeCategoryBreakdown] = useState(true);
  const [includeStagePayouts, setIncludeStagePayouts] = useState(false);
  const [includeFailedPayouts, setIncludeFailedPayouts] = useState(true);
  const [exportRange, setExportRange] = useState<DateRange>({ from: '', to: '' });
  const [page, setPage] = useState(0);
  const [loadMessage, setLoadMessage] = useState('Loading payouts…');
  const [stages, setStages] = useState<Stage[]>([]);
  const FINANCE_EVENTS = ['All events', ...new Set([...payouts.map(p=>p.eventName),...stages.map(s=>s.event_name)])];
  const eventStages = stages.filter(s=>eventFilter==='All events'||s.event_name===eventFilter);
  const [stageError,setStageError]=useState(false);
  useEffect(()=>{
    function escape(e:KeyboardEvent){if(e.key==='Escape')setIsExportOpen(false)}
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[]);
  const [busyStage, setBusyStage] = useState('');
  const [revision, setRevision] = useState(0);
  async function decide(stage: Stage) {
    const action = stage.milestone_status === 'approved' ? 'release' : 'approve';
    if (busyStage || !window.confirm(`${action === 'release' ? 'Queue payout for' : 'Approve'} ${stage.business_name} · ${stage.milestone_name} · LKR ${stage.amount}?`)) return;
    setBusyStage(stage.milestone_id);
    try {
      await paymentRequest('admin/milestones/'+stage.milestone_id+'/'+action, {method:'POST'});
      setStages([]);
      setRevision(value => value+1);
    } catch (err) {
      setLoadMessage(err instanceof Error ? err.message : 'Unable to update milestone.');
    } finally { setBusyStage(''); }
  }
  const [toast, setToast] = useState<{ message: string; error: boolean } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const range = referenceDate
    ? getPeriodRange(period, customRange, referenceDate)
    : { from: '', to: '' };
  const invalidRange = !range.from || !range.to || range.from > range.to;
  const invalidExportRange =
    !exportRange.from || !exportRange.to || exportRange.from > exportRange.to;

  const matchingPayouts = useMemo(
    () =>
      payouts.filter((record) => {
        const searchMatches =
          !searchText.trim() ||
          `${record.vendor} ${record.customer} ${record.eventName}`.toLowerCase().includes(searchText.trim().toLowerCase());
        return (
          (eventFilter === 'All events' || record.eventName === eventFilter) &&
          (customerFilter === 'All customers' || record.customer === customerFilter) &&
          (vendorFilter === 'All vendors' || record.vendor === vendorFilter) &&
          (statusFilter === 'All statuses' || record.status === statusFilter) &&
          searchMatches
        );
      }),
    [payouts, eventFilter, customerFilter, vendorFilter, statusFilter, searchText]
  );

  const filteredPayouts = useMemo(
    () => matchingPayouts.filter((record) => record.date >= range.from && record.date <= range.to),
    [matchingPayouts, range.from, range.to]
  );

  const exportPayouts = useMemo(
    () => matchingPayouts.filter((record) => record.date >= exportRange.from && record.date <= exportRange.to),
    [matchingPayouts, exportRange.from, exportRange.to]
  );

  const totals = useMemo(
    () =>
      filteredPayouts.reduce(
        (sum, record) => ({
          gross: sum.gross + record.gross,
          commission: sum.commission + record.commission,
          net: sum.net + record.net,
          paid: sum.paid + (record.status === 'Paid' ? record.net : 0),
          pending: sum.pending + (record.status === 'Processing' ? record.net : 0),
          failed: sum.failed + (record.status === 'Failed' ? record.net : 0),
          escrow: sum.escrow + (record.status === 'On hold' ? record.net : 0),
        }),
        { gross: 0, commission: 0, net: 0, paid: 0, pending: 0, failed: 0, escrow: 0 }
      ),
    [filteredPayouts]
  );

  const monthlySummaries = period==='This month' && referenceDate
    ? getMonthSummaries(matchingPayouts.filter(p=>p.date<=range.to),{
        from:localDateString(new Date(referenceDate.getFullYear(),referenceDate.getMonth()-11,1)),to:range.to})
    : getMonthSummaries(filteredPayouts,range);

  const customers = [...new Set(payouts.map((record) => record.customer))];
  const vendors = [...new Set(payouts.map((record) => record.vendor))];
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(filteredPayouts.length / pageSize));
  const visiblePayouts = filteredPayouts.slice(page * pageSize, (page + 1) * pageSize);
  const showToast = (message: string, error = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, error });
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  };

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    []
  );

  const openExport = (format: ExportFormat) => {
    setExportFormat(format);
    setExportRange(range);
    setIncludeStagePayouts(format === 'csv');
    setIsExportOpen(true);
  };

  const exportReport = () => {
    if (loadMessage) { showToast(loadMessage,true); return; }
    if (invalidExportRange) {
      showToast('Choose a valid date range before exporting.', true);
      return;
    }

    const eventLabel = eventFilter === 'All events' ? 'All events' : eventFilter;
    const filenameDate = localDateString(new Date());
    const reportPayouts = exportPayouts.filter(
      (record) => includeFailedPayouts || record.status !== 'Failed'
    );
    const reportTotals = reportPayouts.reduce(
      (sum, record) => ({
        gross: sum.gross + record.gross,
        commission: sum.commission + record.commission,
        net: sum.net + record.net,
        paid: sum.paid + (record.status === 'Paid' ? record.net : 0),
        escrow: sum.escrow + (record.status === 'On hold' ? record.net : 0),
      }),
      { gross: 0, commission: 0, net: 0, paid: 0, escrow: 0 }
    );
    const reportCategories = new Map<string, number>();
    reportPayouts.forEach((record) => {
      reportCategories.set(record.category, (reportCategories.get(record.category) ?? 0) + record.gross);
    });
    try {
      if (exportFormat === 'csv') {
        const headers = ['Record type', 'Date', 'Event/Vendor', 'Category', 'Stage', 'Gross', 'Commission', 'Net', 'Status'];
        const rows: (string | number)[][] = [];
        if (includeTotals) {
          rows.push([
            'Totals', '', '', '', '', reportTotals.gross, reportTotals.commission, reportTotals.net,
            `${reportPayouts.length} payouts`,
          ]);
        }
        if (includeCategoryBreakdown) {
          reportCategories.forEach((gross, category) => {
            rows.push(['Category', '', '', category, '', gross, '', '', '']);
          });
        }
        if (includeStagePayouts) {
          reportPayouts.forEach((record) => {
            rows.push([
              'Stage payout',
              record.date,
              `${record.eventName} / ${record.vendor}`,
              record.category,
              record.stage,
              record.gross,
              record.commission,
              record.net,
              record.status,
            ]);
          });
        } else {
          const vendorTotals = new Map<
            string,
            {
              eventName: string;
              vendor: string;
              category: string;
              gross: number;
              commission: number;
              net: number;
            }
          >();
          reportPayouts.forEach((record) => {
            const key = `${record.eventName}\u0000${record.vendor}\u0000${record.category}`;
            const current = vendorTotals.get(key) ?? {
              eventName: record.eventName,
              vendor: record.vendor,
              category: record.category,
              gross: 0,
              commission: 0,
              net: 0,
            };
            current.gross += record.gross;
            current.commission += record.commission;
            current.net += record.net;
            vendorTotals.set(key, current);
          });
          vendorTotals.forEach((record) => {
            rows.push([
              'Payout',
              '',
              `${record.eventName} / ${record.vendor}`,
              record.category,
              '',
              record.gross,
              record.commission,
              record.net,
              '',
            ]);
          });
        }
        const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
        downloadBlob(
          new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
          `eventhub-finance-${filenameDate}.csv`
        );
        setIsExportOpen(false);
        showToast('Finance CSV exported');
        return;
      }

      const categories = reportCategories.size
        ? [...reportCategories.entries()].map(
            ([category, gross]) =>
              `  ${category}: ${formatLkr(gross)} (${reportTotals.gross === 0 ? '0.0' : ((gross / reportTotals.gross) * 100).toFixed(1)}%)`
          )
        : ['  No vendor category activity in this date range.'];
      const reportLines = [
        'EVENTHUB FINANCE REPORT',
        '==============================================',
        `Date range: ${formatRangeLabel(exportRange)}`,
        `Event: ${eventLabel}`,
        `Customer: ${customerFilter}`,
        `Vendor: ${vendorFilter}`,
        `Payout status: ${statusFilter}`,
      ];

      if (includeTotals) {
        reportLines.push(
          '',
          'KEY FINANCIAL TOTALS',
          `Gross bookings: ${formatLkr(reportTotals.gross)}`,
          `Commission earned: ${formatLkr(reportTotals.commission)}`,
          `Net to vendors: ${formatLkr(reportTotals.net)}`,
          `Paid to vendors: ${formatLkr(reportTotals.paid)}`,
          `On hold: ${formatLkr(reportTotals.escrow)}`,
          `Payout records: ${reportPayouts.length}`
        );
      }
      if (includeCategoryBreakdown) {
        reportLines.push('', 'VENDOR CATEGORY BREAKDOWN', ...categories);
      }
      if (includeFailedPayouts) {
        const failed = reportPayouts.filter(p=>p.status==='Failed');
        reportLines.push('', 'FAILED PAYOUTS ('+failed.length+')', ...failed.map(p=>
          [p.date,p.eventName,p.vendor,formatLkr(p.net)].join(' | ')));
      }
      if (includeStagePayouts) {
        reportLines.push('', 'STAGE PAYOUT DETAILS', 'Date | Event / Vendor | Stage | Gross | Commission | Net | Status');
        reportPayouts.forEach((record) => {
          reportLines.push(
            `${record.date} | ${record.eventName} / ${record.vendor} | ${record.stage} | ${formatLkr(
              record.gross
            )} | ${formatLkr(record.commission)} | ${formatLkr(record.net)} | ${record.status}`
          );
        });
      }

      downloadBlob(createPdfBlob(reportLines), `eventhub-finance-${filenameDate}.pdf`);
      setIsExportOpen(false);
      showToast('Finance PDF report downloaded');
    } catch (error) {
      showToast(
        `Could not export the finance report: ${
          error instanceof Error ? error.message : 'Unexpected download error'
        }`,
        true
      );
    }
  };

  const periodOptions: Period[] = ['This month', 'Quarter', 'Year', 'Custom'];

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const now = new Date();
      const initialRange = {
        from: localDateString(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: localDateString(now),
      };
      setReferenceDate(now);
      if (!revision && location.pathname === '/admin/reports') setIsExportOpen(true);
      void rows<Stage>('admin/milestones').then(items => {
        setStageError(false);
        setStages(items.filter(item => ['pending','eligible','held','approved'].includes(item.milestone_status)));
      }).catch(() => {setStages([]);setStageError(true)});
      void rows<Stage>('admin/payouts').then(items => {
        setPayouts(items.filter(r=>r.payout_status!=='cancelled').map(r => ({
          id: r.payout_id!, eventName: r.event_name, date: (r.transferred_at || r.queued_at || '').slice(0, 10),
          customer: r.customer ?? '—', vendor: r.business_name, category: r.category_name, stage: r.milestone_name,
          gross: r.amount, commission: r.commission_amount ?? 0, net: r.net ?? 0,
          status: r.payout_status === 'transferred' ? 'Paid' : r.payout_status === 'failed' ? 'Failed' :
            ['on_hold', 'cancelled'].includes(r.payout_status ?? '') ? 'On hold' : 'Processing',
        })));
        setLoadMessage('');
      }).catch(e => setLoadMessage(e.message));
      setCustomRange(initialRange);
      setExportRange(initialRange);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [revision]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setPage(0));
    return () => window.cancelAnimationFrame(frame);
  }, [range.from, range.to, eventFilter, customerFilter, vendorFilter, statusFilter, searchText]);

  return (
    <div className="flex min-h-screen bg-[var(--background)] font-sans text-slate-800">
      <Sidebar eventOptions={FINANCE_EVENTS} selectedEvent={eventFilter} onSelectedEventChange={setEventFilter} />

      <main className="min-w-0 flex-1 p-5 md:p-8 lg:p-10">
        <div className="mx-auto max-w-[1440px] space-y-6">
          {toast && (
            <div
              aria-live={toast.error ? 'assertive' : 'polite'}
              className={`fixed right-5 top-5 z-[70] flex items-center gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${
                toast.error
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : 'border-emerald-200 bg-white text-emerald-800'
              }`}
              role={toast.error ? 'alert' : 'status'}
            >
              {toast.error ? <X size={16} /> : <Check size={16} />}
              <span className="font-medium">{toast.message}</span>
            </div>
          )}

          {loadMessage && (
            <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {loadMessage}
            </p>
          )}

          <header className="flex flex-col justify-between gap-5 xl:flex-row xl:items-end">
            <div>
              <h1 className="font-serif text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">
                Finance
              </h1>
              <p className="mt-1 max-w-lg text-sm text-slate-500">
                Vendor payouts, commission and transfer status.
              </p>
            </div>
            <div className="flex flex-col gap-3 xl:items-end">
              <div className="flex flex-wrap gap-2">
                <div className="inline-flex overflow-hidden rounded-md border border-slate-200 bg-white">
                  {periodOptions.map((option) => (
                    <button
                      aria-pressed={period === option}
                      className={`border-r border-slate-200 px-3.5 py-2.5 text-sm font-medium transition last:border-r-0 ${
                        period === option
                          ? 'bg-[#236865] text-white'
                          : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                      }`}
                      key={option}
                      onClick={() => setPeriod(option)}
                      type="button"
                    >
                      {option}
                    </button>
                  ))}
                </div>
                <button
                  className="inline-flex items-center gap-2 border border-green-500 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-600 transition hover:bg-emerald-50"
                  onClick={() => openExport('csv')}
                  type="button"
                >
                  <FileSpreadsheet size={16} />
                  Export CSV
                </button>
                <button
                  className="inline-flex items-center gap-2 bg-[#236865] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
                  onClick={() => openExport('pdf')}
                  type="button"
                >
                  <ArrowDownToLine size={16} />
                  Export PDF
                </button>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <CalendarDays size={14} />
                {formatRangeLabel(range)}
              </span>
              {period === 'Custom' && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-medium text-slate-500" htmlFor="finance-from">From</label>
                  <input
                    className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    id="finance-from"
                    onChange={(event) => setCustomRange((current) => ({ ...current, from: event.target.value }))}
                    type="date"
                    value={customRange.from}
                  />
                  <label className="text-xs font-medium text-slate-500" htmlFor="finance-to">To</label>
                  <input
                    className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    id="finance-to"
                    onChange={(event) => setCustomRange((current) => ({ ...current, to: event.target.value }))}
                    type="date"
                    value={customRange.to}
                  />
                </div>
              )}
            </div>
          </header>
          {eventStages.length > 0 && <details className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Milestones awaiting review ({eventStages.length})</summary>
            {eventStages.map(s => <div className="flex flex-wrap items-center justify-between gap-3 border-t py-3" key={s.milestone_id}>
              <span>{s.event_name} · {s.business_name} · {s.milestone_name} · LKR {s.amount.toLocaleString('en-LK')}</span>
              <button disabled={!!busyStage} className="rounded border px-3 py-2 text-emerald-800" onClick={() => decide(s)}>
                {s.milestone_status === 'approved' ? 'Queue payout' : 'Approve'}
              </button>
            </div>)}
          </details>}

          {invalidRange && (
            <p className="text-sm text-rose-700" role="alert">
              The start date must be on or before the end date.
            </p>
          )}

          <section aria-label="Finance key performance indicators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Gross released',
                value: totals.gross,
                detail: `${filteredPayouts.length} stage payouts`,
              },
              {
                label: 'Commission',
                value: totals.commission,
                detail: `Average ${(totals.gross ? (totals.commission / totals.gross) * 100 : 0).toFixed(1)}%`,
              },
              {
                label: 'Net to vendors',
                value: totals.net,
                detail: `Paid ${formatLkr(totals.paid)} · Pending ${formatLkr(totals.pending)} · Failed ${formatLkr(totals.failed)}`,
              },
              {
                label: 'Still held in escrow',
                value: stageError ? null : eventStages.filter(s=>s.milestone_status==='held' && (vendorFilter==='All vendors'||s.business_name===vendorFilter)).reduce((sum,s)=>sum+Number(s.amount),0),
                detail: stageError ? 'Milestone data unavailable' : 'Current held stages across all dates',
              },
            ].map((item) => {
              return (
                <article className="rounded-md border border-slate-100 bg-white p-5 shadow-sm" key={item.label}>
                  <p className="text-xs font-medium text-slate-500">{item.label}</p>
                  <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{item.value===null?'—':formatLkr(item.value)}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">{item.detail}</p>
                </article>
              );
            })}
          </section>

          <section className="min-w-0 rounded-md border border-slate-100 bg-white p-5 shadow-sm md:p-6">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-slate-900">Gross and commission by month</h2>
                <p className="mt-1 text-xs text-slate-500">{period==='This month'?'Last 12 months including this month':'Monthly totals for the selected filters and period'}</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-[#236865]" />Gross</span>
                <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm bg-slate-200" />Commission (scaled ×10)</span>
              </div>
            </div>
            <FinanceChart summaries={monthlySummaries} />
          </section>

          <section className="overflow-hidden rounded-md border border-slate-100 bg-white shadow-sm">
            <div className="flex flex-col justify-between gap-4 border-b border-slate-100 px-5 py-5 md:flex-row md:items-center md:px-6">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-slate-900">Stage payouts</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <span className="sr-only">Search customers, vendors, or events</span>
                  <Search className="absolute left-3 top-3 text-slate-400" size={15} />
                  <input
                    aria-label="Search customers, vendors, or events"
                    className="w-full min-w-56 rounded-md border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    onChange={(event) => setSearchText(event.target.value)}
                    placeholder="Search event or vendor"
                    value={searchText}
                  />
                </label>
                <label className="relative">
                  <span className="sr-only">Filter by payout status</span>
                  <select
                    aria-label="Filter by payout status"
                    className="w-full min-w-36 appearance-none rounded-md border border-slate-200 bg-white px-3 py-2.5 pr-8 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    onChange={(event) => setStatusFilter(event.target.value)}
                    value={statusFilter}
                  >
                    <option>All statuses</option>
                    {STATUS_OPTIONS.map((status) => <option key={status}>{status}</option>)}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-3 text-slate-400" size={15} />
                </label>
                <details className="relative">
                  <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-600 hover:border-emerald-300 hover:text-emerald-700">
                    <Filter size={15} />
                    More filters
                  </summary>
                  <div className="absolute right-0 top-full z-20 mt-2 grid w-64 gap-2 rounded-md border border-slate-200 bg-white p-3 shadow-lg">
                    <label className="text-xs font-medium text-slate-500">
                      Event
                      <select
                        aria-label="Filter by event"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                        onChange={(event) => setEventFilter(event.target.value)}
                        value={eventFilter}
                      >
                        <option>All events</option>
                        {FINANCE_EVENTS.map((event) => <option key={event}>{event}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-500">
                      Customer
                      <select
                        aria-label="Filter by customer"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                        onChange={(event) => setCustomerFilter(event.target.value)}
                        value={customerFilter}
                      >
                        <option>All customers</option>
                        {customers.map((customer) => <option key={customer}>{customer}</option>)}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-500">
                      Vendor
                      <select
                        aria-label="Filter by vendor"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                        onChange={(event) => setVendorFilter(event.target.value)}
                        value={vendorFilter}
                      >
                        <option>All vendors</option>
                        {vendors.map((vendor) => <option key={vendor}>{vendor}</option>)}
                      </select>
                    </label>
                  </div>
                </details>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-emerald-50 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-6 py-3.5">Date</th>
                    <th className="px-6 py-3.5">Event / vendor</th>
                    <th className="px-6 py-3.5">Stage</th>
                    <th className="px-6 py-3.5 text-right">Gross</th>
                    <th className="px-6 py-3.5 text-right">Commission</th>
                    <th className="px-6 py-3.5 text-right">Net payout</th>
                    <th className="px-6 py-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiblePayouts.map((record) => (
                    <tr className="transition hover:bg-emerald-50/40" key={record.id}>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                        {new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(
                          new Date(`${record.date}T00:00:00`)
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <p className="font-medium text-slate-800">{record.eventName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{record.vendor} · {record.category}</p>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-slate-600">{record.stage}</td>
                      <td className="whitespace-nowrap px-6 py-4 text-right text-slate-700">{formatLkr(record.gross)}</td>
                      <td className="whitespace-nowrap px-6 py-4 text-right text-slate-500">{formatLkr(record.commission)}</td>
                      <td className="whitespace-nowrap px-6 py-4 text-right font-medium text-slate-800">{formatLkr(record.net)}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
                            record.status === 'Paid'
                              ? 'bg-emerald-50 text-emerald-500'
                              : record.status === 'Failed'
                                ? 'bg-rose-50 text-rose-700'
                                : record.status === 'Processing' || record.status === 'On hold'
                                  ? 'bg-amber-50 text-amber-500'
                                  : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {record.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredPayouts.length === 0 && (
                    <tr>
                      <td className="px-6 py-12 text-center text-sm text-slate-500" colSpan={7}>
                        No payouts match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between md:px-6">
              <span className="text-xs text-slate-500">
                Showing {filteredPayouts.length ? page * pageSize + 1 : 0}–{Math.min((page + 1) * pageSize, filteredPayouts.length)} of {filteredPayouts.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  className="rounded-md px-3 py-2 font-medium text-emerald-600 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                  disabled={page === 0}
                  onClick={() => setPage((current) => Math.max(0, current - 1))}
                  type="button"
                >
                  Previous
                </button>
                <button
                  className="rounded-md border border-green-500 px-4 py-2 font-medium text-emerald-600 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-300 disabled:hover:bg-transparent"
                  disabled={page + 1 >= pageCount}
                  onClick={() => setPage((current) => Math.min(pageCount - 1, current + 1))}
                  type="button"
                >
                  Next page
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>

      {isExportOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsExportOpen(false);
          }}
        >
          <section
            aria-labelledby="export-modal-title"
            aria-modal="true"
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded bg-white shadow-2xl"
            role="dialog"
          >
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="font-serif text-xl font-semibold text-slate-900" id="export-modal-title">
                  Export finance report
                </h2>
                <p className="mt-1 text-sm text-slate-500">Choose a date range and report contents.</p>
              </div>
              <button
                aria-label="Close export dialog"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setIsExportOpen(false)}
                type="button"
              >
                <X size={19} />
              </button>
            </div>
            <div className="max-h-[70vh] space-y-5 overflow-y-auto px-6 py-5">
              <div>
                <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">
                    From
                    <input
                      className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                      onChange={(event) => setExportRange((current) => ({ ...current, from: event.target.value }))}
                      type="date"
                      value={exportRange.from}
                    />
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    To
                    <input
                      className="mt-1.5 w-full rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                      onChange={(event) => setExportRange((current) => ({ ...current, to: event.target.value }))}
                      type="date"
                      value={exportRange.to}
                    />
                  </label>
                </div>
                {invalidExportRange && (
                  <p className="mb-3 text-xs text-rose-700" role="alert">
                    The start date must be on or before the end date.
                  </p>
                )}
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Format</p>
                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                    <input
                      checked={exportFormat === 'pdf'}
                      className="h-4 w-4 accent-teal-800"
                      name="finance-export-format"
                      onChange={() => {
                        setExportFormat('pdf');
                        setIncludeStagePayouts(false);
                      }}
                      type="radio"
                    />
                    PDF summary
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                    <input
                      checked={exportFormat === 'csv'}
                      className="h-4 w-4 accent-teal-800"
                      name="finance-export-format"
                      onChange={() => {
                        setExportFormat('csv');
                        setIncludeStagePayouts(true);
                      }}
                      type="radio"
                    />
                    CSV, one row per payout
                  </label>
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Include</p>
                <div className="space-y-1">
                  <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-sm text-slate-600">
                    <input
                      checked={includeTotals}
                      className="h-4 w-4 accent-teal-800"
                      onChange={(event) => setIncludeTotals(event.target.checked)}
                      type="checkbox"
                    />
                    Gross, commission and net totals
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-sm text-slate-600">
                    <input
                      checked={includeCategoryBreakdown}
                      className="h-4 w-4 accent-teal-800"
                      onChange={(event) => setIncludeCategoryBreakdown(event.target.checked)}
                      type="checkbox"
                    />
                    Breakdown by vendor category
                  </label>
                  <label className={`flex items-center gap-3 rounded-md px-1 py-2 text-sm ${exportFormat === 'pdf' ? 'cursor-not-allowed text-slate-400' : 'cursor-pointer text-slate-600'}`}>
                    <input
                      checked={includeStagePayouts}
                      className="h-4 w-4 accent-teal-800"
                      disabled={exportFormat === 'pdf'}
                      onChange={(event) => setIncludeStagePayouts(event.target.checked)}
                      type="checkbox"
                    />
                    Every stage payout (CSV only)
                  </label>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md px-1 py-2 text-sm text-slate-600">
                    <input
                      checked={includeFailedPayouts}
                      className="h-4 w-4 accent-teal-800"
                      onChange={(event) => setIncludeFailedPayouts(event.target.checked)}
                      type="checkbox"
                    />
                    Failed payouts
                  </label>
                </div>
              </div>
              <div className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                {formatRangeLabel(exportRange)} · {exportPayouts.filter((record) => includeFailedPayouts || record.status !== 'Failed').length} payout records
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <button
                className="rounded-md border border-green-500 bg-white px-4 py-2.5 text-sm font-medium text-emerald-600 transition hover:bg-emerald-50"
                onClick={() => setIsExportOpen(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center gap-2 rounded-md bg-[#236865] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={invalidExportRange || !!loadMessage}
                onClick={exportReport}
                type="button"
              >
                <ArrowDownToLine size={16} />
                Export {exportFormat.toUpperCase()}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
