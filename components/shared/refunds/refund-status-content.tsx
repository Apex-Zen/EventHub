"use client";

import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";

export function RefundStatusContent() {
  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Refund status</h1>
      <PaymentSectionNav />

      <DashboardPanel headingId="refunds-list-title" title="Refund requests">
        <p className="py-6 text-sm text-[var(--ink-muted)]">
          No refund requests for your events.
        </p>
      </DashboardPanel>
    </div>
  );
}
