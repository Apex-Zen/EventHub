import type { ReactNode } from "react";
import LandingContent from "@/components/auth-landing/landing/LandingContent";

const paymentStages = [
  {
    percentage: "20%",
    title: "Booking confirmed",
    description: "Planned release after the vendor accepts your package and payment processing is connected.",
    icon: "check",
  },
  {
    percentage: "50%",
    title: "Vendor arrives",
    description: "Planned release when the vendor checks in at the venue. Location check-in is not available yet.",
    icon: "location",
  },
  {
    percentage: "30%",
    title: "Event completed",
    description: "Planned release after the event is marked complete. Event management and payments are not active yet.",
    icon: "flag",
  },
] as const;

type PaymentStageIconName = (typeof paymentStages)[number]["icon"];
type PaymentStage = (typeof paymentStages)[number];

const paymentIconPaths: Record<PaymentStageIconName, ReactNode> = {
  check: <path d="m5 12 4 4L19 6" />,
  location: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
  flag: <><path d="M5 22V4m0 1c6-4 9 4 15 0v11c-6 4-9-4-15 0" /></>,
};

function PaymentStageIcon({ name }: { name: PaymentStageIconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paymentIconPaths[name]}
    </svg>
  );
}

function PaymentStageCard({ stage }: { stage: PaymentStage }) {
  return (
    <article className="landing-payment-card">
      <div className="landing-payment-top">
        <strong>{stage.percentage}</strong>
        <span><PaymentStageIcon name={stage.icon} /></span>
      </div>
      <h3>{stage.title}</h3>
      <p>{stage.description}</p>
    </article>
  );
}

export default function PaymentsSection() {
  return (
    <section className="landing-payments" id="payments">
      <LandingContent>
        <div className="landing-centered-heading">
          <h2>How payment works</h2>
          <p>A planned 20% / 50% / 30% release schedule.</p>
        </div>
        <div className="landing-payment-grid">
          {paymentStages.map((stage) => <PaymentStageCard key={stage.percentage} stage={stage} />)}
        </div>
      </LandingContent>
    </section>
  );
}
