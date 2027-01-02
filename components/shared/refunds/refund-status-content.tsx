"use client";

import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";

import { useRecords, type Transaction } from "@/services/paymentApi";
import { formatLkr } from "@/lib/payment-data";
export function RefundStatusContent() {
  const { items, error, loading } = useRecords<Transaction>("payments/history");
  const refunds = items.flatMap((t) =>
    (t.refunds ?? []).map((r) => ({
      ...r,
      event: t.event_name,
      id: t.payment_id,
    })),
  );
  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Refund status</h1>
      <PaymentSectionNav />

      <DashboardPanel headingId="refunds-list-title" title="Refund requests">
        <p className="py-6 text-sm text-[var(--ink-muted)]">
          {loading
            ? "Loading refunds…"
            : error ||
              (!refunds.length
                ? "No refund requests for your events."
                : refunds.map((r, i) => (
                    <span key={r.id + i} className="block py-2">
                      {r.event} · {formatLkr(r.amount)} · {r.status}
                    </span>
                  )))}
        </p>
      </DashboardPanel>
    </div>
  );
}
