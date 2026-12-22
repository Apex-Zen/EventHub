"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ActivityFeed from "@/components/staff/ActivityFeed";
import VendorStatusGrid from "@/components/staff/VendorStatusGrid";
import { INITIAL_VENDORS } from "@/components/staff/staff-demo-data";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

const payouts = [
  ["Lens & Light Studio", "LKR 54,000"],
  ["Ceylon Spice Caterers", "LKR 240,000"],
  ["Petal & Frame Decor", "LKR 60,000"],
  ["SoundWave LK", "LKR 28,500"],
];

export default function StaffCompletionPage() {
  const router = useRouter();
  const { selectedEventName, activities, eventCompleted, completeEvent } = useStaffWorkspace();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showCode, setShowCode] = useState(true);

  function confirmCompletion() {
    completeEvent();
    setConfirmOpen(false);
  }

  return (
    <div className="staff-completion-page">
      <header className="completion-header">
        <div>
          <div className="completion-title-row">
            <h1>Live War Room</h1>
            <span className={`staff-live-tag${eventCompleted ? " completed" : ""}`}>
              <i aria-hidden="true" /> {eventCompleted ? "COMPLETED" : "LIVE · 5.12 pm"}
            </span>
          </div>
          <p>Sat 12 Dec 2026 · Waters Edge, Battaramulla · Guests from 6.30 pm</p>
        </div>
        <div className="completion-header-actions">
          <button type="button" className="completion-code-toggle" onClick={() => setShowCode((visible) => !visible)}>
            {showCode ? "Hide check-in code" : "Show check-in code"}
          </button>
          <button type="button" className="completion-open-button" onClick={() => setConfirmOpen(true)} disabled={eventCompleted}>
            {eventCompleted ? "Event completed" : "Mark event completed"}
          </button>
        </div>
      </header>

      <section className="completion-summary-grid" aria-label="Vendor arrival summary">
        <article className="completion-summary-card"><span>2</span><strong>Arrived</strong></article>
        <article className="completion-summary-card pending"><span>1</span><strong>Pending</strong></article>
        <article className="completion-summary-card late"><span>1</span><strong>Late / alert</strong></article>
      </section>

      <p className="completion-refresh">Status is shared with the Event Manager · Last updated just now</p>

      <div className="completion-content-grid">
        <VendorStatusGrid
          vendors={INITIAL_VENDORS}
          variant="completion"
          onMessage={(vendorName) => router.push(`/staff/chat?vendor=${encodeURIComponent(vendorName)}`)}
        />
        <aside className="completion-side-column">
          {showCode && (
            <section className="completion-code-card">
              <h2>Check-in code for today</h2>
              <strong>390 412</strong>
              <p>For vendors whose GPS fails. Or show the venue QR at the entrance.</p>
            </section>
          )}
          <section className="completion-activity-card" aria-labelledby="completion-activity-title">
            <h2 id="completion-activity-title">Activity</h2>
            <ActivityFeed
              activities={activities}
              emptyMessage="No event activity yet."
              variant="completion"
            />
          </section>
        </aside>
      </div>

      {confirmOpen && (
        <div className="completion-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setConfirmOpen(false)}>
          <section className="completion-modal" role="dialog" aria-modal="true" aria-labelledby="completion-dialog-title">
            <h2 id="completion-dialog-title">Mark {selectedEventName} as completed?</h2>
            <p className="completion-modal-description">Do this when the event has ended. It cannot be undone.</p>
            <div className="completion-payout-list">
              <strong>STAGE 3 (30%) IS RELEASED TO EVERY VENDOR</strong>
              {payouts.map(([name, amount]) => <p key={name}><span>{name}</span><b>{amount}</b></p>)}
            </div>
            <p className="completion-rating-note"><span aria-hidden="true">☆</span> The client can now rate each vendor 1–5 stars.</p>
            <div className="completion-warning">
              <strong aria-hidden="true">!</strong>
              <span>Petal &amp; Frame Decor never checked in. Their stage 2 stays held. Refunds are not handled in this version.</span>
            </div>
            <p className="completion-demo-note">Demo workspace: this confirms the handover locally; it does not release payments.</p>
            <div className="completion-modal-actions">
              <button type="button" className="completion-cancel-button" onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button type="button" className="completion-confirm-button" onClick={confirmCompletion}>Mark completed</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
