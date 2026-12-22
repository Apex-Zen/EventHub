"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import DashboardSidebar from "@/components/staff/DashboardSidebar";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";
import { endStaffDemoSession } from "@/lib/staff-session";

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
  const { selectedEventName, setSelectedEventName } = useStaffWorkspace();
  const [signOutError, setSignOutError] = useState("");

  function signOut() {
    try {
      endStaffDemoSession();
      router.replace("/");
    } catch (error) {
      setSignOutError(
        error instanceof Error
          ? `Could not end the staff demo session: ${error.message}`
          : "Could not end the staff demo session in this browser.",
      );
    }
  }

  return (
    <div className="event-dashboard staff-workspace">
      <DashboardSidebar
        activeSection={getActiveSection(pathname)}
        selectedEventName={selectedEventName}
        profileName="Dilini Rajapaksa"
        profilePhotoUrl=""
        onSectionChange={(section) => router.push(sectionRoutes[section] ?? "/staff/dashboard")}
        onEventChange={setSelectedEventName}
        onSignOut={signOut}
      />
      <main className="dashboard-content staff-main-content">
        {signOutError && <p className="staff-notice staff-notice-error" role="alert">{signOutError}</p>}
        {children}
      </main>
    </div>
  );
}
