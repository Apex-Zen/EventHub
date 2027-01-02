import { Suspense } from "react";
import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { PaymentProgressPage } from "@/components/shared/payments/payment-progress-page";
import { navigationAccount } from "@/lib/server/dashboard-page";
import type { NavigationAccount } from "@/lib/dashboard-session";

function PaymentProgressFallback({ account }: { account?: NavigationAccount }) {
  return (
    <DashboardLayout account={account}>
      <div className="payments-dashboard" aria-live="polite">
        <h1 className="dashboard-title">Payments</h1>
        <p>Loading payment progress…</p>
      </div>
    </DashboardLayout>
  );
}

export default async function PaymentProgressRoute() {
  const account = await navigationAccount("client");
  return (
    <Suspense fallback={<PaymentProgressFallback account={account} />}>
      <PaymentProgressPage account={account} />
    </Suspense>
  );
}
