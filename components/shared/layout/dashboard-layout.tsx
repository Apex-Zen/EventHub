import type { ReactNode } from "react";
import Navbar from "@/components/client/Navbar";

export function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <main className="success-page">
      <Navbar />
      {children}
    </main>
  );
}
