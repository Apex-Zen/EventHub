"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MoneyAmount } from "../../components/vendor/money-amount";
import { QrCode } from "../../components/vendor/qr-code";
import { SiteHeader } from "../../components/vendor/site-header";
import {
  EVENT_DETAILS,
  TICKET_TIERS,
  usePublicOrder,
} from "../../frontend/app/lib/public-ticketing";

function formatPaymentTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unavailable";

  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export default function TicketsPage() {
  const [printNotice, setPrintNotice] = useState("");
  const printCleanupTimerRef = useRef<number | null>(null);
  const afterPrintCleanupRef = useRef<(() => void) | null>(null);
  const { isLoaded, order } = usePublicOrder();
  const purchasedTickets = order?.tickets;

  function printOrder(target: "tickets" | "receipt") {
    if (afterPrintCleanupRef.current) afterPrintCleanupRef.current();

    const clearPrintMode = () => {
      if (afterPrintCleanupRef.current === clearPrintMode) {
        afterPrintCleanupRef.current = null;
      }
      window.removeEventListener("afterprint", clearPrintMode);
      if (printCleanupTimerRef.current !== null) {
        window.clearTimeout(printCleanupTimerRef.current);
        printCleanupTimerRef.current = null;
      }
      delete document.body.dataset.printTarget;
      setPrintNotice("Print dialog closed. Choose Save as PDF in the dialog to download.");
    };

    afterPrintCleanupRef.current = clearPrintMode;

    delete document.body.dataset.printTarget;
    document.body.dataset.printTarget = target;
    setPrintNotice("Print dialog opened. Choose Save as PDF to download.");
    window.addEventListener("afterprint", clearPrintMode, { once: true });

    try {
      window.print();
    } catch {
      clearPrintMode();
      setPrintNotice("Could not open the print dialog. Please try again.");
    }

    printCleanupTimerRef.current = window.setTimeout(clearPrintMode, 1500);
  }

  useEffect(() => {
    return () => {
      if (afterPrintCleanupRef.current) {
        const cleanup = afterPrintCleanupRef.current;
        window.removeEventListener("afterprint", cleanup);
      }
      if (printCleanupTimerRef.current !== null) {
        window.clearTimeout(printCleanupTimerRef.current);
      }
      delete document.body.dataset.printTarget;
    };
  }, []);

  if (!isLoaded) {
    return (
      <>
        <SiteHeader />
        <main className="flow-shell">
          <p className="flow-loading">Loading your tickets…</p>
        </main>
      </>
    );
  }

  if (!order?.attendee || !order.receipt || !purchasedTickets?.length) {
    return (
      <>
        <SiteHeader />
        <main className="flow-shell empty-order">
          <h1>No confirmed tickets found</h1>
          <p>Complete checkout to view your tickets and receipt.</p>
          <Link className="flow-back-link" href="/">Return to public events</Link>
        </main>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <main className="flow-shell tickets-shell">
        <section className="confirmation-heading" aria-labelledby="confirmation-title">
          <span className="confirmation-check" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m5 12 4.5 4.5L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div>
            <div className="confirmation-title-row">
              <h1 id="confirmation-title">You have {purchasedTickets.length} tickets</h1>
              <span className="paid-badge">Paid</span>
            </div>
            <p>
              Sent to {order.attendee.email}. Each QR code lets one person in, once.
            </p>
          </div>
        </section>

        <div className="tickets-grid">
          <section className="issued-ticket-list" aria-label="Your event tickets">
            {purchasedTickets.map((ticket) => {
              const tier = TICKET_TIERS.find(({ id }) => id === ticket.tierId);
              if (!tier) return null;

              return (
                <Link
                  className="issued-ticket-card"
                  href={`/t/${ticket.id}`}
                  key={ticket.id}
                  aria-label={`Open mobile pass for ${tier.name}, ticket ${ticket.number} of ${purchasedTickets.length}`}
                >
                  <Image
                    className="issued-ticket-image"
                    src={EVENT_DETAILS.image}
                    alt=""
                    width={126}
                    height={190}
                  />
                  <div className="issued-ticket-info">
                    <p className="issued-ticket-count">
                      TICKET {ticket.number} OF {purchasedTickets.length}
                    </p>
                    <h2>{tier.name}</h2>
                    <h3>{EVENT_DETAILS.title}</h3>
                    <p className="issued-ticket-date">
                      {EVENT_DETAILS.shortDate} · {EVENT_DETAILS.gateTime}
                    </p>
                    <span className="ticket-code">{ticket.code}</span>
                    <span className="mobile-pass-link">Open mobile pass →</span>
                  </div>
                  <QrCode value={ticket.code} className="issued-ticket-qr" />
                </Link>
              );
            })}
          </section>

          <aside className="content-card receipt-card" aria-labelledby="receipt-title">
            <header className="receipt-header">
              <div>
                <p className="receipt-kicker">Official payment receipt</p>
                <h2 id="receipt-title">EventHub</h2>
              </div>
              <span className="receipt-status">Paid</span>
            </header>

            <dl className="receipt-details receipt-meta">
              <div>
                <dt>Receipt no.</dt>
                <dd className="numeric-text">{order.receipt.receiptNumber}</dd>
              </div>
              <div>
                <dt>Payment date</dt>
                <dd>{formatPaymentTime(order.receipt.paidAt)}</dd>
              </div>
              <div>
                <dt>Payment method</dt>
                <dd>{order.receipt.card}</dd>
              </div>
            </dl>

            <section className="receipt-order" aria-label="Receipt order details">
              <h3>Event and order</h3>
              <p className="receipt-event-name">{EVENT_DETAILS.title}</p>
              <p className="receipt-event-meta">
                {EVENT_DETAILS.shortDate} · {EVENT_DETAILS.time}<br />
                {EVENT_DETAILS.location}
              </p>

              <div className="receipt-items" role="table" aria-label="Itemized tickets">
                <div className="receipt-item receipt-item-heading" role="row">
                  <span role="columnheader">Item</span>
                  <span role="columnheader">Qty</span>
                  <span role="columnheader">Amount</span>
                </div>
                {TICKET_TIERS.filter((tier) => order.quantities[tier.id] > 0).map((tier) => (
                  <div className="receipt-item" role="row" key={tier.id}>
                    <span role="cell">{tier.name}</span>
                    <span role="cell">{order.quantities[tier.id]}</span>
                    <MoneyAmount amount={tier.price * order.quantities[tier.id]} />
                  </div>
                ))}
              </div>

              <div className="receipt-total">
                <span>Total paid</span>
                <MoneyAmount amount={order.receipt.amount} />
              </div>
            </section>

            <div className="receipt-actions">
              <button
                className="receipt-download-primary"
                type="button"
                onClick={() => printOrder("tickets")}
              >
                Download tickets (PDF)
              </button>
              <button
                className="receipt-download-secondary"
                type="button"
                onClick={() => printOrder("receipt")}
              >
                Download receipt
              </button>
            </div>
            {printNotice && <p className="print-feedback" role="status">{printNotice}</p>}
          </aside>
        </div>
      </main>
    </>
  );
}
