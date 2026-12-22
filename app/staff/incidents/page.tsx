"use client";

import { useRef, useState, type FormEvent } from "react";
import IncidentMediaPicker from "@/components/staff/IncidentMediaPicker";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { StaffPageHeader } from "@/components/staff/staff-ui";

export default function StaffIncidentsPage() {
  const { selectedEventName, incidents, addIncident } = useStaffWorkspace();
  const inputRef = useRef<HTMLInputElement>(null);
  const [incidentType, setIncidentType] = useState("Vendor late or missing");
  const [vendor, setVendor] = useState("Petal & Frame Decor");
  const [urgency, setUrgency] = useState("High");
  const [description, setDescription] = useState("Decor not here. Hall setup must finish by 5.30 pm. Phone not answered 3 times.");
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");

  function submitIncident(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanDescription = description.trim();
    if (!cleanDescription) {
      setNotice("Add a short description before sending the incident.");
      return;
    }
    const title = incidentType === "Vendor late or missing"
      ? `${vendor} is late or missing`
      : `${incidentType}: ${vendor}`;
    addIncident({
      title,
      detail: `Today · ${urgency.toLowerCase()} urgency · reported by Dilini R.`,
      attachment: file?.name,
    });
    setNotice("Incident sent to the Event Manager (demo).");
    setDescription("");
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="staff-incidents-page">
      <StaffPageHeader
        className="incidents-header"
        title="Raise an incident"
        description="Tell the Event Manager about a problem right away."
      />

      {notice && <p className="incidents-notice" role="status">{notice}</p>}

      <div className="incidents-layout">
        <form className="incident-form-card" onSubmit={submitIncident}>
          <label className="incident-field">
            Event
            <select value={selectedEventName} aria-label="Event" disabled>
              <option>{selectedEventName}</option>
            </select>
          </label>

          <div className="incident-field-row">
            <label className="incident-field">
              Type
              <select value={incidentType} onChange={(event) => setIncidentType(event.target.value)}>
                <option>Vendor late or missing</option><option>Guest safety</option><option>Venue issue</option><option>Other</option>
              </select>
            </label>
            <label className="incident-field">
              Vendor
              <select value={vendor} onChange={(event) => setVendor(event.target.value)}>
                <option>Petal &amp; Frame Decor</option><option>Lens &amp; Light Studio</option><option>Ceylon Spice Caterers</option><option>SoundWave LK</option><option>Not vendor related</option>
              </select>
            </label>
            <label className="incident-field">
              Urgency
              <select value={urgency} onChange={(event) => setUrgency(event.target.value)}>
                <option>High</option><option>Medium</option><option>Low</option>
              </select>
            </label>
          </div>

          <label className="incident-field">
            What happened?
            <textarea required value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>

          <IncidentMediaPicker file={file} inputRef={inputRef} onFileChange={setFile} />
          <button type="submit" className="incident-submit-button">Send to Event Manager</button>
        </form>

        <section className="incidents-list-card" aria-labelledby="your-incidents-title">
          <h2 id="your-incidents-title">Your incidents</h2>
          {incidents.map((incident) => (
            <article className="incident-list-item" key={incident.id}>
              <div>
                <strong>{incident.title}</strong>
                <span>{incident.detail}</span>
                {incident.attachment && <small className="incident-attachment-link">Attachment: {incident.attachment}</small>}
              </div>
              <span className={`incident-list-status ${incident.status === "Open" ? "open" : "resolved"}`}>{incident.status}</span>
            </article>
          ))}
          {incidents.length === 0 && <p className="staff-empty">You have not raised any incidents.</p>}
        </section>
      </div>
    </div>
  );
}
