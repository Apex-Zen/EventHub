"use client";

import { useState } from "react";
import Link from "next/link";
import InvitationChannelSelector from "@/components/staff/InvitationChannelSelector";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

type InvitationChannel = "whatsapp" | "sms";

export default function StaffInvitationsPage() {
  const { selectedEventName, event, guests, invite } = useStaffWorkspace();
  const eligible = guests.filter(
    (g) => g.inviteSent === "Not sent" && g.whatsapp,
  );
  const batch = eligible.slice(0, 100);
  const [template, setTemplate] = useState("Wedding invitation");
  const [personalNote, setPersonalNote] = useState(
    "We would be honoured to have you with us.",
  );
  const [channel, setChannel] = useState<InvitationChannel>("whatsapp");
  const [notice, setNotice] = useState("");

  const body =
    (template === "Wedding invitation"
      ? "You are invited to the wedding · "
      : template === "Event reminder"
        ? "Event reminder · "
        : "You are invited to ") +
    [
      selectedEventName,
      event.event_date,
      event.start_time?.slice(0, 5),
      event.venue,
    ]
      .filter(Boolean)
      .join(" · ");
  async function sendInvitations(testOnly: boolean) {
    if (testOnly) {
      setNotice("Preview only. No message sent.");
      return;
    }
    if (!batch.length) {
      setNotice("No uninvited guests with phone numbers.");
      return;
    }
    setNotice("");
    if (
      await invite(
        batch.map((g) => g.id),
        channel,
        body + "\n" + personalNote.trim(),
      )
    )
      setNotice(
        batch.length +
          " invitations queued. Delivery requires the invitation worker.",
      );
  }
  return (
    <div className="staff-invitations-page">
      <header className="invitation-header">
        <Link className="invitation-back" href="/staff/guests">
          <span aria-hidden="true">←</span> Guest list
        </Link>
        <div>
          <h1>Send invitation</h1>
          <p>{selectedEventName} · invitations are queued for delivery</p>
        </div>
      </header>

      <div className="invitation-grid">
        <section className="invitation-compose-card">
          <h2>Message</h2>
          <label htmlFor="invitation-recipients">Send to</label>
          <select id="invitation-recipients">
            <option>Not yet invited ({eligible.length} guests)</option>
          </select>

          <label htmlFor="invitation-template">Template</label>
          <select
            id="invitation-template"
            value={template}
            onChange={(event) => setTemplate(event.target.value)}
          >
            <option>Wedding invitation</option>
            <option>Event invitation (English)</option>
            <option>Event reminder</option>
          </select>

          <label htmlFor="invitation-note">Personal note</label>
          <input
            id="invitation-note"
            value={personalNote}
            onChange={(event) => setPersonalNote(event.target.value)}
          />

          <InvitationChannelSelector value={channel} onChange={setChannel} />
          <div className="invitation-actions">
            <button
              className="invitation-send-button"
              type="button"
              onClick={() => sendInvitations(false)}
            >
              Queue {batch.length} invitations
            </button>
            <button
              className="invitation-test-button"
              type="button"
              onClick={() => sendInvitations(true)}
            >
              Preview invitation
            </button>
          </div>
          {notice && (
            <p className="invitation-notice" role="status">
              {notice}
            </p>
          )}
        </section>

        <aside className="invitation-preview-card">
          <h2>Preview</h2>
          <div className="invitation-preview">
            <div className="invitation-preview-message">
              <p>{body}</p>
              <p>{personalNote}</p>
              <span>Personal link added on delivery</span>
            </div>
            <p>
              {template} ·{" "}
              {channel === "whatsapp" ? "WhatsApp" : "SMS fallback"}
            </p>
          </div>
          <p className="invitation-preview-footnote">
            Queue up to 100 guests at a time.
          </p>
        </aside>
      </div>
    </div>
  );
}
