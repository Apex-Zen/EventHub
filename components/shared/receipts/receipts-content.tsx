"use client";

import { useRecords, type Transaction } from "@/services/paymentApi";
import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";

export function ReceiptsContent() {
  const {
    items,
    loading: isLoading,
    error,
  } = useRecords<Transaction>("payments/history");
  const receipts = items
    .filter((t) => t.payment_status === "succeeded" && t.receipt_number)
    .map((t) => ({
      ...t,
      receipt_id: t.payment_id,
      issued_at: t.paid_at || t.initiated_at,
      receipt_url: "/api/payments/" + t.payment_id + "/receipt",
    }));
  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Receipts</h1>
      <PaymentSectionNav />

      <DashboardPanel headingId="receipts-list-title" title="Your receipts">
        {isLoading ? (
          <p className="py-6 text-sm text-[var(--ink-muted)]">
            Loading receipts…
          </p>
        ) : receipts.length === 0 ? (
          <p className="py-6 text-sm text-[var(--ink-muted)]">
            {error || "No receipts available yet."}
          </p>
        ) : (
          <div className="divide-y divide-gray-100">
            {receipts.map((receipt) => (
              <div
                key={receipt.receipt_id}
                className="flex items-center justify-between py-4 text-sm"
              >
                <div>
                  <p className="font-medium text-[var(--color-ink)]">
                    {receipt.receipt_number}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {receipt.event_name} ·{" "}
                    {new Date(receipt.issued_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </p>
                </div>
                {receipt.receipt_url ? (
                  <a
                    href={receipt.receipt_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-medium text-[var(--color-primary)] hover:underline"
                  >
                    Download PDF
                  </a>
                ) : (
                  <span className="text-xs text-[var(--ink-muted)]">
                    Unavailable
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </DashboardPanel>
    </div>
  );
}
