"use client";

import { useState } from "react";
import Link from "next/link";
import InvitationChannelSelector from "@/components/staff/InvitationChannelSelector";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

type InvitationChannel = "whatsapp" | "sms";

export default function StaffInvitationsPage() {
  const { selectedEventName } = useStaffWorkspace();
  const [recipientGroup, setRecipientGroup] = useState("Not yet invited (38 guests)");
  const [template, setTemplate] = useState("Wedding invitation (English + Sinhala)");
  const [personalNote, setPersonalNote] = useState("We would be honoured to have you with us.");
  const [channel, setChannel] = useState<InvitationChannel>("whatsapp");
  const [notice, setNotice] = useState("");

  function sendInvitations(testOnly: boolean) {
    setNotice(
      testOnly
        ? "Test preview prepared for Dilini. No message was sent."
        : `Demo only: invitation is ready for ${recipientGroup.match(/\((.*?)\)/)?.[1] ?? "selected guests"} via ${channel === "whatsapp" ? "WhatsApp" : "SMS"}. No messages were sent.`,
    );
  }

  return (
    <div className="staff-invitations-page">
      <header className="invitation-header">
        <Link className="invitation-back" href="/staff/guests"><span aria-hidden="true">←</span> Guest list</Link>
        <div>
          <h1>Send invitation</h1>
          <p>{selectedEventName} · sent from the EventHub WhatsApp number</p>
        </div>
      </header>

      <div className="invitation-grid">
        <section className="invitation-compose-card">
          <h2>Message</h2>
          <label htmlFor="invitation-recipients">Send to</label>
          <select id="invitation-recipients" value={recipientGroup} onChange={(event) => setRecipientGroup(event.target.value)}>
            <option>Not yet invited (38 guests)</option>
            <option>Everyone (250 guests)</option>
            <option>Guests who have not replied (47 guests)</option>
          </select>

          <label htmlFor="invitation-template">Template</label>
          <select id="invitation-template" value={template} onChange={(event) => setTemplate(event.target.value)}>
            <option>Wedding invitation (English + Sinhala)</option>
            <option>Event invitation (English)</option>
            <option>Event reminder</option>
          </select>

          <label htmlFor="invitation-note">Personal note</label>
          <input id="invitation-note" value={personalNote} onChange={(event) => setPersonalNote(event.target.value)} />

          <InvitationChannelSelector value={channel} onChange={setChannel} />
          <div className="invitation-actions">
            <button className="invitation-send-button" type="button" onClick={() => sendInvitations(false)}>
              Send to {recipientGroup.match(/\((.*?)\)/)?.[1] ?? "selected guests"}
            </button>
            <button className="invitation-test-button" type="button" onClick={() => sendInvitations(true)}>Send a test to me</button>
          </div>
          {notice && <p className="invitation-notice" role="status">{notice}</p>}
        </section>

        <aside className="invitation-preview-card">
          <h2>Preview</h2>
          <div className="invitation-preview">
            <div className="invitation-preview-message">
              <p>Dear Kamal, Nadeesha and Tharaka invite you to their wedding on Sat 12 Dec at Waters Edge, Battaramulla. Please RSVP and show your QR pass at the gate.</p>
              <p>{personalNote}</p>
              <span>eventhub.lk/i/PS-0412</span>
            </div>
            <p>{template} · {channel === "whatsapp" ? "WhatsApp" : "SMS fallback"}</p>
          </div>
          <p className="invitation-preview-footnote">Each guest gets their own link and QR pass.</p>
        </aside>
      </div>
    </div>
  );
}
