"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { StaffPageHeader } from "@/components/staff/staff-ui";

type Channel = "client" | "vendor" | "staff";
type Message = { id: number; sender: string; detail: string; message: string; own?: boolean };

const initialMessages: Record<Channel, Message[]> = {
  client: [
    { id: 1, sender: "Nadeesha Perera · Client", detail: "2.10 pm", message: "Hi Dilini, my aunt will arrive early. Can she sit at the front table?" },
    { id: 2, sender: "You", detail: "2.14 pm", message: "Of course. I’ve added her to table 1 and told the gate team.", own: true },
    { id: 3, sender: "Shehan G. · Event Manager", detail: "2.20 pm", message: "Thanks Dilini. Decor is delayed; we will keep you posted." },
  ],
  vendor: [
    { id: 4, sender: "Petal & Frame Decor", detail: "3.50 pm", message: "Our truck is delayed in traffic. We are about 20 minutes away." },
    { id: 5, sender: "You", detail: "3.52 pm", message: "Thanks for the update. Please call me when you arrive at the venue.", own: true },
  ],
  staff: [
    { id: 6, sender: "Shehan G. · Event Manager", detail: "3.30 pm", message: "Sound check is at 5.00 pm. Please confirm the gate team has the scan link." },
    { id: 7, sender: "You", detail: "3.35 pm", message: "Confirmed. The gate team has the link and check-in code.", own: true },
  ],
};

const channelLabels: Record<Channel, string> = {
  client: "Client channel",
  vendor: "Vendor channel",
  staff: "Staff only",
};

export default function StaffChatPage() {
  const { selectedEventName, addActivity } = useStaffWorkspace();
  const [channel, setChannel] = useState<Channel>("client");
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("vendor")) setChannel("vendor");
  }, []);

  const currentMessages = useMemo(() => messages[channel], [channel, messages]);

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message) return;
    const now = new Date();
    const detail = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    setMessages((current) => ({
      ...current,
      [channel]: [
        ...current[channel],
        { id: Date.now(), sender: "You", detail, message, own: true },
      ],
    }));
    addActivity(`You sent a message in the ${channelLabels[channel].toLowerCase()}`);
    setDraft("");
  }

  return (
    <div className="staff-chat-page">
      <StaffPageHeader className="chat-page-header" title="Chat" description="Only events you are assigned to." />
      <div className="chat-layout">
        <aside className="chat-conversation-list" aria-label="Conversations">
          <p className="chat-conversation-group-title event">EVENTS</p>
          <button type="button" className="chat-conversation active">
            <strong>{selectedEventName}</strong>
            <span>Petal &amp; Frame: Crew of 6, finishing by 5.30</span>
            <small>2</small>
          </button>
          <p className="chat-conversation-group-title vendors">VENDORS</p>
          <button type="button" className="chat-conversation" onClick={() => setChannel("vendor")}>
            <strong>Petal &amp; Frame Decor</strong>
            <span>Our truck is delayed in traffic.</span>
            <small>Today · 3.50 pm</small>
          </button>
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
                onClick={() => setChannel(item)}
              >
                {channelLabels[item]}
              </button>
            ))}
          </nav>
          {channel === "vendor" && <p className="chat-vendor-subtitle">Petal &amp; Frame Decor · vendor assigned to this event</p>}
          <div className="chat-message-list" role="log" aria-live="polite">
            {currentMessages.map((message) => (
              <article className={`chat-message${message.own ? " own" : ""}`} key={message.id}>
                <div className="chat-message-meta">{message.sender} · {message.detail}</div>
                <p>{message.message}</p>
              </article>
            ))}
          </div>
          <form className="chat-compose-form" onSubmit={sendMessage}>
            <label htmlFor="staff-chat-draft">Message to the {channel === "client" ? "client" : channel === "vendor" ? "vendor" : "staff team"}</label>
            <div>
              <input id="staff-chat-draft" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Type a message" />
              <button type="submit" disabled={!draft.trim()}>Send</button>
            </div>
            <p>Demo chat: messages are visible only in this browser session.</p>
          </form>
        </section>
      </div>
    </div>
  );
}
