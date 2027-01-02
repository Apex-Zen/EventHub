"use client";

import { useReport } from "@/components/admin/manager/useReport";
import { useState } from "react";
import { X } from "lucide-react";
import { WorkspacePageLayout } from "@/components/admin/navigation/WorkspacePageLayout";

interface AuditLog {
  id: string;
  event: string | null;
  time: string;
  user: string;
  role: string;
  action: string;
  record: string;
  ip: string;
  daysAgo: number;
  detail: string;
}

export default function AuditLogsPage() {
  const { data, status } = useReport<AuditLog>("audit");
  const [eventName, setEvent] = useState("All events");
  const [now] = useState(() => Date.now());
  const logs = data.map((l) => ({
    ...l,
    daysAgo: (now - Date.parse(l.time)) / 86400000,
    time: new Date(l.time).toLocaleString("en-GB", {
      timeZone: "Asia/Colombo",
      dateStyle: "medium",
      timeStyle: "short",
    }),
  }));
  const [search, setSearch] = useState("");
  const [user, setUser] = useState("Everyone");
  const [action, setAction] = useState("All actions");
  const [date, setDate] = useState("Last 7 days");
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const hasFilters =
    search !== "" ||
    user !== "Everyone" ||
    action !== "All actions" ||
    date !== "Last 7 days";
  const visibleLogs = logs.filter(
    (log) =>
      (eventName === "All events" || log.event === eventName) &&
      (user === "Everyone" || log.user === user) &&
      (action === "All actions" || log.action === action) &&
      (date === "All time" ||
        (date === "Last 7 days" ? log.daysAgo <= 7 : log.daysAgo <= 30)) &&
      `${log.user} ${log.action} ${log.record} ${log.ip} ${log.detail}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const reset = () => {
    setSearch("");
    setUser("Everyone");
    setAction("All actions");
    setDate("Last 7 days");
  };

  function download() {
    const csv = [
      ["Time (Sri Lanka)", "User", "Role", "Action", "Record", "IP", "Details"],
      ...visibleLogs.map((l) => [
        l.time,
        l.user,
        l.role,
        l.action,
        l.record,
        l.ip,
        l.detail,
      ]),
    ]
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^\s*[=+@-]/, (m) => "'" + m)
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "audit-log.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return (
    <WorkspacePageLayout
      sidebarProps={{
        selectedEvent: eventName,
        onSelectedEventChange: setEvent,
        eventOptions: [
          "All events",
          ...new Set(data.flatMap((l) => (l.event ? [l.event] : []))),
        ],
      }}
      title="Audit logs"
      description="Every approval, payout, ban and setting change. Read only."
    >
      {status && <p role="status">{status}</p>}
      <div className="flex justify-end">
        <button
          disabled={!visibleLogs.length}
          onClick={download}
          type="button"
          className="rounded-md border border-[var(--color-primary)] px-3 py-2 text-sm font-semibold text-[var(--color-primary-pressed)] hover:bg-emerald-50"
        >
          Export CSV
        </button>
      </div>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto]">
        <label className="text-sm font-semibold text-slate-700">
          Search
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Record, user or IP"
            className="mt-1.5 h-12 w-full rounded-md border border-slate-200 bg-white px-3 text-sm font-normal outline-none focus:border-[var(--color-primary)]"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          User
          <select
            value={user}
            onChange={(event) => setUser(event.target.value)}
            className="mt-1.5 h-12 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
          >
            <option>Everyone</option>
            {[...new Set(data.map((l) => l.user))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Action
          <select
            value={action}
            onChange={(event) => setAction(event.target.value)}
            className="mt-1.5 h-12 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
          >
            <option>All actions</option>
            {[...new Set(data.map((l) => l.action))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Date
          <select
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1.5 h-12 w-full rounded-md border border-slate-200 bg-white px-2 text-sm font-normal"
          >
            <option>Last 7 days</option>
            <option>Last 30 days</option>
            <option>All time</option>
          </select>
        </label>
        {hasFilters && (
          <button
            type="button"
            onClick={reset}
            className="mt-6 h-12 text-sm font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-pressed)]"
          >
            Reset
          </button>
        )}
      </section>
      <section className="overflow-x-auto rounded bg-white p-5 shadow-sm">
        <table className="w-full min-w-[760px] text-left text-sm tabular-nums">
          <thead className="bg-[#dbecec] text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {["Time", "User", "Action", "Record", "IP address"].map(
                (heading) => (
                  <th key={heading} className="px-4 py-2.5 font-semibold">
                    {heading}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleLogs.map((log) => (
              <tr
                key={log.id}
                onClick={() => setSelected(log)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ")
                    setSelected(log);
                }}
                role="button"
                tabIndex={0}
                className="cursor-pointer hover:bg-emerald-50/40"
              >
                <td className="px-4 py-3 text-slate-600">{log.time}</td>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-800">{log.user}</p>
                  <p className="text-sm text-slate-500">{log.role}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">{log.action}</td>
                <td className="px-4 py-3 text-slate-600">{log.record}</td>
                <td className="px-4 py-3 text-slate-600">{log.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!status && !visibleLogs.length && (
          <p className="p-6 text-center text-sm text-slate-500">
            No audit records match these filters.
          </p>
        )}
      </section>
      {selected && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/30 p-4"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setSelected(null)
          }
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-detail-title"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Audit record
                </p>
                <h2
                  id="audit-detail-title"
                  className="mt-1 font-sans text-lg font-semibold text-slate-900"
                >
                  {selected.action}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setSelected(null)}
                className="text-slate-400"
              >
                <X size={17} />
              </button>
            </div>
            <dl className="mt-4 divide-y divide-slate-100 text-sm">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">User</dt>
                <dd className="text-right text-slate-700">
                  {selected.user} · {selected.role}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">Time</dt>
                <dd className="text-right text-slate-700 tabular-nums">
                  {selected.time}
                </dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">Record</dt>
                <dd className="text-right text-slate-700">{selected.record}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-slate-500">IP address</dt>
                <dd className="text-right text-slate-700 tabular-nums">
                  {selected.ip}
                </dd>
              </div>
              <div className="py-2.5">
                <dt className="text-slate-500">Details</dt>
                <dd className="mt-1 text-slate-700">{selected.detail}</dd>
              </div>
            </dl>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="mt-3 w-full rounded-md bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white"
            >
              Close
            </button>
          </section>
        </div>
      )}
    </WorkspacePageLayout>
  );
}
