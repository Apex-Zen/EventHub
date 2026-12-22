"use client";

import { useState } from "react";
import { paymentEvents, type PaymentEventId } from "@/lib/payment-data";
import { PaymentEventSelector } from "@/components/shared/payments/payment-event-selector";
import { PaymentSectionNav } from "@/components/shared/payments/payment-section-nav";
import { RefundHistory } from "@/components/shared/refunds/refund-history";
import { RefundSummary } from "@/components/shared/refunds/refund-summary";

export function RefundStatusContent() {
  const [selectedEvent, setSelectedEvent] =
    useState<PaymentEventId>("wedding");
  const event = paymentEvents.find((item) => item.id === selectedEvent);
  if (!event) {
    throw new Error(`Unknown refund event: ${selectedEvent}`);
  }

  return (
    <div className="refund-page">
      <div className="refund-heading">
        <h1>Refund status</h1>
        {selectedEvent === "wedding" && (
          <p>Perera–Silva wedding · cancellation requested Tue 20 Oct</p>
        )}
      </div>
      <PaymentSectionNav />
      <PaymentEventSelector
        events={paymentEvents.map(({ id, name }) => ({
          value: id,
          label: name,
        }))}
        value={selectedEvent}
        onChange={(eventId) => {
          if (eventId === "wedding" || eventId === "party") {
            setSelectedEvent(eventId);
          }
        }}
      />
      {selectedEvent === "wedding" ? (
        <>
          <RefundSummary />
          <RefundHistory />
        </>
      ) : (
        <p className="refund-empty-state">
          No refund activity for {event.name}.
        </p>
      )}
    </div>
  );
}
