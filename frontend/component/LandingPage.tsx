"use client";

import EventsSection from "./landing/EventsSection";
import LandingFooter from "./landing/LandingFooter";
import LandingHero from "./landing/LandingHero";
import PaymentsSection from "./landing/PaymentsSection";
import VendorsSection from "./landing/VendorsSection";
import WelcomeSection from "./landing/WelcomeSection";
import type { LandingAuthAction } from "./landing/types";

type Props = {
  onAuth: LandingAuthAction;
};

export default function LandingPage({ onAuth }: Props) {
  return (
    <main className="landing-page">
      <LandingHero onAuth={onAuth} />
      <WelcomeSection onAuth={onAuth} />
      <VendorsSection />
      <EventsSection />
      <PaymentsSection />
      <LandingFooter />
    </main>
  );
}
