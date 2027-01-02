import type { ReactNode } from "react";
import Navbar from "@/components/client/Navbar";
import type { NavigationAccount } from "@/lib/dashboard-session";

export function DashboardLayout({
  children,
  account,
}: {
  children: ReactNode;
  account?: NavigationAccount;
}) {
  return (
    <main className="success-page">
      <Navbar account={account} />
      {children}
    </main>
  );
}
