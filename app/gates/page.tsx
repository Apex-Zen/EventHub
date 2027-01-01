"use client";

import { ArrowDownToLine } from "lucide-react";
import { WorkspacePageLayout } from "@/components/admin/navigation/WorkspacePageLayout";

import { useState, useEffect } from "react";
import { useReport } from "@/components/admin/manager/useReport";
type Report = {
  event: {
    name: string;
    date: string;
    stats: { ticketsSold: number; letIn: number; rejected: number };
  };
  gateRows: {
    gate: string;
    openedLinks: number;
    scanned: number;
    refused: number;
    lastScan: string | null;
  }[];
  scansByTime: { time: string; scans: number }[];
  refusals: Record<string, number>;
};
export default function GatesPage() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const { data: events, status } = useReport<{
    id: string;
    code: string | null;
    name: string;
    date: string;
    visibility: string;
  }>("events");
  const [selected, setSelected] = useState("");
  const label = (e: (typeof events)[number]) =>
    e.name + " · " + e.date + " · " + e.id.slice(0, 6);
  const active =
    events.find((e) => label(e) === selected) ??
    events.find(
      (e) =>
        typeof window !== "undefined" &&
        [e.id, e.code].includes(
          new URLSearchParams(location.search).get("event") || "",
        ),
    ) ??
    events[0];
  const key = active?.id;
  function choose(value: string) {
    setSelected(value);
    setReport(undefined);
    setError("");
  }
  const url =
    "/api/scanner/events/" + encodeURIComponent(key ?? "") + "/report";
  useEffect(() => {
    const ctrl = new AbortController();
    let timer: number;
    if (!key) return;
    const id = key;
    async function load() {
      try {
        const res = await fetch(
          "/api/scanner/events/" + encodeURIComponent(id) + "/report",
          { signal: ctrl.signal, cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) throw Error(data.error);
        if (!ctrl.signal.aborted) {
          setReport(data);

          setError("");
        }
      } catch (e) {
        if (!ctrl.signal.aborted)
          setError(e instanceof Error ? e.message : "Gate report unavailable");
      }
      if (!ctrl.signal.aborted) timer = window.setTimeout(load, 15000);
    }
    void load();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [key]);
  const gateRows = report?.gateRows ?? [],
    scansByTime = report?.scansByTime ?? [];
  const stats = report?.event.stats;
  const maxScans = Math.max(1, ...scansByTime.map((r) => r.scans));
  const chartWidth = Math.max(640, scansByTime.length * 94 + 76);
  const chartHeight = 220;
  const plotBottom = 174;
  const plotTop = 16;

  return (
    <WorkspacePageLayout
      title="Gate scan report"
      sidebarProps={{
        eventOptions: events.map(label),
        selectedEvent: active ? label(active) : "Select an event",
        onSelectedEventChange: choose,
      }}
      description={
        active
          ? [active.name, active.date, active.visibility + " event"].join(" · ")
          : status || "No events available"
      }
    >
      <div className="flex flex-wrap justify-end gap-2">
        <select
          aria-label="Report event"
          className="max-w-full border border-teal-800 bg-white px-4 py-3 text-sm text-teal-800"
          value={active ? label(active) : ""}
          onChange={(e) => choose(e.target.value)}
        >
          {events.map((e) => (
            <option key={e.id}>{label(e)}</option>
          ))}
        </select>
        <a
          className="inline-flex items-center gap-2 rounded-md bg-[#236865] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-green-600"
          aria-disabled={!report}
          href={report ? url + "?format=csv" : undefined}
          download
        >
          <ArrowDownToLine size={16} />
          Export CSV
        </a>
      </div>

      {error && <p role="alert">{error}</p>}
      <section
        aria-label="Gate scan summary"
        className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {[
          {
            label: active?.visibility === "private" ? "Guests" : "Tickets sold",
            value: stats?.ticketsSold ?? "—",
            note: "",
          },
          {
            label: "Scanned in",
            value: stats?.letIn ?? "—",
            note: stats?.ticketsSold
              ? Math.round((100 * stats.letIn) / stats.ticketsSold) + "%"
              : "",
          },
          {
            label: "Not yet arrived",
            value: stats ? Math.max(0, stats.ticketsSold - stats.letIn) : "—",
            note: "",
          },
          {
            label: "Refused at gate",
            value: stats?.rejected ?? "—",
            note: "already used, wrong event, invalid",
          },
        ].map((item) => (
          <article
            className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm"
            key={item.label}
          >
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-1.5 tabular-nums text-2xl font-semibold tracking-tight text-slate-900">
              {item.value}
            </p>
            {item.note && (
              <p className="mt-1 text-[11px] text-slate-400">{item.note}</p>
            )}
          </article>
        ))}
      </section>

      <section className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,0.9fr)]">
        <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          <div className="mb-2">
            <h2 className="font-serif text-2xl font-semibold text-slate-900">
              Scans by time
            </h2>
          </div>
          <div className="overflow-x-auto">
            <svg
              aria-label="Admissions by hour"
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
                    <line
                      x1="38"
                      x2={chartWidth - 8}
                      y1={y}
                      y2={y}
                      stroke="var(--line)"
                      strokeDasharray="4 5"
                    />
                    <text fill="var(--ink-muted)" fontSize="11" x="0" y={y + 4}>
                      {Math.round(maxScans * fraction)}
                    </text>
                  </g>
                );
              })}
              {scansByTime.map(({ time, scans }, index) => {
                const x = 68 + index * 94;
                const barHeight = (scans / maxScans) * (plotBottom - plotTop);
                return (
                  <g key={time}>
                    <rect
                      fill={
                        scans === maxScans
                          ? "var(--color-primary)"
                          : "var(--color-primary-tint)"
                      }
                      height={barHeight}
                      rx="5"
                      width="38"
                      x={x}
                      y={plotBottom - barHeight}
                    />
                    <text
                      fill="var(--ink-muted)"
                      fontSize="11"
                      textAnchor="middle"
                      x={x + 19}
                      y="199"
                    >
                      {time.slice(11, 16)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </article>

        <article className="rounded-lg border border-slate-100 bg-white p-4 shadow-sm md:p-5">
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            Refused scans
          </h2>
          <ul className="mt-3 space-y-3">
            {Object.entries(report?.refusals ?? {}).map(([label, count]) => (
              <li
                className="flex items-center justify-between gap-2"
                key={label}
              >
                <span className="text-sm leading-4 text-slate-600">
                  {label === "not_recognized"
                    ? "Invalid or fake code"
                    : label.replaceAll("_", " ")}
                </span>
                <span className="text-sm tabular-nums text-slate-500">
                  {count}
                </span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="overflow-hidden rounded-lg border border-slate-100 bg-white shadow-sm">
        <div className="px-4 pt-4 md:px-5">
          <h2 className="font-serif text-2xl font-semibold text-slate-900">
            By gate
          </h2>
        </div>
        <div className="overflow-x-auto px-4 pb-4 pt-3 md:px-5">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-[#dbecec] text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3">Gate</th>
                <th className="px-3 py-3">Opened links</th>
                <th className="px-3 py-3">Scans</th>
                <th className="px-3 py-3">Refused</th>
                <th className="px-3 py-3">Last scan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {gateRows.map((row) => (
                <tr
                  className="transition hover:bg-emerald-50/40"
                  key={row.gate}
                >
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                    {row.gate}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                    {row.openedLinks}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">
                    {row.scanned}
                  </td>
                  <td className="px-3 py-3 tabular-nums text-slate-600">
                    {row.refused}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                    {row.lastScan
                      ? new Date(row.lastScan).toLocaleTimeString("en-US", {
                          timeZone: "Asia/Colombo",
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </WorkspacePageLayout>
  );
}
