import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { CheckoutProgress } from "@/components/shared/payments/checkout-progress";
import { DepositEventCard } from "@/components/shared/payments/deposit-event-card";
import { DepositSummaryPanel } from "@/components/shared/payments/deposit-summary-panel";

export function DepositPage() {
  return (
    <DashboardLayout>
      <div className="deposit-page">
        <div className="deposit-heading">
          <h1>Pay deposit</h1>
        </div>

        <CheckoutProgress />

        <div className="deposit-layout">
          <DepositEventCard />
          <DepositSummaryPanel />
        </div>
      </div>
    </DashboardLayout>
  );
}
