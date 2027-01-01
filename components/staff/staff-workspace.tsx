"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { logout } from "@/lib/dashboard-session";

type Profile = {
  staff_id: string;
  user_id: string;
  full_name: string;
  phone: string | null;
  email: string;
  job_title: string;
  department: string | null;
  profile_image: string;
};
type Assignment = {
  assignment_id: string;
  duty: string;
  assignment_status: string;
  events: {
    event_id: string;
    event_name: string;
    event_date: string;
    venue: string;
    start_time: string;
    event_visibility: string;
    event_status: string;
  };
};
type Task = {
  task_id: string;
  due_time: string;
  task: string;
  responsible: string;
  done: boolean;
};
type Guest = {
  guest_id: string;
  guest_name: string;
  guest_phone: string;
  invitation_status: string | null;
  response: string | null;
};
type Vendor = {
  vendor_id: string;
  event_vendor_assignment_id: string;
  business_name: string;
  service_name: string;
  phone: string;
  arrival_status: string;
};
type Notice = {
  notification_id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
};
type Incident = {
  incident_id: string;
  incident_type: string;
  incident_status: string;
  description: string;
  attachment_path: string | null;
};
type Activity = { audit_id: string; action: string; created_at: string };
export type Message = {
  message_id: string;
  sender_id: string;
  sent_at: string;
  body: string;
};

async function request<T>(
  path: string,
  staff?: string,
  method = "GET",
  body?: object,
): Promise<T> {
  const res = await fetch("/api/staff/" + path, {
    method,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(staff ? { "X-Staff-Id": staff } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) window.location.replace("/login");
  const result = await res.json();
  if (!res.ok)
    throw new Error(result.error?.message || "Staff request failed.");
  return result.data;
}
async function list<T>(path: string, key: string, staff: string) {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const result = await request<Record<string, T[]>>(
      path + (path.includes("?") ? "&" : "?") + "page=" + page + "&limit=100",
      staff,
    );
    const rows = result[key];
    all.push(...rows);
    if (rows.length < 100) return all;
  }
}
async function load(selected: string, staff?: string) {
  const profile = await request<Profile>("profile", staff);
  const id = profile.staff_id;
  const [duties, notifications] = await Promise.all([
    list<Assignment>("events", "assignments", id),
    list<Notice>("notifications", "notifications", id),
  ]);
  const assignments = Array.from(
    new Map(
      duties
        .filter((a) => a.events)
        .sort(
          (a, b) =>
            Number(a.assignment_status === "active") -
            Number(b.assignment_status === "active"),
        )
        .map((a) => [a.events.event_id, a]),
    ).values(),
  );
  const assignment =
    assignments.find((a) => a.events.event_id === selected) ??
    assignments.find((a) => a.assignment_status === "active") ??
    assignments.find((a) => a.assignment_status !== "completed") ??
    assignments[0];
  const event = assignment?.events;
  const path = "events/" + event?.event_id + "/";
  const rows = <T,>(key: string) =>
    event ? list<T>(path + key, key, id) : Promise.resolve<T[]>([]);
  const [tasks, guests, incidents, activities, vendors] = await Promise.all([
    rows<Task>("tasks"),
    event?.event_visibility === "private"
      ? rows<Guest>("guests")
      : Promise.resolve<Guest[]>([]),
    rows<Incident>("incidents"),
    rows<Activity>("activity"),
    rows<Vendor>("vendors"),
  ]);
  return {
    profile,
    assignments,
    notifications,
    assignment,
    event,
    path,
    tasks,
    guests,
    incidents,
    activities,
    vendors,
  };
}
type Data = Awaited<ReturnType<typeof load>>;
function useWorkspace(
  data: Data,
  save: (op: () => Promise<unknown>) => Promise<boolean>,
  select: (id: string) => void,
) {
  const { profile, event, path } = data;
  const staff = profile.staff_id;
  const write = (key: string, body: object = {}, method = "POST") =>
    request(key, staff, method, body);
  const send = (key: string, body: object = {}, method = "POST") =>
    save(() => write(path + key, body, method));
  async function upload(file: File, purpose: "incident" | "profile") {
    const extension = (
      { "image/jpeg": "jpg", "image/png": "png", "video/mp4": "mp4" } as Record<
        string,
        string
      >
    )[file.type];
    if (
      !extension ||
      file.size > 10 * 1024 * 1024 ||
      !file.size ||
      (purpose === "profile" && extension === "mp4")
    )
      throw new Error("Choose a JPG, PNG or incident MP4 up to 10 MB.");
    const target = await request<{ path: string; signedUrl: string }>(
      "uploads",
      staff,
      "POST",
      { purpose, extension },
    );
    const response = await fetch(target.signedUrl, {
      method: "PUT",
      body: file,
      headers: { "Content-Type": file.type },
    });
    if (!response.ok)
      throw new Error("Upload failed. Check the private staff-media bucket.");
    return target.path;
  }
  return {
    ...data,
    selectedEventName: event?.event_name ?? "No assigned event",
    select,
    tasks: data.tasks.map((t) => ({
      id: t.task_id,
      time: t.due_time.slice(0, 5),
      task: t.task,
      who: t.responsible,
      status: t.done ? "Done" : "Pending",
    })),
    toggleTask: (id: string) =>
      send(
        "tasks/" + id,
        { done: !data.tasks.find((t) => t.task_id === id)?.done },
        "PATCH",
      ),
    addTask: (task: { time: string; task: string; who: string }) =>
      send("tasks", task),
    guests: data.guests.map((g) => ({
      id: g.guest_id,
      name: g.guest_name,
      whatsapp: g.guest_phone ?? "",
      inviteSent: g.invitation_status ?? "Not sent",
      answer:
        g.response === "attending"
          ? "Yes"
          : g.response === "declined"
            ? "No"
            : g.response === "maybe"
              ? "Maybe"
              : "No reply",
    })),
    addGuests: (guests: { name: string; whatsapp: string }[]) =>
      send("guests", { guests }),
    invite: (guest_ids: string[], channel: string, template: string) =>
      send("invitations", { guest_ids, channel, template }),
    incidents: data.incidents.map((i) => ({
      id: i.incident_id,
      title: i.incident_type,
      detail: i.description,
      status: ["resolved", "closed"].includes(i.incident_status)
        ? "Resolved"
        : "Open",
      attachment: i.attachment_path?.split("/").pop(),
    })),
    addIncident: (title: string, detail: string, file: File | null) =>
      save(async () =>
        write(path + "incidents", {
          title,
          detail,
          attachment: file ? await upload(file, "incident") : null,
        }),
      ),
    vendors: data.vendors.map((v) => {
      const type = ["checked_in", "completed"].includes(v.arrival_status)
        ? ("arrived" as const)
        : ["late", "no_show"].includes(v.arrival_status)
          ? ("late" as const)
          : ("pending" as const);
      return {
        id: v.vendor_id,
        key: v.event_vendor_assignment_id,
        name: v.business_name,
        phone: v.phone,
        category: v.service_name,
        statusType: type,
        status: (
          { arrived: "Arrived", late: "Late", pending: "Pending" } as const
        )[type],
        detail: v.arrival_status.replaceAll("_", " "),
      };
    }),
    activities: data.activities.map((a) => ({
      id: a.audit_id,
      occurredAt: Date.parse(a.created_at),
      message: a.action.replace(/^write_/, "").replaceAll("_", " "),
    })),
    notifications: data.notifications.map((n) => ({
      id: n.notification_id,
      title: n.title,
      detail: n.message,
      action: "View",
      target:
        n.notification_type === "staff_message"
          ? "/staff/chat"
          : n.notification_type === "staff_incident"
            ? "/staff/incidents"
            : "/staff/dashboard",
      read: n.is_read,
      late: n.notification_type === "vendor_late",
    })),
    markNotificationRead: (id: string) =>
      save(() => write("notifications/" + id, {}, "PATCH")),
    markAllNotificationsRead: () =>
      save(() => write("notifications/all", {}, "PATCH")),
    eventCompleted: event?.event_status === "completed",
    completeEvent: () => send("completion"),
    updateProfile: (full_name: string, phone: string, file: File | null) =>
      save(async () =>
        write(
          "profile",
          {
            full_name,
            phone,
            ...(file ? { profile_image: await upload(file, "profile") } : {}),
          },
          "PATCH",
        ),
      ),
    updatePassword: (currentPassword: string, password: string) =>
      save(() => write("password", { currentPassword, password })),
    sendMessage: (body: string, channel: string, vendor_id?: string) =>
      send("messages", { channel, vendor_id, body }),
  };
}
export const messagesFor = (path: string, staff: string, query: string) =>
  list<Message>(path + "messages?" + query, "messages", staff);
const Context = createContext<ReturnType<typeof useWorkspace> | null>(null);
export function useStaffWorkspace() {
  const state = useContext(Context);
  if (!state) throw new Error("Missing staff workspace");
  return state;
}
function Content({
  data,
  save,
  select,
  children,
}: {
  data: Data;
  save: Parameters<typeof useWorkspace>[1];
  select: (id: string) => void;
  children: ReactNode;
}) {
  const state = useWorkspace(data, save, select);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function StaffWorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const selected = useRef(""),
    version = useRef(0),
    saving = useRef(false),
    owner = useRef<string | undefined>(undefined);
  const refresh = useCallback(async () => {
    const seq = ++version.current;
    try {
      const next = await load(selected.current, owner.current);
      if (seq !== version.current) return;
      owner.current = next.profile.staff_id;
      selected.current = next.event?.event_id ?? "";
      setData(next);
      setError("");
    } catch (e) {
      if (seq === version.current) {
        setData(null);
        setError(e instanceof Error ? e.message : "Could not load workspace.");
      }
    }
  }, []);
  useEffect(() => {
    let polling = false;
    const start = () => {
      if (!polling && !saving.current && !document.hidden) {
        polling = true;
        void refresh().finally(() => {
          polling = false;
        });
      }
    };
    start();
    const timer = setInterval(start, 30000);
    window.addEventListener("focus", start);
    const invalidate = () => {
      version.current++;
    };
    return () => {
      invalidate();
      clearInterval(timer);
      window.removeEventListener("focus", start);
    };
  }, [refresh]);
  async function save(op: () => Promise<unknown>) {
    if (saving.current) return false;
    saving.current = true;
    version.current++;
    setBusy(true);
    setError("");
    try {
      await op();
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  function select(id: string) {
    if (saving.current) return;
    selected.current = id;
    setData(null);
    void refresh();
  }
  return (
    <>
      {error && (
        <p role="alert" className="staff-notice staff-notice-error">
          {error} <button onClick={() => refresh()}>Retry</button>{" "}
          <button onClick={() => logout()}>Log out</button>
        </p>
      )}
      {busy && <p role="status">Saving…</p>}
      {data ? (
        <Content
          key={data.event?.event_id ?? "none"}
          data={data}
          save={save}
          select={select}
        >
          {children}
        </Content>
      ) : (
        !error && <p role="status">Loading assignments…</p>
      )}
    </>
  );
}
export function StaffPage({ children }: { children: ReactNode }) {
  const path = usePathname(),
    { event } = useStaffWorkspace();
  if (["/staff/profile", "/staff/notifications"].includes(path))
    return children;
  if (!event)
    return (
      <p className="staff-empty">
        No assigned events yet. Contact your event manager.
      </p>
    );
  if (
    event.event_visibility !== "private" &&
    ["/staff/guests", "/staff/invitations"].includes(path)
  )
    return (
      <p className="staff-empty">
        Guest lists and invitations are only available for private events.
      </p>
    );
  return children;
}
