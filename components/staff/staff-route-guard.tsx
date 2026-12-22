"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  hasStaffDemoSession,
  isStaffDemoAccessRequested,
  startStaffDemoSession,
} from "@/lib/staff-session";

export function StaffRouteGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      if (hasStaffDemoSession()) {
        setAllowed(true);
        return;
      }

      if (isStaffDemoAccessRequested(window.location.search)) {
        startStaffDemoSession();
        const currentUrl = new URL(window.location.href);
        currentUrl.searchParams.delete("staff-demo");
        window.history.replaceState(
          window.history.state,
          "",
          `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`,
        );
        setAllowed(true);
        return;
      }

      router.replace("/login");
    } catch (sessionError) {
      setError(
        sessionError instanceof Error
          ? `Staff access could not be checked: ${sessionError.message}`
          : "Staff access could not be checked in this browser.",
      );
    }
  }, [router]);

  if (error) {
    return (
      <main className="staff-access-error" role="alert">
        <h1>Staff access unavailable</h1>
        <p>{error}</p>
        <a href="/">Return to EventHub</a>
      </main>
    );
  }

  if (!allowed) {
    return (
      <main className="staff-access-loading" aria-label="Checking staff access">
        <span aria-hidden="true" />
      </main>
    );
  }

  return children;
}
