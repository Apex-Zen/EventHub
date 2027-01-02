import { PaymentForm, type PaymentSubmission } from "@/components/shared/payments/payment-form";
import { PaymentStatusPanel } from "@/components/shared/payments/payment-status-panel";
import { PaymentSecurityHeader } from "@/components/shared/payments/payment-security-header";

type PaymentCheckoutProps = {
  amount: number;
  isProcessing: boolean;
  onCancel: () => void;
  onSubmit: (payment: PaymentSubmission) => void;
};

export function PaymentCheckout({
  amount,
  isProcessing,
  onCancel,
  onSubmit,
}: PaymentCheckoutProps) {
  return (
    <>
      <PaymentSecurityHeader />
      <main className="payment-page">
        <div className="payment-layout">
          <PaymentForm
            amount={amount}
            isProcessing={isProcessing}
            onCancel={onCancel}
            onSubmit={onSubmit}
          />
          <PaymentStatusPanel isProcessing={isProcessing} />
        </div>
      </main>
    </>
  );
}
