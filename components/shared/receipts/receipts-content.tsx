"use client";

import { useEffect, useState } from "react";
import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";

interface ReceiptItem {
  receipt_id: string;
  receipt_number: string;
  receipt_url: string | null;
  issued_at: string;
  event_name: string;
}

export function ReceiptsContent() {
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/client/bookings?limit=50")
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const result = await res.json().catch(() => null);
        const bookings: Array<{
          booking_id: string;
          packages?: { package_name?: string } | Array<{ package_name?: string }> | null;
        }> = Array.isArray(result?.data?.bookings) ? result.data.bookings : [];

        const collected: ReceiptItem[] = [];
        for (const booking of bookings) {
          const payRes = await fetch(
            `/api/client/bookings/${encodeURIComponent(booking.booking_id)}/payments`,
          );
          if (!payRes.ok) continue;
          const payResult = await payRes.json().catch(() => null);
          const pkg = Array.isArray(booking.packages) ? booking.packages[0] : booking.packages;
          const rows: Array<{
            receipt_id: string;
            receipt_number: string;
            receipt_url: string | null;
            issued_at: string;
          }> = Array.isArray(payResult?.data?.receipts) ? payResult.data.receipts : [];
          for (const r of rows) {
            collected.push({
              ...r,
              event_name: pkg?.package_name ?? "Event booking",
            });
          }
        }
        if (!cancelled) setReceipts(collected);
      })
      .catch(() => {
        if (!cancelled) setReceipts([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Receipts</h1>
      <PaymentSectionNav />

      <DashboardPanel headingId="receipts-list-title" title="Your receipts">
        {isLoading ? (
          <p className="py-6 text-sm text-[var(--ink-muted)]">Loading receipts…</p>
        ) : receipts.length === 0 ? (
          <p className="py-6 text-sm text-[var(--ink-muted)]">
            No receipts available yet.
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
                  <span className="text-xs text-[var(--ink-muted)]">Unavailable</span>
                )}
              </div>
            ))}
          </div>
        )}
      </DashboardPanel>
    </div>
  );
}
