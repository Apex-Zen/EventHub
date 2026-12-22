"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { QrCode } from "../../../components/shared/qr-code";
import {
  countTickets,
  EVENT_DETAILS,
  TICKET_TIERS,
  usePublicOrder,
} from "../../lib/public-ticketing";

export default function TicketPassPage() {
  return (
    <Suspense
      fallback={
        <main className="mobile-pass-page">
          <p className="pass-loading">Loading your pass…</p>
        </main>
      }
    >
      <TicketPassContent />
    </Suspense>
  );
}

function TicketPassContent() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const { isLoaded, order } = usePublicOrder();
  const ticket = order?.tickets?.find((item) => item.id === ticketId) ?? null;

  if (!isLoaded) {
    return <main className="mobile-pass-page"><p className="pass-loading">Loading your pass…</p></main>;
  }

  const tier = ticket ? TICKET_TIERS.find(({ id }) => id === ticket.tierId) : undefined;
  if (!order?.attendee || !order.receipt || !ticket || !tier) {
    return (
      <main className="mobile-pass-page">
        <div className="mobile-pass-empty">
          <h1>Ticket pass not found</h1>
          <p>Open a ticket from your order confirmation to view its mobile pass.</p>
          <Link className="mobile-pass-back" href="/tickets">Back to your tickets</Link>
        </div>
      </main>
    );
  }

  const attendeeName = `${order.attendee.firstName} ${order.attendee.lastName}`.trim();

  return (
    <main className="mobile-pass-page">
      <Link className="mobile-pass-back" href="/tickets">← Back to your tickets</Link>
      <article className="mobile-pass-card">
        <div className="mobile-pass-banner">
          <Image
            src={EVENT_DETAILS.image}
            alt=""
            fill
            priority
            sizes="(max-width: 520px) 100vw, 460px"
          />
          <div className="mobile-pass-banner-shade" />
          <div className="mobile-pass-event">
            <p>EVENTHUB · MOBILE PASS</p>
            <h1>{EVENT_DETAILS.title}</h1>
            <span>{EVENT_DETAILS.date} · {EVENT_DETAILS.gateTime}</span>
          </div>
        </div>
        <div className="mobile-pass-code">
          <QrCode value={ticket.code} className="mobile-pass-qr" />
          <strong className="ticket-code numeric-text">{ticket.code}</strong>
        </div>
        <dl className="mobile-pass-details">
          <div>
            <dt>Ticket</dt>
            <dd>{tier.name}, 1 person</dd>
          </div>
          <div>
            <dt>Name</dt>
            <dd>{attendeeName}</dd>
          </div>
          <div>
            <dt>Ticket</dt>
            <dd>{ticket.number} of {countTickets(order.quantities)}</dd>
          </div>
        </dl>
      </article>
      <p className="brightness-note">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
        Turn up screen brightness at the gate.
      </p>
    </main>
  );
}
