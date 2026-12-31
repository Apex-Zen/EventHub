"use client";
import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import type { NavigationAccount } from "@/lib/dashboard-session";
import { PaymentProgress } from "./payment-progress";
export function PaymentProgressPage({
  account,
}: {
  account?: NavigationAccount;
}) {
  return (
    <DashboardLayout account={account}>
      <PaymentProgress />
    </DashboardLayout>
  );
}
