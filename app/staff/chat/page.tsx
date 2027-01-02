"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  messagesFor,
  type Message,
  useStaffWorkspace,
} from "@/components/staff/staff-workspace";
import { StaffPageHeader } from "@/components/staff/staff-ui";

type Channel = "client" | "vendor" | "staff";
const channelLabels: Record<Channel, string> = {
  client: "Client channel",
  vendor: "Vendor channel",
  staff: "Staff only",
};

export default function StaffChatPage() {
  const { selectedEventName, profile, path, sendMessage, vendors } =
    useStaffWorkspace();
  const params = useSearchParams();
  const requested = params.get("vendor");
  const contacts = Array.from(new Map(vendors.map((v) => [v.id, v])).values());
  const [vendor, setVendor] = useState(requested ?? "");
  const selected =
    contacts.find((v) => v.id === vendor) ??
    (!vendor ? contacts[0] : undefined);
  const [channel, setChannel] = useState<Channel>(
    requested ? "vendor" : "client",
  );
  const [thread, setThread] = useState<{
    query: string;
    rows: Message[];
    error?: boolean;
  }>();
  const [draft, setDraft] = useState("");
  const [version, bump] = useState(0);
  const query =
    channel === "vendor"
      ? selected
        ? "channel=vendor&vendor_id=" + selected.id
        : ""
      : "channel=" + channel;
  useEffect(() => {
    if (!query) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const rows = await messagesFor(path, profile.staff_id, query);
        if (active) setThread({ query, rows: rows.reverse() });
      } catch {
        if (active) setThread({ query, rows: [], error: true });
      } finally {
        if (active) timer = setTimeout(read, 12000);
      }
    }
    void read();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, path, profile.staff_id, version]);
  const currentMessages = (thread?.query === query ? thread.rows : []).map(
    (row) => ({
      id: row.message_id,
      sender: row.sender_id === profile.user_id ? "You" : "Participant",
      own: row.sender_id === profile.user_id,
      detail: new Date(row.sent_at).toLocaleString(),
      message: row.body,
    }),
  );
  function choose(item: Channel) {
    setDraft("");
    setChannel(item);
  }
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || !query) return;
    if (
      await sendMessage(
        draft.trim(),
        channel,
        channel === "vendor" ? selected?.id : undefined,
      )
    ) {
      setDraft("");
      bump((n) => n + 1);
    }
  }
  return (
    <div className="staff-chat-page">
      <StaffPageHeader
        className="chat-page-header"
        title="Chat"
        description="Only events you are assigned to."
      />
      <div className="chat-layout">
        <aside className="chat-conversation-list" aria-label="Conversations">
          <p className="chat-conversation-group-title event">EVENTS</p>
          <button
            type="button"
            className="chat-conversation active"
            onClick={() => choose("client")}
          >
            <strong>{selectedEventName}</strong>
          </button>
          <p className="chat-conversation-group-title vendors">VENDORS</p>
          {contacts.map((v) => (
            <button
              key={v.id}
              type="button"
              className="chat-conversation"
              onClick={() => {
                setVendor(v.id);
                choose("vendor");
              }}
            >
              <strong>{v.name}</strong>
              <span>{v.category}</span>
            </button>
          ))}
        </aside>
        <section className="chat-panel" aria-label="Message thread">
          <header className="chat-panel-header">
            <h2>{selectedEventName}</h2>
          </header>
          <nav className="chat-channel-tabs" aria-label="Chat channel">
            {(Object.keys(channelLabels) as Channel[]).map((item) => (
              <button
                type="button"
                key={item}
                className={channel === item ? "active" : ""}
                aria-pressed={channel === item}
                onClick={() => choose(item)}
              >
                {channelLabels[item]}
              </button>
            ))}
          </nav>
          {channel === "vendor" && (
            <p className="chat-vendor-subtitle">
              {selected?.name ?? "Select an assigned vendor"}
            </p>
          )}
          <div className="chat-message-list" role="log" aria-live="polite">
            {currentMessages.map((message) => (
              <article
                className={`chat-message${message.own ? " own" : ""}`}
                key={message.id}
              >
                <div className="chat-message-meta">
                  {message.sender} · {message.detail}
                </div>
                <p>{message.message}</p>
              </article>
            ))}
          </div>
          <form className="chat-compose-form" onSubmit={send}>
            <label htmlFor="staff-chat-draft">
              Message to the{" "}
              {channel === "client"
                ? "client"
                : channel === "vendor"
                  ? "vendor"
                  : "staff team"}
            </label>
            <div>
              <input
                id="staff-chat-draft"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Type a message"
              />
              <button type="submit" disabled={!query || !draft.trim()}>
                Send
              </button>
            </div>
            <p>
              {thread?.query === query && thread.error
                ? "Could not load messages. Retrying…"
                : "Messages are saved for this event."}
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
