"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ActivityFeed from "@/components/staff/ActivityFeed";
import VendorStatusGrid from "@/components/staff/VendorStatusGrid";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";



export default function StaffCompletionPage() {
  const router = useRouter();
  const { selectedEventName, vendors,event,activities, eventCompleted, completeEvent } = useStaffWorkspace();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showCode, setShowCode] = useState(true);

  async function confirmCompletion() {
    if(!await completeEvent())return;
    setConfirmOpen(false);
  }

  return (
    <div className="staff-completion-page">
      <header className="completion-header">
        <div>
          <div className="completion-title-row">
            <h1>Live War Room</h1>
            <span className={`staff-live-tag${eventCompleted ? " completed" : ""}`}>
              <i aria-hidden="true" /> {eventCompleted ? "COMPLETED" : event.event_status.toUpperCase()}
            </span>
          </div>
          <p>{event.event_date} · {event.venue}</p>
        </div>
        <div className="completion-header-actions">
          <button type="button" className="completion-code-toggle" onClick={() => setShowCode((visible) => !visible)}>
            {showCode ? "Hide check-in details" : "Show check-in details"}
          </button>
          <button type="button" className="completion-open-button" onClick={() => setConfirmOpen(true)} disabled={eventCompleted}>
            {eventCompleted ? "Event completed" : "Mark event completed"}
          </button>
        </div>
      </header>

      <section className="completion-summary-grid" aria-label="Vendor arrival summary">
        <article className="completion-summary-card"><span>{vendors.filter(v=>v.statusType==="arrived").length}</span><strong>Arrived</strong></article>
        <article className="completion-summary-card pending"><span>{vendors.filter(v=>v.statusType==="pending").length}</span><strong>Pending</strong></article>
        <article className="completion-summary-card late"><span>{vendors.filter(v=>v.statusType==="late").length}</span><strong>Late / alert</strong></article>
      </section>

      <p className="completion-refresh">Status is shared with the Event Manager · Refreshes every 30 seconds</p>

      <div className="completion-content-grid">
        <VendorStatusGrid
          vendors={vendors}
          variant="completion"
          onMessage={(vendorName) => router.push(`/staff/chat?vendor=${encodeURIComponent(vendorName)}`)}
        />
        <aside className="completion-side-column">
          {showCode && (
            <section className="completion-code-card">
              <h2>Vendor check-in</h2><strong>{event.venue}</strong><p>Use the assigned vendor check-in workflow. Contact the manager if a vendor needs help.</p>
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
              <strong>Event handover</strong><p>Open tasks must be completed first. Payments remain under manager control.</p></div>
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
