import Link from "next/link";
import Brand from "@/components/auth-landing/Brand";
import type { LandingAuthAction } from "@/components/auth-landing/landing/types";

type Props = {
  onAuth: LandingAuthAction;
};

export default function LandingHero({ onAuth }: Props) {
  return (
    <section className="landing-hero" id="home">
      <header className="landing-header">
        <Brand variant="landing" />
        <nav className="landing-nav" aria-label="Main navigation">
          <Link href="#home">Home</Link>
          <Link href="#public-events">Public events</Link>
          <Link href="#payments">How payments work</Link>
          <Link href="#welcome">For vendors</Link>
        </nav>
        <div className="landing-actions">
          <button className="landing-login" onClick={() => onAuth("login")} type="button">Log in</button>
          <button className="landing-signup" onClick={() => onAuth("signup")} type="button">Sign up</button>
        </div>
      </header>

      <div className="landing-hero-copy">
        <p className="landing-kicker">WEDDINGS · BIRTHDAYS · FAMILY GATHERINGS · COMPANY EVENTS</p>
        <h1>Bring your event plans<br />together.</h1>
        <p className="landing-hero-description">
          EventHub is being built to help event hosts and local service providers connect. Create an account to get started.
        </p>
        <div className="landing-hero-actions">
          <button className="landing-signup" onClick={() => onAuth("signup", "Client")} type="button">Plan an event</button>
          <button className="landing-outline" onClick={() => onAuth("signup", "Vendor")} type="button">Offer your services</button>
        </div>
      </div>
      <a className="landing-scroll-cue" href="#welcome">Scroll to explore <span aria-hidden="true">↓</span></a>
    </section>
  );
}
