"use client";
import { formatLkr } from "@/lib/payment-data";
import { TextField } from "@/components/shared/ui/text-field";
export type PaymentSubmission = {
  phone: string;
  address: string;
  city: string;
};
export function PaymentForm({
  amount,
  isProcessing,
  onCancel,
  onSubmit,
}: {
  amount: number;
  isProcessing: boolean;
  onCancel: () => void;
  onSubmit: (payment: PaymentSubmission) => void;
}) {
  return (
    <section className="payment-card" aria-labelledby="payment-title">
      <div className="payment-heading">
        <h1 id="payment-title">Pay by card</h1>
        <svg
          className="lock-icon"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <rect x="4.5" y="10" width="15" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      </div>

      <p className="payment-intro">
        Secured by the payment gateway&nbsp; · &nbsp;EventHub never stores card
        numbers or CVV
      </p>

      <div className="merchant-summary">
        <div>
          <span>Merchant</span>
          <strong>EventHub (Pvt) Ltd</strong>
        </div>
        <div>
          <span>Amount</span>
          <strong className="amount">{formatLkr(amount)}</strong>
        </div>
      </div>

      <form
        className="payment-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          onSubmit({
            phone: String(form.get("phone")),
            address: String(form.get("address")),
            city: String(form.get("city")),
          });
        }}
      >
        <TextField
          label="Billing address"
          name="address"
          autoComplete="street-address"
          maxLength={150}
          required
          readOnly={isProcessing}
        />
        <div className="field-row">
          <TextField
            label="City"
            name="city"
            autoComplete="address-level2"
            required
            maxLength={150}
            readOnly={isProcessing}
          />
          <TextField
            label="Phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            minLength={7}
            maxLength={25}
            required
            readOnly={isProcessing}
          />
        </div>
        <button className="pay-button" disabled={isProcessing}>
          {isProcessing
            ? "Opening PayHere…"
            : "Continue to PayHere · " + formatLkr(amount)}
        </button>
      </form>
      <button
        className="cancel-link"
        type="button"
        disabled={isProcessing}
        onClick={onCancel}
      >
        Go back to EventHub
      </button>
    </section>
  );
}
