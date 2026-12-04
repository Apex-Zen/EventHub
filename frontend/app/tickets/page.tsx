"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { MoneyAmount } from "../components/money-amount";
import { QrCode } from "../components/qr-code";
import { SiteHeader } from "../components/site-header";
import {
  EVENT_DETAILS,
  TICKET_TIERS,
  usePublicOrder,
} from "../lib/public-ticketing";

function formatPaymentTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function TicketsPage() {
  const [printNotice, setPrintNotice] = useState("");
  const { isLoaded, order } = usePublicOrder();
  const purchasedTickets = order?.tickets;

  function printOrder(target: "tickets" | "receipt") {
    const clearPrintMode = () => {
      delete document.body.dataset.printTarget;
      setPrintNotice("Print dialog closed. Choose Save as PDF in the dialog to download.");
    };

    document.body.dataset.printTarget = target;
    setPrintNotice("Print dialog opened. Choose Save as PDF to download.");
    window.addEventListener("afterprint", clearPrintMode, { once: true });
    window.print();
  }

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
            <span className="demo-receipt-note">Demo confirmation — no real payment was processed.</span>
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
            <h2 id="receipt-title">Receipt</h2>
            <dl className="receipt-details">
              <div>
                <dt>Receipt no.</dt>
                <dd className="numeric-text">{order.receipt.receiptNumber}</dd>
              </div>
              <div>
                <dt>Paid</dt>
                <dd><MoneyAmount amount={order.receipt.amount} /></dd>
              </div>
              <div>
                <dt>Card</dt>
                <dd>{order.receipt.card}</dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd>{formatPaymentTime(order.receipt.paidAt)}</dd>
              </div>
            </dl>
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
