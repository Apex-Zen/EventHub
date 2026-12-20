"use client";

import EventsSection from "@/components/auth-landing/landing/EventsSection";
import LandingFooter from "@/components/auth-landing/landing/LandingFooter";
import LandingHero from "@/components/auth-landing/landing/LandingHero";
import PaymentsSection from "@/components/auth-landing/landing/PaymentsSection";
import VendorsSection from "@/components/auth-landing/landing/VendorsSection";
import WelcomeSection from "@/components/auth-landing/landing/WelcomeSection";
import type { LandingAuthAction } from "@/components/auth-landing/landing/types";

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
