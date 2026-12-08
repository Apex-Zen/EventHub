import Image from "next/image";

type DashboardSidebarProps = {
  activeSection: string;
  selectedEventName: string;
  profileName: string;
  profilePhotoUrl: string;
  onSectionChange(section: string): void;
  onEventChange(eventName: string): void;
  onSignOut(): void;
};

const dashboardSections = [
  "Dashboard",
  "Timeline",
  "Guests",
  "Invitations",
  "War Room",
  "Incidents",
  "Completion",
  "Chat",
  "Notifications",
  "Profile",
] as const;

const availableEvents = [
  "Perera–Silva wedding",
  "Amaya & Kasun wedding",
  "Colombo Tech Summit 2026",
  "Coastal Food Festival",
] as const;

export default function DashboardSidebar({
  activeSection,
  selectedEventName,
  profileName,
  profilePhotoUrl,
  onSectionChange,
  onEventChange,
  onSignOut,
}: DashboardSidebarProps) {
  return (
    <aside className="dashboard-sidebar">
      <div className="dashboard-brand">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 21s7-5.2 7-12a7 7 0 1 0-14 0c0 6.8 7 12 7 12Z" />
          <circle cx="12" cy="9" r="2.1" />
        </svg>
        <span>EventHub</span>
      </div>

      <div className="dashboard-event-select">
        <label>STAFF</label>
        <div className="event-select-row">
          <strong>Event</strong>
          <div className="event-select-control">
            <select
              aria-label="Select event"
              value={selectedEventName}
              onChange={(event) => onEventChange(event.target.value)}
            >
              {availableEvents.map((eventName) => <option key={eventName}>{eventName}</option>)}
            </select>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </div>
        </div>
      </div>

      <nav className="dashboard-nav" aria-label="Dashboard navigation">
        {dashboardSections.map((section) => (
          <button
            className={section === activeSection ? "active" : ""}
            type="button"
            key={section}
            onClick={() => onSectionChange(section)}
          >
            {section}
          </button>
        ))}
      </nav>

      <div className="dashboard-profile">
        <div className="profile-avatar" aria-hidden="true">
          {profilePhotoUrl
            ? <Image src={profilePhotoUrl} alt="" width={31} height={31} unoptimized />
            : profileName.split(" ").map((part) => part[0]).slice(0, 2).join("")}
        </div>
        <div>
          <strong>{profileName}</strong>
          <span>Staff</span>
        </div>
        <button type="button" onClick={onSignOut} aria-label="Sign out">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h5M14 8l4 4-4 4M18 12H9" /></svg>
        </button>
      </div>
    </aside>
  );
}
