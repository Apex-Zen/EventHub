"use client";
import { useState } from "react";
import Link from "next/link";
import { WorkspacePageLayout } from "@/components/admin/navigation/WorkspacePageLayout";
import { useReport } from "@/components/admin/manager/useReport";

type Case = {
  id: string;
  event: string;
  claim: string;
  created: string;
  version: number;
  status: string;
  outcome: "refund" | "dismiss" | null;
  reason: string | null;
  amount: number | null;
  by: string;
  request: string | null;
  vendors: {
    id: string;
    name: string;
    held: number;
    response: string | null;
  }[];
  evidence: { id: string; label: string; url: string }[];
};
const panel = "rounded bg-white p-5 shadow-[0_10px_24px_rgba(30,60,80,0.07)]";
const field =
  "mt-2 block w-full min-w-0 border border-slate-200 bg-white p-3 font-normal";
const money = (value: number) => "LKR " + value.toLocaleString("en-US");
const decided = (c: Case) =>
  !!c.outcome || ["resolved", "closed"].includes(c.status);
export default function Disputes() {
  const { data, status, refresh } = useReport<Case>("disputes");
  const [filter, setFilter] = useState("All events");
  const [done, setDone] = useState(false);
  const [id, setId] = useState("");
  const [notice, setNotice] = useState("");
  const [now] = useState(() => Date.now());
  const cases = data.filter(
    (c) => filter === "All events" || filter === c.event,
  );
  const rows = cases.filter((c) => decided(c) === done);
  const current = rows.find((c) => c.id === id) ?? rows[0];
  return (
    <WorkspacePageLayout
      title="Disputes"
      description="Client and vendor disagreements. Decide within 48 hours."
      sidebarProps={{
        eventOptions: ["All events", ...new Set(data.map((c) => c.event))],
        selectedEvent: filter,
        onSelectedEventChange: setFilter,
      }}
    >
      <div className="flex gap-7 border-b border-slate-200 text-sm">
        {[false, true].map((tab) => (
          <button
            key={String(tab)}
            aria-pressed={done === tab}
            className="pb-3 text-slate-600 aria-pressed:border-b-2 aria-pressed:border-teal-800 aria-pressed:text-teal-800"
            onClick={() => {
              setDone(tab);
              setId("");
            }}
          >
            {tab ? "Decided" : "Open"} (
            {cases.filter((c) => decided(c) === tab).length})
          </button>
        ))}
        <button className="ml-auto pb-3 text-teal-800" onClick={refresh}>
          Refresh
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {status ? (
        <p role="status">{status}</p>
      ) : (
        <section className="grid items-start gap-6 text-sm lg:grid-cols-[minmax(260px,0.74fr)_minmax(0,1.26fr)]">
          <div className={panel}>
            {rows.map((c) => {
              const h = Math.max(
                0,
                Math.floor((now - Date.parse(c.created)) / 3600000),
              );
              const late = !done && h >= 48;
              return (
                <button
                  key={c.id}
                  aria-pressed={c === current}
                  onClick={() => setId(c.id)}
                  className="flex w-full items-center justify-between gap-2 border-b border-slate-200 py-4 text-left hover:bg-slate-50 aria-pressed:text-teal-900"
                >
                  <span className="min-w-0 break-words font-medium">
                    {c.event}
                    <small className="mt-1 block text-xs font-normal text-slate-500">
                      {c.vendors.length === 1
                        ? "Client vs " + c.vendors[0].name
                        : c.by}{" "}
                      · opened {h >= 24 ? Math.floor(h / 24) + "d" : h + "h"}{" "}
                      ago
                    </small>
                  </span>
                  <span
                    className={
                      "rounded-full px-3 py-1 text-xs font-medium " +
                      (late
                        ? "bg-red-50 text-red-600"
                        : done
                          ? "bg-teal-50 text-teal-800"
                          : "bg-amber-50 text-amber-700")
                    }
                  >
                    {late
                      ? "Overdue"
                      : done
                        ? "Decided"
                        : c.status === "awaiting_response"
                          ? "Waiting"
                          : "Open"}
                  </span>
                </button>
              );
            })}
            {!current && "No disputes in this view."}
          </div>
          {current && (
            <Review
              key={current.id}
              item={current}
              saved={(request) => {
                setNotice(
                  request
                    ? "Evidence requested from both parties."
                    : "Decision recorded and both parties notified.",
                );
                setDone(!request);
                setId(current.id);
                refresh();
              }}
            />
          )}
        </section>
      )}
    </WorkspacePageLayout>
  );
}

function Review({
  item: c,
  saved,
}: {
  item: Case;
  saved: (request: boolean) => void;
}) {
  const [party, setParty] = useState(
    c.vendors.length === 1 ? c.vendors[0].id : "",
  );
  const v = c.vendors.find((v) => v.id === party);
  const [choice, setChoice] = useState("refund");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const decision = v?.held ? choice : "dismiss";
  async function send(op: string) {
    if (!v || busy) return;
    if (!reason.trim()) {
      setError("Enter the reason or describe the evidence needed.");
      return;
    }
    if (op === "refund" && !(Number(amount) > 0 && Number(amount) <= v.held)) {
      setError("Enter a positive amount within the held balance.");
      return;
    }
    if (
      !window.confirm(
        c.event +
          " · " +
          v.name +
          " — " +
          (op === "request"
            ? "Request evidence"
            : op === "refund"
              ? "Record refund decision for " + money(Number(amount))
              : "Dismiss this claim") +
          " and notify both parties?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: c.id,
          vendor: v.id,
          version: c.version,
          op,
          amount,
          reason,
        }),
      });
      const result = await r.json();
      if (!result.success)
        throw Error(result.error?.message || "Update failed.");
      saved(op === "request");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
      setBusy(false);
    }
  }
  return (
    <article className={panel + " min-w-0 space-y-5 break-words"}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-serif text-2xl font-bold">
          {c.event}
          {v && " · " + v.name}
        </h2>
        {v && (
          <Link
            href={{ pathname: "/chats", query: { vendor: v.name } }}
            className="text-teal-800"
          >
            Open chat
          </Link>
        )}
      </header>
      {!v && c.vendors.length === 0 && (
        <p>
          No vendor assignment is linked to this event. Review the assignment
          before deciding.
        </p>
      )}
      {c.vendors.length > 1 && (
        <label className="block">
          Vendor involved
          <select
            className={field}
            value={party}
            onChange={(e) => {
              setParty(e.target.value);
              setAmount("");
              setReason("");
            }}
          >
            <option value="">Choose the vendor</option>
            {c.vendors.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <dl className="space-y-3 text-slate-600">
        {[
          ["Claim", c.claim],
          ["Client asks for", c.request ?? "No separate request recorded"],
          ["Vendor says", v?.response ?? "No response recorded"],
          ["Held amount", v ? "Stage 3 · " + money(v.held) : "—"],
        ].map(([k, val]) => (
          <div
            key={k}
            className="flex justify-between gap-4 last:font-medium last:text-slate-900"
          >
            <dt className="shrink-0">{k}</dt>
            <dd className="text-right">{val}</dd>
          </div>
        ))}
      </dl>
      <h3 className="font-serif text-xl font-semibold">Evidence</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {c.evidence.map((e) =>
          /^https:\/\//i.test(e.url) ? (
            <a
              key={e.id}
              className="rounded bg-[#dbecec] p-3 font-medium"
              href={e.url}
              target="_blank"
              rel="noreferrer"
            >
              {e.label}
              <small className="mt-1 block text-slate-500">Open</small>
            </a>
          ) : (
            <span key={e.id}>{e.label} · Link unavailable</span>
          ),
        )}
        {!c.evidence.length && "No evidence attached."}
      </div>
      {c.reason && (
        <p className="bg-slate-50 p-3">
          {c.outcome === "refund"
            ? money(c.amount ?? 0) +
              " refund decision" +
              (c.status === "investigating"
                ? " pending finance processing"
                : "")
            : c.outcome === "dismiss"
              ? "Claim dismissed"
              : "Evidence request"}{" "}
          — {c.reason}
        </p>
      )}
      {!decided(c) && v && (
        <fieldset disabled={busy} className="space-y-4 font-medium">
          <div className="grid gap-4 sm:grid-cols-2">
            <label>
              Decision
              <select
                className={field}
                value={decision}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option disabled={!v.held} value="refund">
                  Refund from stage 3
                </option>
                <option value="dismiss">Dismiss claim</option>
              </select>
            </label>
            <label>
              Amount (LKR)
              <input
                type="number"
                disabled={decision !== "refund"}
                min="0.01"
                step="0.01"
                max={v.held}
                value={decision === "refund" ? amount : ""}
                onChange={(e) => setAmount(e.target.value)}
                className={field}
              />
            </label>
          </div>
          <label className="block">
            Reason (sent to both parties)
            <textarea
              maxLength={1500}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={field}
            />
          </label>
          {decision === "refund" && (
            <p className="text-xs font-normal">
              Finance must process the refund separately.
            </p>
          )}
          {error && (
            <p role="alert" className="text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => send(decision)}
              className="bg-[#236865] px-6 py-3 text-white"
            >
              Send decision
            </button>
            <button
              onClick={() => send("request")}
              className="border border-[#236865] px-6 py-3 text-teal-800"
            >
              Ask for more evidence
            </button>
          </div>
        </fieldset>
      )}
    </article>
  );
}
