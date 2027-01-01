"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Copy, RefreshCw } from "lucide-react";
import { WorkspacePageLayout } from "@/components/admin/navigation/WorkspacePageLayout";

type Status = "Open" | "Resolved";
type Incident = {
  id: string;
  title: string;
  description: string;
  event: string;
  eventId: string;
  date: string;
  version: number;
  reportedBy: string;
  time: string;
  severity: "High" | "Medium" | "Low";
  status: Status;
  contacts: { name: string; phone: string }[];
  timeline: {
    id: string;
    time: string;
    by: string;
    action: string;
    notes: string | null;
  }[];
  backups: { id: string; label: string; price: number }[];
};
const colors = {
  High: "bg-red-50 text-red-600",
  Medium: "bg-amber-50 text-amber-700",
  Low: "bg-sky-50 text-sky-700",
};
const time = (iso: string) =>
  new Date(iso)
    .toLocaleTimeString("en-US", {
      timeZone: "Asia/Colombo",
      hour: "numeric",
      minute: "2-digit",
    })
    .toLowerCase();
const panel = "rounded bg-white p-5 shadow-[0_10px_24px_rgba(30,60,80,0.07)]";
const primary =
  "bg-[#236865] px-6 py-3 font-medium text-white hover:bg-teal-900 disabled:opacity-50";
const outline =
  "border border-[#236865] px-6 py-3 font-medium text-[#236865] hover:bg-teal-50";
const field =
  "mt-2 block w-full border border-slate-200 bg-white p-3 font-normal";
const actions = {
  backup: "Book backup vendor",
  update: "Send client update",
  escalate: "Escalate incident",
  resolve: "Mark resolved",
};
type Action = keyof typeof actions;
async function api(body?: object, signal?: AbortSignal) {
  const response = await fetch("/api/admin/incidents", {
    signal,
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const result = await response.json();
  if (!response.ok || !result.success)
    throw new Error(result.error?.message || "Could not load incidents.");
  return result.data;
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Connection failed. Please refresh.";
}

export default function IncidentWorkspace({ focus }: { focus?: string }) {
  const [items, setItems] = useState<Incident[] | null>(null);
  const [tab, setTab] = useState<Status>("Open");
  const [filter, setFilter] = useState("All events");
  const [id, setId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api(undefined, controller.signal)
      .then((data: Incident[]) => {
        if (controller.signal.aborted) return;
        if (!reload) {
          const target = data.find(
            (i) =>
              i.id === new URLSearchParams(location.search).get("incident"),
          );
          if (target) {
            setTab(target.status);
            setId(target.id);
          }
        }
        setItems(data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(message(err));
      });
    return () => controller.abort();
  }, [reload]);
  function refresh() {
    setItems(null);
    setError("");
    setReload((v) => v + 1);
  }
  if (focus) {
    const item = items?.find((row) => row.id === focus);
    const related = items?.filter((row) => row.eventId === item?.eventId) ?? [];
    return (
      <WorkspacePageLayout
        title="War Room"
        description={item ? item.event + " · " + item.date : "Incident focus"}
        sidebarProps={{
          eventOptions: item ? [item.event] : [],
          selectedEvent: item?.event ?? "Incident focus",
        }}
      >
        <div className="flex justify-between text-sm text-teal-800">
          <Link href={"/admin/incidents?incident=" + encodeURIComponent(focus)}>
            ← Back to incidents
          </Link>
          <button onClick={refresh}>Refresh</button>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : !items ? (
          <p>Loading incident…</p>
        ) : !item ? (
          <p>Incident not found.</p>
        ) : (
          <section className="grid gap-6 lg:grid-cols-2">
            <article className={panel}>
              <h2 className="font-serif text-2xl font-bold">{item.title}</h2>
              <p className="my-3 text-sm text-slate-500">
                {item.status} · {item.severity} priority · {item.reportedBy}
              </p>
              <p className="break-words">{item.description}</p>
              <h3 className="mt-6 font-semibold">Event vendor contacts</h3>
              {!item.contacts.length && (
                <p className="mt-3 text-sm">No phone numbers available.</p>
              )}
              {item.contacts.map((c) => (
                <a
                  key={c.name + c.phone}
                  href={"tel:" + c.phone.replace(/[^+0-9]/g, "")}
                  className="block border-b border-slate-200 py-3 text-sm text-teal-800"
                >
                  {c.name} · {c.phone}
                </a>
              ))}
            </article>
            <article className={panel}>
              <h2 className="font-serif text-2xl font-bold">Event reports</h2>
              {related.map((row) => (
                <Link
                  key={row.id}
                  className="block border-b border-slate-200 py-4 hover:text-teal-800"
                  href={"/admin/incidents?incident=" + row.id}
                >
                  {row.title}
                  <span className="mt-1 block text-xs text-slate-500">
                    {row.status} · {time(row.time)} ·{" "}
                    {row.timeline.at(-1)?.action ?? "Reported"}
                  </span>
                </Link>
              ))}
            </article>
          </section>
        )}
      </WorkspacePageLayout>
    );
  }
  const events = new Map(
    (items ?? []).map((i) => [i.eventId, i.event + " · " + i.date]),
  );
  const options = Array.from(events, ([key, name]) =>
    [...events.values()].filter((n) => n === name).length > 1
      ? name + " · " + key.slice(0, 8)
      : name,
  );
  const current = options.includes(filter) ? filter : "All events";
  const eventId = [...events.keys()][options.indexOf(current)];
  const visible = (items ?? []).filter(
    (i) => !eventId || eventId === i.eventId,
  );
  const rows = visible.filter((i) => i.status === tab);
  const selected = rows.find((i) => i.id === id) ?? rows[0];
  return (
    <WorkspacePageLayout
      title="Incidents"
      description="Problems staff raised on the day."
      sidebarProps={{
        eventOptions: ["All events", ...options],
        selectedEvent: current,
        onSelectedEventChange: (value) => {
          setFilter(value);
          setId("");
          setNotice("");
        },
      }}
    >
      {notice && (
        <p role="status" className="text-sm text-teal-800">
          {notice}
        </p>
      )}
      {error ? (
        <p role="alert" className={panel}>
          {error}{" "}
          <button className="underline" onClick={refresh}>
            Retry
          </button>
        </p>
      ) : !items ? (
        <p role="status">Loading incidents…</p>
      ) : (
        <>
          <div className="flex gap-7 border-b border-slate-200 pt-2 text-sm">
            {(["Open", "Resolved"] as const).map((status) => (
              <button
                key={status}
                aria-pressed={status === tab}
                onClick={() => {
                  setTab(status);
                  setId("");
                  setNotice("");
                }}
                className={
                  "pb-3 " +
                  (tab === status
                    ? "border-b-2 border-teal-800 font-medium text-teal-800"
                    : "text-slate-500")
                }
              >
                {status} ({visible.filter((i) => i.status === status).length})
              </button>
            ))}
            <button
              aria-label="Refresh incidents"
              className="ml-auto pb-3 text-slate-500"
              onClick={() => {
                setNotice("");
                refresh();
              }}
            >
              <RefreshCw size={16} />
            </button>
          </div>
          <section className="grid items-start gap-6 text-sm lg:grid-cols-[minmax(265px,0.78fr)_minmax(0,1.22fr)]">
            <div className={panel}>
              {rows.map((i) => (
                <button
                  key={i.id}
                  aria-pressed={selected?.id === i.id}
                  onClick={() => {
                    setId(i.id);
                    setNotice("");
                  }}
                  className="flex w-full items-center justify-between gap-3 border-b border-slate-200 py-4 text-left hover:bg-slate-50 aria-pressed:text-teal-900"
                >
                  <span className="min-w-0 break-words font-medium">
                    {i.title}
                    <span className="mt-1 block text-xs font-normal text-slate-500">
                      {i.event} · {time(i.time)}
                    </span>
                  </span>
                  <span
                    className={
                      "rounded-full px-3 py-1 text-xs font-semibold " +
                      colors[i.severity]
                    }
                  >
                    {i.severity}
                  </span>
                </button>
              ))}
              {!rows.length && (
                <p>No {tab.toLowerCase()} incidents for this selection.</p>
              )}
            </div>
            {selected && (
              <Details
                key={selected.id}
                item={selected}
                saved={(op) => {
                  setNotice(
                    op === "resolve"
                      ? "Incident resolved."
                      : "Action saved and in-app notification sent to the client.",
                  );
                  refresh();
                }}
              />
            )}
          </section>
        </>
      )}
    </WorkspacePageLayout>
  );
}

function Details({
  item: i,
  saved,
}: {
  item: Incident;
  saved: (op: Action) => void;
}) {
  const [action, setAction] = useState<Action>(
    i.backups.length ? "backup" : "update",
  );
  const [service, setService] = useState(i.backups[0]?.id ?? "");
  const [pending, setPending] = useState<Action>("update");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copy, setCopy] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const backup = i.backups.find((b) => b.id === service);
  function confirm(op: Action) {
    setPending(op);
    setError("");
    dialog.current?.showModal();
  }
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api({
        op: pending,
        id: i.id,
        version: i.version,
        service: pending === "backup" ? service : undefined,
        price: pending === "backup" ? backup?.price : undefined,
        note: String(new FormData(form).get("note") ?? "").trim(),
      });
      dialog.current?.close();
      saved(pending);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <article className={panel + " min-w-0 break-words"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="max-w-full font-serif text-2xl font-bold">{i.title}</h2>
        <Link
          className="text-[#236865]"
          href={"/admin/warroom/incident/" + i.id}
        >
          Open War Room
        </Link>
      </div>
      <dl className="my-5 space-y-3 text-slate-600">
        <div className="flex justify-between gap-3">
          <dt>Event</dt>
          <dd className="text-right">{i.event}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Raised by</dt>
          <dd className="text-right">
            {i.reportedBy}, {time(i.time)}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Vendor phone</dt>
          <dd className="text-right">
            {i.contacts.length
              ? i.contacts.map((c) => (
                  <div key={c.name + c.phone}>
                    {c.name} ·{" "}
                    <a href={"tel:" + c.phone.replace(/[^+0-9]/g, "")}>
                      {c.phone}
                    </a>{" "}
                    <button
                      aria-label={"Copy " + c.phone}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(c.phone);
                          setCopy("Number copied.");
                        } catch {
                          setCopy("Select the number to copy it manually.");
                        }
                      }}
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                ))
              : "No event contact available"}
            <span role="status">{copy}</span>
          </dd>
        </div>
      </dl>
      <h3 className="mb-4 font-serif text-xl font-semibold">Timeline</h3>
      <ol>
        <li className="border-b border-slate-200 py-4 font-medium">
          {time(i.time)} · {i.reportedBy}
          <p className="mt-1 whitespace-pre-wrap text-xs font-normal leading-5 text-slate-500">
            {i.description}
          </p>
        </li>
        {i.timeline
          .filter((t) => t.action.toLowerCase() !== "reported" || t.notes)
          .map((t) => (
            <li
              key={t.id}
              className="border-b border-slate-200 py-4 font-medium"
            >
              {time(t.time)} · {t.by}
              <p className="mt-1 whitespace-pre-wrap text-xs font-normal leading-5 text-slate-500">
                {t.action}
                {t.notes && " — " + t.notes}
              </p>
            </li>
          ))}
      </ol>
      {i.status === "Open" && (
        <>
          <div className="my-4 grid gap-4 font-medium sm:grid-cols-2">
            <label>
              Action
              <select
                className={field}
                value={action}
                onChange={(e) => setAction(e.target.value as Action)}
              >
                <option value="backup" disabled={!backup}>
                  {actions.backup}
                </option>
                <option value="update">{actions.update}</option>
                <option value="escalate">{actions.escalate}</option>
              </select>
            </label>
            <label>
              Backup
              <select
                className={field}
                disabled={action !== "backup"}
                value={service}
                onChange={(e) => setService(e.target.value)}
              >
                {!backup && <option value="">No available backup</option>}
                {i.backups.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} (free on {i.date})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-3">
            <button className={primary} onClick={() => confirm(action)}>
              Apply and notify client
            </button>
            <button className={outline} onClick={() => confirm("resolve")}>
              Mark resolved
            </button>
          </div>
          <dialog
            ref={dialog}
            onCancel={(e) => {
              if (busy) e.preventDefault();
            }}
            className="m-auto w-[min(92vw,440px)] rounded-lg p-6 text-slate-800 backdrop:bg-slate-900/40"
          >
            <form
              key={pending}
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void submit(e.currentTarget);
              }}
            >
              <h3 className="font-serif text-xl font-bold">
                {actions[pending]}
              </h3>
              <p>
                {i.title} · {i.event}
              </p>
              {pending === "backup" && backup && (
                <p>
                  {backup.label} · LKR {backup.price.toLocaleString()}
                  <br />
                  This reserves the date pending vendor confirmation.
                </p>
              )}
              <label className="block">
                {pending === "resolve"
                  ? "Resolution note"
                  : "Client message (in-app)"}
                <textarea
                  name="note"
                  required={pending === "update"}
                  maxLength={1000}
                  className={field}
                />
              </label>
              {error && (
                <p role="alert" className="text-red-700">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} className={primary}>
                  {busy
                    ? "Saving…"
                    : pending === "resolve"
                      ? "Resolve"
                      : "Confirm and notify"}
                </button>
                <button
                  type="button"
                  className={outline}
                  disabled={busy}
                  onClick={() => dialog.current?.close()}
                >
                  Cancel
                </button>
              </div>
            </form>
          </dialog>
        </>
      )}
    </article>
  );
}
