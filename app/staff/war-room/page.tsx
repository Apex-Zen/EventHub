"use client";

import { useRouter } from "next/navigation";
import ActivityFeed from "@/components/staff/ActivityFeed";
import VendorStatusGrid from "@/components/staff/VendorStatusGrid";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

export default function StaffWarRoomPage() {
  const router = useRouter();
  const { selectedEventName, vendors,event,activities } = useStaffWorkspace();

  return (
    <div className="staff-war-room-page">
      <header className="war-room-header">
        <div>
          <h1>War Room</h1>
          <p>{selectedEventName} · {event.event_status}</p>
        </div>
        <button type="button" className="war-room-raise-button" onClick={() => router.push("/staff/incidents")}>
          Raise incident
        </button>
      </header>

      <p className="war-room-view-notice">
        View only. You can see arrivals and raise incidents. Payments are released by the Event Manager.
      </p>

      <VendorStatusGrid
        vendors={vendors}
        variant="war-room"
        onMessage={(vendorName) => router.push(`/staff/chat?vendor=${encodeURIComponent(vendorName)}`)}
      />

      <section className="war-room-activity-card" aria-labelledby="war-room-activity-title">
        <h2 id="war-room-activity-title">Activity</h2>
        <ActivityFeed
          activities={activities}
          emptyMessage="No event activity yet."
          variant="war-room"
        />
      </section>
    </div>
  );
}
