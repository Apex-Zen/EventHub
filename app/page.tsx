"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Image from "next/image";
import Link from "next/link";

const ticketTiers = [
  { id: "general", name: "General admission", price: 2500, available: 130 },
  { id: "vip", name: "VIP front area", price: 6000, available: 50 },
  { id: "student", name: "Student", price: 1500, available: 8 },
] as const;

type TicketId = (typeof ticketTiers)[number]["id"];

function MoneyAmount({ amount }: { amount: number }) {
  return (
    <>
      <span className="currency-prefix">LKR</span>
      <span className="money-amount">{new Intl.NumberFormat("en-US").format(amount)}</span>
    </>
  );
}

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path
        d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <rect x="3.5" y="5" width="17" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M7.5 3v4M16.5 3v4M3.5 10h17" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function TicketIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path
        d="M3 7.5A2.5 2.5 0 0 0 5.5 5h13A2.5 2.5 0 0 0 21 7.5v2a2.5 2.5 0 0 0 0 5v2a2.5 2.5 0 0 0-2.5 2.5h-13A2.5 2.5 0 0 0 3 16.5v-2a2.5 2.5 0 0 0 0-5v-2Z"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path d="M12 8v2m0 4v2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export default function Home() {
  const [orderError, setOrderError] = useState("");
  const { order } = usePublicOrder();
  const quantities = order?.quantities ?? emptyTicketQuantities();
  const selectedCount = countTickets(quantities);
  const totalPrice = calculateTicketTotal(quantities);

  function updateQuantity(ticketId: TicketId, change: -1 | 1) {
    const tier = TICKET_TIERS.find(({ id }) => id === ticketId);
    if (!tier) return;
    const nextQuantities = {
      ...quantities,
      [ticketId]: Math.max(0, Math.min(tier.available, quantities[ticketId] + change)),
    };
    try {
      writePublicOrder({
        quantities: nextQuantities,
        total: calculateTicketTotal(nextQuantities),
      });
      setOrderError("");
    } catch {
      setOrderError("Your ticket selection could not be saved. Please try again.");
    }
  }

  return (
    <>
      <SiteHeader />

      <main id="event">
        <section className="event-hero" aria-labelledby="event-title">
          <Image
            className="hero-image"
            src="/events/galle-face-jazz-night.webp"
            alt="A live band performing at an outdoor music festival"
            fill
            priority
            sizes="100vw"
          />
          <div className="hero-shade" />
          <div className="hero-content">
            <p className="eyebrow">
              <span>Music</span>
              <span className="eyebrow-dot" aria-hidden="true" />
              <span>Public event</span>
            </p>
            <h1 id="event-title">Galle Face Jazz Night</h1>
            <div className="hero-meta">
              <span>
                <CalendarIcon />
                Saturday 14 November 2026, 7.00 pm to 11.00 pm
              </span>
              <span>
                <PinIcon />
                Galle Face Green, Colombo 03
              </span>
            </div>
          </div>
        </section>

        <div className="event-content">
          <div className="event-main">
            <section className="content-card about-card" aria-labelledby="about-title">
              <h2 id="about-title">About</h2>
              <p className="description">
                Four local jazz groups on an open-air stage by the sea. Food stalls from 6.00 pm.
                Gates open 6.00 pm. Bring your ticket QR on your phone or printed.
              </p>
              <div className="organizer">
                <Image
                  className="organizer-avatar"
                  src="/events/nadeesha-perera.jpg"
                  alt="Nadeesha Perera"
                  width={52}
                  height={52}
                  sizes="52px"
                />
                <div>
                  <span className="organizer-label">Organised by</span>
                  <span className="organizer-name">Nadeesha Perera</span>
                </div>
              </div>
            </section>

            <section
              className="content-card location-card"
              id="location"
              aria-labelledby="location-title"
            >
              <h2 id="location-title">Location</h2>
              <p className="location-intro">Find us by the sea at Galle Face Green.</p>
              <div
                className="map-illustration"
                role="img"
                aria-label="Stylized area map showing Galle Face Green beside the Colombo coastline"
              >
                <div className="map-water" />
                <div className="map-water-label">INDIAN OCEAN</div>
                <div className="map-coast" />
                <div className="map-park">
                  <span>GALLE FACE<br />GREEN</span>
                </div>
                <div className="map-grid" />
                <div className="map-road map-road-one" />
                <div className="map-road map-road-two" />
                <div className="map-road map-road-three" />
                <span className="map-marker">
                  <PinIcon />
                </span>
                <span className="map-label">Event entrance</span>
                <span className="map-scale">AREA GUIDE · COLOMBO 03</span>
              </div>
              <div className="location-footer">
                <div className="location-caption">
                  <span className="caption-pin">
                    <PinIcon />
                  </span>
                  <span>
                    <strong>Galle Face Green</strong>
                    <span className="location-address">Colombo 03 · Gate A, Galle Road side</span>
                  </span>
                </div>
                <a
                  className="map-link"
                  href="https://maps.google.com/?q=Galle+Face+Green+Colombo+03"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Maps
                </a>
              </div>
            </section>
          </div>

          <aside className="content-card ticket-card" id="tickets" aria-labelledby="tickets-title">
            <div className="ticket-heading">
              <div>
                <p className="section-kicker">Make it a night to remember</p>
                <h2 id="tickets-title">Choose your tickets</h2>
              </div>
              <span className="ticket-heading-icon">
                <TicketIcon />
              </span>
            </div>
            <p className="ticket-intro">Every ticket includes entry to the live music experience.</p>
            <div className="ticket-options" id="ticket-options">
              {TICKET_TIERS.map((tier) => (
                <div
                  className={`ticket-tier${tier.id === "vip" ? " ticket-tier-featured" : ""}`}
                  key={tier.id}
                >
                  <div className="tier-heading">
                    <div>
                      <h3>{tier.name}</h3>
                      <p>
                        {tier.id === "general"
                          ? "Open-air standing area"
                          : tier.id === "vip"
                            ? "Seated · first 10 rows"
                            : "Student ID required at entry"}
                      </p>
                    </div>
                    <span
                      className={`tier-count${tier.available - quantities[tier.id] <= 8 ? " tier-count-limited" : ""}`}
                    >
                      {tier.available - quantities[tier.id]} left
                    </span>
                  </div>
                  <div className="tier-price">
                    <MoneyAmount amount={tier.price} />
                    <span>per ticket</span>
                  </div>
                  <div className="quantity-control" role="group" aria-label={`${tier.name} ticket quantity`}>
                    <button
                      className="quantity-button"
                      type="button"
                      aria-label={`Decrease ${tier.name} tickets`}
                      onClick={() => updateQuantity(tier.id, -1)}
                      disabled={quantities[tier.id] === 0}
                    >
                      <span aria-hidden="true">−</span>
                    </button>
                    <output className="quantity-value" aria-live="polite">
                      {quantities[tier.id]}
                    </output>
                    <button
                      className="quantity-button"
                      type="button"
                      aria-label={`Increase ${tier.name} tickets`}
                      onClick={() => updateQuantity(tier.id, 1)}
                      disabled={quantities[tier.id] === tier.available}
                    >
                      <span aria-hidden="true">+</span>
                    </button>
                  </div>
                  {tier.id === "vip" && (
                    <span className="featured-label">Closer to the music</span>
                  )}
                </div>
              ))}
            </div>
            <div className="ticket-total" aria-live="polite" aria-atomic="true">
              <span>
                {selectedCount} {selectedCount === 1 ? "ticket" : "tickets"} selected
              </span>
              <MoneyAmount amount={totalPrice} />
            </div>
            {orderError && <p className="form-error" role="alert">{orderError}</p>}
            <Link
              className={`buy-button${selectedCount === 0 ? " is-disabled" : ""}`}
              href="/checkout"
              aria-disabled={selectedCount === 0}
              onClick={(event) => {
                if (selectedCount === 0) {
                  event.preventDefault();
                  return;
                }
                try {
                  writePublicOrder({ quantities, total: totalPrice });
                  setOrderError("");
                } catch {
                  event.preventDefault();
                  setOrderError("Your ticket selection could not be saved. Please try again.");
                }
              }}
            >
              Continue to checkout
              <span aria-hidden="true">→</span>
            </Link>
            <p className="ticket-note" id="ticket-note">
              <TicketIcon />
              No account needed. Each ticket gets its own QR code by email.
            </p>
          </aside>
        </div>
      </main>
    </>
  );
}
