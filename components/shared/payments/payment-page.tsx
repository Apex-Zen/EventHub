"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PaymentCheckout } from "./payment-checkout";
import type { PaymentSubmission } from "./payment-form";
import {
  checkoutKey,
  paymentRequest,
  useRecords,
  uuid,
  type Booking,
} from "@/services/paymentApi";
export function PaymentPage() {
  const router = useRouter(),
    q = useSearchParams();
  const { items, error, loading } = useRecords<Booking>("payments/events");
  const bookingId = q.get("bookingId"),
    eventId = q.get("eventId");
  const matches = items.filter((b) =>
    bookingId ? b.booking_id === bookingId : b.event_id === eventId,
  );
  const booking = matches.length === 1 ? matches[0] : undefined;
  const type = q.get("type") === "balance" ? "balance" : "deposit";
  const retry = q.get("retry");
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  if (!booking)
    return (
      <main className="payment-page">
        <section className="payment-card">
          <p role="status">
            {loading
              ? "Loading booking…"
              : error || "Select a booking on the Payments page."}
          </p>
          <button
            className="cancel-link"
            onClick={() => router.push("/payment-progress")}
          >
            Payments
          </button>
        </section>
      </main>
    );
  const id = booking.booking_id,
    amount = booking[type];
  async function submit(customer: PaymentSubmission) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const path = retry && uuid(retry) ? retry + "/retry" : type;
      const data = await paymentRequest<{
        url: string;
        fields: Record<string, string>;
      }>("payments/" + path, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": checkoutKey(id, path),
        },
        body: JSON.stringify(
          path === type ? { bookingId: id, ...customer } : customer,
        ),
      });
      if (
        data.url !== "https://sandbox.payhere.lk/pay/checkout" ||
        Number(data.fields.amount) !== amount ||
        data.fields.currency !== "LKR"
      )
        throw Error(
          "Checkout amount changed. Review your booking before continuing.",
        );
      const form = document.createElement("form");
      form.method = "POST";
      form.action = data.url;
      for (const [name, value] of Object.entries(data.fields)) {
        const field = document.createElement("input");
        field.type = "hidden";
        field.name = name;
        field.value = value;
        form.appendChild(field);
      }
      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      setBusy(false);
      setMessage(err instanceof Error ? err.message : "Checkout unavailable");
    }
  }
  return (
    <>
      {message && (
        <p role="alert" className="bg-red-50 p-3 text-center text-red-800">
          {message}
        </p>
      )}
      <PaymentCheckout
        amount={amount}
        isProcessing={busy}
        onCancel={() => router.push("/payment-progress?bookingId=" + id)}
        onSubmit={submit}
      />
    </>
  );
}
