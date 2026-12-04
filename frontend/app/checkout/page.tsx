"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { MoneyAmount } from "../components/money-amount";
import { SiteHeader } from "../components/site-header";
import {
  calculateTicketTotal,
  countTickets,
  createPaidOrder,
  emptyTicketQuantities,
  EVENT_DETAILS,
  TICKET_TIERS,
  usePublicOrder,
  writePublicOrder,
  type AttendeeDetails,
} from "../lib/public-ticketing";

const EMPTY_ATTENDEE: AttendeeDetails = {
  firstName: "",
  lastName: "",
  email: "",
  mobile: "",
};

export default function CheckoutPage() {
  const router = useRouter();
  const [demoFailure, setDemoFailure] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);
  const [formError, setFormError] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const { isLoaded, order } = usePublicOrder();
  const quantities = order?.quantities ?? emptyTicketQuantities();
  const attendee = order?.attendee ?? EMPTY_ATTENDEE;

  const selectedCount = countTickets(quantities);
  const total = calculateTicketTotal(quantities);

  function updateAttendee(field: keyof AttendeeDetails, value: string) {
    const updated = { ...attendee, [field]: value };
    setFormError("");
    try {
      writePublicOrder({ quantities, total, attendee: updated });
    } catch {
      setFormError("Your details could not be saved in this browser. Please try again.");
    }
  }

  function handlePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demoFailure) {
      setPaymentFailed(true);
      return;
    }

    completePayment();
  }

  function completePayment() {
    try {
      const completedOrder = createPaidOrder(quantities, attendee);
      writePublicOrder(completedOrder);
      router.push("/tickets");
    } catch {
      setFormError("We couldn't save this demo order. Please try again.");
    }
  }

  function retryPayment() {
    if (!formRef.current?.reportValidity()) return;
    setPaymentFailed(false);
    setDemoFailure(false);
    setFormError("");
    completePayment();
  }

  if (!isLoaded) {
    return (
      <>
        <SiteHeader />
        <main className="flow-shell">
          <p className="flow-loading">Loading your order…</p>
        </main>
      </>
    );
  }

  if (selectedCount === 0) {
    return (
      <>
        <SiteHeader />
        <main className="flow-shell empty-order">
          <h1>No tickets selected</h1>
          <p>Choose your tickets on the event page to continue to checkout.</p>
          <Link className="flow-back-link" href="/#tickets">Return to tickets</Link>
        </main>
      </>
    );
  }

  return (
    <>
      <SiteHeader />
      <main className="flow-shell checkout-shell">
        <Link className="flow-back-link" href="/#event">
          <span aria-hidden="true">←</span> {EVENT_DETAILS.title}
        </Link>
        <h1 className="flow-title">Checkout</h1>

        <div className="checkout-grid checkout-layout">
          <section className="content-card details-card" aria-labelledby="details-title">
            <h2 id="details-title">Your details</h2>
            <form ref={formRef} id="checkout-form" className="attendee-form" onSubmit={handlePayment}>
              <div className="form-field-row">
                <label className="form-field">
                  <span>First name</span>
                  <input
                    autoComplete="given-name"
                    name="firstName"
                    required
                    value={attendee.firstName}
                    onChange={(event) => updateAttendee("firstName", event.target.value)}
                  />
                </label>
                <label className="form-field">
                  <span>Last name</span>
                  <input
                    autoComplete="family-name"
                    name="lastName"
                    required
                    value={attendee.lastName}
                    onChange={(event) => updateAttendee("lastName", event.target.value)}
                  />
                </label>
              </div>
              <label className="form-field">
                <span>Email</span>
                <input
                  autoComplete="email"
                  name="email"
                  type="email"
                  required
                  value={attendee.email}
                  onChange={(event) => updateAttendee("email", event.target.value)}
                />
                <small>Tickets and QR codes are sent here.</small>
              </label>
              <label className="form-field">
                <span>Mobile number</span>
                <input
                  autoComplete="tel"
                  name="mobile"
                  type="tel"
                  inputMode="tel"
                  pattern="[+0-9() -]{7,20}"
                  title="Enter a valid phone number"
                  required
                  value={attendee.mobile}
                  onChange={(event) => updateAttendee("mobile", event.target.value)}
                />
              </label>
              <div className="security-callout">
                <svg
                  className="callout-lock checkout-icon"
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  width="20"
                  height="20"
                  fill="none"
                >
                  <rect x="5" y="10" width="14" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                <p>
                  No account needed. Payment happens on the card gateway page. EventHub does not
                  store card numbers or CVV.
                </p>
              </div>
              {formError && <p className="form-error" role="alert">{formError}</p>}
            </form>
          </section>

          <aside className="content-card order-card" aria-labelledby="order-title">
            <h2 id="order-title">Order</h2>
            <div className="order-event">
              <Image
                src={EVENT_DETAILS.image}
                alt=""
                width={92}
                height={72}
                className="order-event-image"
              />
              <div>
                <h3>{EVENT_DETAILS.title}</h3>
                <p>{EVENT_DETAILS.shortDate} · 7.00 pm</p>
              </div>
            </div>
            <div className="order-lines">
              {TICKET_TIERS.filter((tier) => quantities[tier.id] > 0).map((tier) => (
                <div className="order-line" key={tier.id}>
                  <span>{tier.shortName} × {quantities[tier.id]}</span>
                  <MoneyAmount amount={tier.price * quantities[tier.id]} />
                </div>
              ))}
            </div>
            <div className="order-total">
              <span>Total</span>
              <MoneyAmount amount={total} />
            </div>
            <div className="hold-notice">
              <svg
                className="checkout-icon hold-notice-icon"
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
              >
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
                <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <p>Tickets are held for 10 minutes while you pay.</p>
            </div>
            {paymentFailed && (
              <div className="payment-alert" role="alert">
                <div>
                  <strong>Payment didn’t go through</strong>
                  <p>Your tickets are still selected. Please retry the card payment.</p>
                </div>
                <button
                  className="retry-button"
                  type="button"
                  onClick={retryPayment}
                >
                  Retry payment
                </button>
              </div>
            )}
            <button
              className="checkout-pay-button desktop-pay-button"
              type="submit"
              form="checkout-form"
            >
              <span>Pay</span>
              <MoneyAmount amount={total} />
              <span>by card</span>
            </button>
            <p className="demo-caption">Frontend demo only — no real card payment is processed.</p>
            <button
              className="demo-failure-toggle"
              type="button"
              aria-pressed={demoFailure}
              onClick={() => {
                const enabled = !demoFailure;
                setDemoFailure(enabled);
                setPaymentFailed(enabled);
              }}
            >
              {demoFailure ? "Demo: turn off payment failure" : "Demo: payment fails"}
            </button>
          </aside>
        </div>
      </main>
    </>
  );
}
