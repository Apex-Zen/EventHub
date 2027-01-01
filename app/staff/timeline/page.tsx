"use client";

import { useState, type FormEvent } from "react";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { StaffPageHeader } from "@/components/staff/staff-ui";

export default function StaffTimelinePage() {
  const { selectedEventName, profile,event:assigned,tasks, toggleTask, addTask } = useStaffWorkspace();
  const [formOpen, setFormOpen] = useState(false);
  const [time, setTime] = useState("");
  const [taskName, setTaskName] = useState("");
  const [who, setWho] = useState(profile.full_name);
  const completedTasks = tasks.filter((task) => task.status === "Done").length;
  const totalTasks = tasks.length;
  const progress = Math.min(100, (completedTasks / Math.max(1,totalTasks)) * 100);

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = taskName.trim();
    if (!cleanName || !time.trim() || !who.trim()) return;
    if(!await addTask({ time: time.trim(), task: cleanName, who: who.trim() }))return;
    setTime("");
    setTaskName("");
    setWho(profile.full_name);
    setFormOpen(false);
  }

  return (
    <div className="staff-timeline-page">
      <StaffPageHeader
        className="timeline-page-header"
        title="Timeline"
        description={`${selectedEventName} · ${assigned.event_date}`}
        action={
          <button type="button" className="add-task-button" onClick={() => setFormOpen((open) => !open)}>
            {formOpen ? "Close" : "+ Add task"}
          </button>
        }
      />

      {formOpen && (
        <form className="timeline-add-task-form" onSubmit={submitTask}>
          <label>Time<input className="text-input" type="time" required value={time} onChange={(event) => setTime(event.target.value)} /></label>
          <label>Task<input className="text-input" required value={taskName} onChange={(event) => setTaskName(event.target.value)} placeholder="e.g. Final venue check" /></label>
          <label>Who<input className="text-input" required value={who} onChange={(event) => setWho(event.target.value)} /></label>
          <button type="submit" className="timeline-save-task-button">Add task</button>
        </form>
      )}

      <div className="timeline-progress">
        <span>{completedTasks} of {totalTasks} done</span>
        <div role="progressbar" aria-label="Timeline completion" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${progress}%` }} />
        </div>
      </div>

      <section className="timeline-table" aria-label="Event timeline tasks">
        <div className="timeline-table-head">
          <span>TIME</span><span>TASK</span><span>WHO</span><span>STATUS</span>
        </div>
        {tasks.map((task) => {
          const done = task.status === "Done";
          const statusClass =
            task.status === "Done" ? "done" :
              task.status === "Arrived" ? "arrived" :
                task.status === "Late 2.5 h" ? "late" : "";
          return (
            <div className="timeline-row" key={task.id}>
              <button
                type="button"
                className={`task-checkbox${done ? " checked" : ""}`}
                aria-label={`${done ? "Mark incomplete" : "Mark complete"}: ${task.task}`}
                aria-pressed={done}
                onClick={() => toggleTask(task.id)}
              >
                {done && <span aria-hidden="true">✓</span>}
              </button>
              <strong>{task.time}</strong>
              <span className="timeline-task-name">{task.task}</span>
              <span>{task.who}</span>
              <span className={`timeline-status ${statusClass}`}>{task.status}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
