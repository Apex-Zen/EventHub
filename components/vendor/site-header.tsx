"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

function PinIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path
        d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [activeTab, setActiveTab] = useState<"events" | "payments" | null>(
    pathname === "/" ? "events" : null,
  );

  useEffect(() => {
    const updateActiveTab = () => {
      if (pathname !== "/") {
        setActiveTab(null);
      } else {
        setActiveTab(window.location.hash === "#ticket-note" ? "payments" : "events");
      }
    };

    updateActiveTab();
    window.addEventListener("hashchange", updateActiveTab);
    return () => window.removeEventListener("hashchange", updateActiveTab);
  }, [pathname]);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label="EventHub home">
          <span className="brand-mark">
            <PinIcon />
          </span>
          <span>EventHub</span>
        </Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link
            className={activeTab === "events" ? "active" : undefined}
            href="/#event"
            aria-current={activeTab === "events" ? "page" : undefined}
            onClick={() => setActiveTab("events")}
          >
            Public events
          </Link>
          <Link
            className={activeTab === "payments" ? "active" : undefined}
            href="/#ticket-note"
            aria-current={activeTab === "payments" ? "page" : undefined}
            onClick={() => setActiveTab("payments")}
          >
            How payments work
          </Link>
        </nav>
        <div className="header-actions">
          <span className="account-note">No account needed to buy tickets</span>
          <Link className="login-link" href="/#tickets">
            Log in
          </Link>
        </div>
      </div>
    </header>
  );
}
