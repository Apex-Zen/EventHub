"use client";
import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import type { PaymentEntry, PaymentVendor } from "@/lib/payment-data";
import { PaymentEventSelector } from "./payment-event-selector";
import { PaymentSectionNav } from "./payment-section-nav";
import { PaymentHistoryTable } from "./payment-history-table";
import { VendorMilestoneList } from "./vendor-milestone-list";
import {
  paymentRequest,
  stageName,
  useRecords,
  uuid,
  type Booking,
  type Transaction,
  type Stage,
} from "@/services/paymentApi";

export function PaymentProgress() {
  const q = useSearchParams(),
    router = useRouter();
  const returned = q.get("paymentId");
  const [selected, setSelected] = useState(""),
    [result, setResult] = useState<Transaction>(),
    [failure, setFailure] = useState("");
  useEffect(() => {
    if (!returned || !uuid(returned)) return;
    const ctrl = new AbortController();
    let timeout: number | undefined;
    async function refresh(attempt: number) {
      try {
        const data = await paymentRequest<Transaction>("payments/" + returned, {
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        setResult(data);
        if (
          ["processing", "pending"].includes(data.payment_status) &&
          attempt < 15
        )
          timeout = window.setTimeout(() => refresh(attempt + 1), 4000);
      } catch {
        if (!ctrl.signal.aborted)
          setFailure(
            "Unable to confirm payment. Check your history before retrying.",
          );
      }
    }
    void refresh(0);
    return () => {
      ctrl.abort();
      window.clearTimeout(timeout);
    };
  }, [returned]);
  const refresh = result?.payment_status ?? "";
  const bookings = useRecords<Booking>("payments/events?state=" + refresh);
  const events = bookings.items,
    isLoadingEvents = bookings.loading;
  const current =
    events.find(
      (b) =>
        b.booking_id === (selected || result?.booking_id || q.get("bookingId")),
    ) || events[0];
  const selectedEventId = current?.booking_id ?? "";
  const history = useRecords<Transaction>(
    current
      ? "payments/history?bookingId=" + selectedEventId + "&state=" + refresh
      : "",
  );
  const stages = useRecords<Stage>(
    current ? "payments/events/" + current.event_id + "/milestones" : "",
  );
  const isLoadingSummary = history.loading || stages.loading;
  const errorMessage =
    bookings.error || history.error || stages.error || failure;
  const entries: PaymentEntry[] = history.items.map((t) => ({
    id: t.payment_id,
    payment: stageName(t.due_type),
    amount: t.amount,
    status:
      t.payment_status === "succeeded"
        ? "success"
        : ["failed", "cancelled", "refunded"].includes(t.payment_status)
          ? "failed"
          : "pending",
    label: t.payment_status,
    time: new Date(t.paid_at || t.initiated_at).toLocaleString(),
    action:
      t.payment_status === "succeeded" && t.receipt_number
        ? "download"
        : "none",
    href: "/api/payments/" + t.payment_id + "/receipt",
  }));
  if (
    current &&
    !history.error &&
    !["disputed", "cancelled"].includes(current.booking_status) &&
    current.event_status !== "cancelled"
  ) {
    for (const type of ["deposit", "balance"] as const) {
      const due = type === "deposit" ? "deposit_20" : "balance_80";
      const stage = current.dues?.find((d) => d.due_type === due);
      const attempts = history.items.filter((t) => t.due_type === due);
      if (
        (stage && !["pending", "overdue"].includes(stage.due_status)) ||
        attempts.some(
          (t) => !["cancelled", "failed"].includes(t.payment_status),
        )
      )
        continue;
      const enabled =
        type === "deposit"
          ? current.paid === 0
          : current.paid === current.deposit;
      const retry = attempts[0]?.payment_id;
      entries.push({
        id: type,
        payment: stageName(due),
        amount: current[type],
        status: "pending",
        time: stage?.due_date
          ? "Due " + new Date(stage.due_date).toLocaleDateString()
          : "—",
        action: enabled ? "pay" : "none",
        href:
          "/card-payment?bookingId=" +
          selectedEventId +
          "&type=" +
          type +
          (retry ? "&retry=" + retry : ""),
      });
    }
  }
  const grouped = new Map<string, PaymentVendor>();
  for (const row of stages.items) {
    const vendor: PaymentVendor = grouped.get(
      row.event_vendor_assignment_id,
    ) ?? {
      name: row.business_name,
      amount: row.agreed_price,
      icon: "•",
      stages: [],
    };
    vendor.stages.push({
      name: row.milestone_name,
      percent: row.percentage,
      amount: row.amount,
      status: row.milestone_status === "released" ? "Released" : "Held",
      detail: row.milestone_status,
    });
    grouped.set(row.event_vendor_assignment_id, vendor);
  }
  const vendors = [...grouped.values()];
  const onPayNow = (entry: PaymentEntry) => {
    if (entry.href) router.push(entry.href);
  };
  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Payments</h1>
      <PaymentSectionNav />
      {returned && (
        <p role="status">
          {result
            ? "Payment status: " + result.payment_status
            : failure || "Checking payment status…"}
        </p>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {errorMessage}
        </div>
      )}

      {isLoadingEvents ? (
        <p className="text-sm text-[var(--ink-muted)]">Loading events…</p>
      ) : events.length === 0 ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-[var(--ink-muted)]">
          No events found yet. Create an event to track payments and milestones.
        </div>
      ) : (
        <>
          <PaymentEventSelector
            events={events.map((ev) => ({
              value: ev.booking_id,
              label: ev.event_name + " · " + ev.booking_number,
            }))}
            value={selectedEventId}
            onChange={(eventId) => setSelected(eventId)}
          />

          <DashboardPanel
            headingId="event-payments-title"
            title="Payments for this event"
          >
            {isLoadingSummary ? (
              <p className="py-6 text-sm text-[var(--ink-muted)]">
                Loading payments…
              </p>
            ) : entries.length === 0 ? (
              <p className="py-6 text-sm text-[var(--ink-muted)]">
                No payments yet for this event.
              </p>
            ) : (
              <PaymentHistoryTable entries={entries} onPayNow={onPayNow} />
            )}
          </DashboardPanel>

          <DashboardPanel
            headingId="milestone-title"
            title="Milestone progress by vendor"
            className="milestone-panel"
          >
            {isLoadingSummary ? (
              <p className="py-6 text-sm text-[var(--ink-muted)]">
                Loading milestones…
              </p>
            ) : vendors.length === 0 ? (
              <p className="py-6 text-sm text-[var(--ink-muted)]">
                No vendor milestones yet for this event.
              </p>
            ) : (
              <VendorMilestoneList vendors={vendors} />
            )}
          </DashboardPanel>
        </>
      )}
    </div>
  );
}
