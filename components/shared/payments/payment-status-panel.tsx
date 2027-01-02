export function PaymentStatusPanel({
  isProcessing,
}: {
  isProcessing: boolean;
}) {
  return (
    <aside className="processing-card" aria-live="polite">
      <p className="processing-label">
        {isProcessing ? "Secure payment" : "Payment status"}
      </p>
      <div
        className={`spinner${isProcessing ? " spinner-active" : ""}`}
        role="img"
        aria-label={isProcessing ? "Payment processing" : "Payment ready"}
      />
      <span className="pending-badge">
        {isProcessing ? "Checking" : "Ready"}
      </span>
      <h2>{isProcessing ? "Opening checkout" : "Ready to pay"}</h2>
      <p className="processing-copy">
        {isProcessing
          ? "Please wait while we open PayHere Sandbox."
          : "Enter your billing details here. Enter test card details only on PayHere Sandbox."}
      </p>
    </aside>
  );
}
