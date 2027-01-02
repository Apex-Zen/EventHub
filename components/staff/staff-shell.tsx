"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import DashboardSidebar from "@/components/staff/DashboardSidebar";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { logout } from "@/lib/dashboard-session";
import { StaffPage } from "./staff-workspace";

const sectionRoutes: Record<string, string> = {
  Dashboard: "/staff/dashboard",
  Timeline: "/staff/timeline",
  Guests: "/staff/guests",
  Invitations: "/staff/invitations",
  "War Room": "/staff/war-room",
  Incidents: "/staff/incidents",
  Completion: "/staff/completion",
  Chat: "/staff/chat",
  Notifications: "/staff/notifications",
  Profile: "/staff/profile",
};

function getActiveSection(pathname: string) {
  const route = Object.entries(sectionRoutes).find(([, href]) => href === pathname);
  return route?.[0] ?? "Dashboard";
}

export function StaffShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { event,assignments,profile,select } = useStaffWorkspace();
  const [signOutError, setSignOutError] = useState("");

  async function signOut(){ if(!await logout())setSignOutError("Could not sign out. Please retry."); }
  return (
    <div className="event-dashboard staff-workspace">
      <DashboardSidebar
        activeSection={getActiveSection(pathname)}
        selectedEventName={event?.event_id??""} availableEvents={assignments.map(a=>({id:a.events.event_id,label:a.events.event_name+" · "+a.events.event_date}))}
        profileName={profile.full_name}
        profilePhotoUrl={profile.profile_image}
        onSectionChange={(section) => router.push(sectionRoutes[section] ?? "/staff/dashboard")}
        onEventChange={select}
        onSignOut={signOut}
      />
      <main className="dashboard-content staff-main-content">
        {signOutError && <p className="staff-notice staff-notice-error" role="alert">{signOutError}</p>}
        <StaffPage>{children}</StaffPage>
      </main>
    </div>
  );
}
