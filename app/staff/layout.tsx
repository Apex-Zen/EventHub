import type { ReactNode } from "react";
import { StaffRouteGuard } from "@/components/staff/staff-route-guard";
import { StaffShell } from "@/components/staff/staff-shell";
import { StaffWorkspaceProvider } from "@/components/staff/staff-workspace";

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <StaffRouteGuard>
      <StaffWorkspaceProvider>
        <StaffShell>{children}</StaffShell>
      </StaffWorkspaceProvider>
    </StaffRouteGuard>
  );
}
