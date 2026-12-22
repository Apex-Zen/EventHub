"use client";

import { useRouter } from "next/navigation";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { StaffPageHeader } from "@/components/staff/staff-ui";

export default function StaffDashboardPage() {
  const router = useRouter();
  const { selectedEventName, tasks } = useStaffWorkspace();
  const nextTasks = tasks.filter((task) => task.status !== "Done").slice(0, 4);
  const completedTasks = 6 + tasks.filter((task) => task.status === "Done").length;
  const progress = Math.min(100, (completedTasks / (16 + tasks.length - 9)) * 100);

  const quickActions = [
    { label: "Send invitation", route: "/staff/invitations", primary: false },
    { label: "Raise incident", route: "/staff/incidents", primary: false },
    { label: "Open War Room (view only)", route: "/staff/war-room", primary: false },
    { label: "Mark event completed", route: "/staff/completion", primary: true },
  ];

  return (
    <div className="staff-dashboard-page">
      <StaffPageHeader
        className="dashboard-header"
        title="Hello, Dilini"
        description="Saturday 12 December 2026 · you are on duty for 1 event"
        action={
          <button type="button" className="timeline-button shrink-0" onClick={() => router.push("/staff/timeline")}>
            Open timeline
          </button>
        }
      />

      <section className="event-summary" aria-label="Selected event">
        <div className="summary-copy">
          <p>TODAY · ASSIGNED BY SHEHAN G.</p>
          <h2>{selectedEventName}</h2>
          <span>Waters Edge, Grand Ballroom · Guests from 6.30 pm · 250 guests</span>
        </div>
        <span className="live-badge">Live</span>
        <div className="checklist">
          <span>Checklist {completedTasks} of {16 + tasks.length - 9} done</span>
          <div aria-label={`${Math.round(progress)}% complete`} role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${progress}%` }} />
          </div>
        </div>
      </section>

      <section className="metric-grid" aria-label="Event overview">
        <article><p>Vendors arrived</p><strong>2 of 4</strong><span>1 late</span></article>
        <article><p>Guests confirmed</p><strong>212</strong><span>of 250 invited</span></article>
        <article><p>Open incidents</p><strong>1</strong><span>raised by you</span></article>
        <article><p>Next task</p><strong>5.00 pm</strong><span>Sound check</span></article>
      </section>

      <div className="dashboard-bottom-grid">
        <section className="up-next-card">
          <header>
            <h2>Up next</h2>
            <button type="button" onClick={() => router.push("/staff/timeline")}>Full timeline</button>
          </header>
          <div className="timeline-list">
            {nextTasks.length > 0 ? nextTasks.map((task) => (
              <article key={task.id}>
                <div>
                  <strong>{task.time} · {task.task}</strong>
                  <span>{task.who}</span>
                </div>
                {task.status === "Late 2.5 h" && <b className="late">Late</b>}
                {task.status === "Arrived" && <b>Arrived</b>}
                {task.status === "Pending" && <b>Pending</b>}
              </article>
            )) : <p className="staff-empty">All visible timeline tasks are complete.</p>}
          </div>
        </section>

        <section className="quick-actions" aria-label="Quick actions">
          <h2>Quick actions</h2>
          {quickActions.map((action) => (
            <button
              type="button"
              className={action.primary ? "complete-button" : ""}
              key={action.route}
              onClick={() => router.push(action.route)}
            >
              {action.label}
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
