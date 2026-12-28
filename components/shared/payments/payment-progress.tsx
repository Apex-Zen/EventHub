"use client";

import { useEffect, useState, type ComponentProps } from "react";
import { DashboardPanel } from "@/components/shared/ui/dashboard-panel";
import type {
  PaymentEntry,
  PaymentEventId,
  PaymentType,
} from "@/lib/payment-data";
import { PaymentEventSelector } from "@/components/shared/payments/payment-event-selector";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";
import { PaymentHistoryTable } from "@/components/shared/payments/payment-history-table";
import { VendorMilestoneList } from "@/components/shared/payments/vendor-milestone-list";

type VendorMilestoneItem = ComponentProps<typeof VendorMilestoneList>["vendors"][number];

interface ApiEventOption {
  event_id: string;
  event_name: string;
}

export function PaymentProgress({
  onPayNow,
}: {
  activeEvent?: PaymentEventId;
  onEventChange?: (event: PaymentEventId) => void;
  onPayNow: (entry: PaymentEntry) => void;
  paidEvent?: PaymentEventId;
  paidType?: PaymentType;
  paymentTime?: string;
}) {
  const [events, setEvents] = useState<ApiEventOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>("");
  const [entries, setEntries] = useState<PaymentEntry[]>([]);
  const [vendors, setVendors] = useState<VendorMilestoneItem[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingEvents(true);
    setErrorMessage(null);

    fetch("/api/client/events?limit=50")
      .then(async (res) => {
        const result = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            result?.error?.message ??
              result?.error ??
              "Could not load your events.",
          );
        }
        if (cancelled) return;
        const rows: ApiEventOption[] = Array.isArray(result?.data?.events)
          ? result.data.events
          : Array.isArray(result?.events)
            ? result.events
            : [];
        setEvents(rows);
        if (rows.length > 0) {
          setSelectedEventId(rows[0].event_id);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : "Could not load your events.",
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingEvents(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedEventId) {
      setEntries([]);
      setVendors([]);
      return;
    }

    let cancelled = false;
    setIsLoadingSummary(true);
    setErrorMessage(null);

    fetch(`/api/client/bookings?limit=50`)
      .then(async (res) => {
        const result = await res.json().catch(() => null);
        if (!res.ok) {
          setEntries([]);
          setVendors([]);
          return;
        }
        if (cancelled) return;
        const bookings: Array<{
          booking_id: string;
          packages?: { event_id?: string } | Array<{ event_id?: string }> | null;
        }> = Array.isArray(result?.data?.bookings) ? result.data.bookings : [];

        const matchedBooking = bookings.find((b) => {
          const pkg = Array.isArray(b.packages) ? b.packages[0] : b.packages;
          return pkg?.event_id === selectedEventId;
        });

        if (!matchedBooking) {
          setEntries([]);
          setVendors([]);
          return;
        }

        const payRes = await fetch(
          `/api/client/bookings/${encodeURIComponent(matchedBooking.booking_id)}/payments`,
        );
        const payResult = await payRes.json().catch(() => null);
        if (cancelled || !payRes.ok || !payResult?.success) {
          setEntries([]);
          setVendors([]);
          return;
        }

        const allDues: Array<{
          due_id: string;
          due_type: string;
          amount: number;
          due_date: string | null;
          due_status: string;
        }> = Array.isArray(payResult.data?.allDues) ? payResult.data.allDues : [];

        const mappedEntries: PaymentEntry[] = allDues.map((due) => ({
          id: due.due_id,
          payment:
            due.due_type === "deposit_20"
              ? "Deposit (20%)"
              : due.due_type === "balance_80"
                ? "Balance (80%)"
                : due.due_type,
          amount: Number(due.amount ?? 0),
          status: due.due_status === "paid" ? "success" : "pending",
          time: due.due_date
            ? new Date(due.due_date).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })
            : "—",
          action: due.due_status === "paid" ? "download" : "pay",
        }));

        setEntries(mappedEntries);
        setVendors([]);
      })
      .catch(() => {
        if (cancelled) return;
        setEntries([]);
        setVendors([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSummary(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedEventId]);

  return (
    <div className="payments-dashboard">
      <h1 className="dashboard-title">Payments</h1>
      <PaymentSectionNav />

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
              value: ev.event_id,
              label: ev.event_name,
            }))}
            value={selectedEventId}
            onChange={(eventId) => setSelectedEventId(eventId)}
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
