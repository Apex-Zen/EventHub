import type { ReactNode } from "react";
import LandingContent from "@/components/auth-landing/landing/LandingContent";
import type { AccountRole, LandingAuthAction } from "@/components/auth-landing/landing/types";

type WelcomeRole = {
  role: AccountRole;
  label: string;
  title: string;
  description: string;
  buttonLabel: string;
  icon: ReactNode;
};

const welcomeRoles: WelcomeRole[] = [
  {
    role: "Client",
    label: "FOR CLIENTS",
    title: "I am planning an event",
    description: "Create a client account to get started with EventHub.",
    buttonLabel: "Sign up as a client",
    icon: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 19v-1.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V19M16 5.5a3 3 0 0 1 0 5.8M17 13h.5a4 4 0 0 1 4 4v2" />
      </>
    ),
  },
  {
    role: "Vendor",
    label: "FOR VENDORS",
    title: "I provide event services",
    description: "Create a vendor account with your contact details and service category.",
    buttonLabel: "Sign up as a vendor",
    icon: (
      <>
        <path d="M3 8.5 5.5 6h13L21 8.5V19H3zM3 10h18" />
        <circle cx="12" cy="14.5" r="2.5" />
      </>
    ),
  },
];

function WelcomeRoleCard({ role, onAuth }: { role: WelcomeRole; onAuth: LandingAuthAction }) {
  return (
    <div className="landing-role">
      <span className="landing-role-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          {role.icon}
        </svg>
      </span>
      <div>
        <span className="landing-role-label">{role.label}</span>
        <h3>{role.title}</h3>
        <p>{role.description}</p>
        <button className="landing-text-link" type="button" onClick={() => onAuth("signup", role.role)}>
          {role.buttonLabel}
        </button>
      </div>
    </div>
  );
}

type Props = {
  onAuth: LandingAuthAction;
};

export default function WelcomeSection({ onAuth }: Props) {
  return (
    <section className="landing-welcome" id="welcome">
      <LandingContent className="landing-welcome-inner">
        <div className="landing-welcome-copy">
          <p className="landing-eyebrow">A CLEARER START FOR YOUR EVENT</p>
          <h2>Welcome to EventHub</h2>
          <p className="landing-section-intro">
            Choose the account that matches what brings you here: planning an event or offering a service.
          </p>
          {welcomeRoles.map((role) => <WelcomeRoleCard key={role.role} role={role} onAuth={onAuth} />)}
        </div>
        <div className="landing-welcome-image" role="img" aria-label="Newlyweds celebrating beneath a floral wedding arch" />
      </LandingContent>
    </section>
  );
}
