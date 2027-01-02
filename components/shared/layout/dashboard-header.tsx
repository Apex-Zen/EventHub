"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ProfileAvatar from "@/components/client/profile/ProfileAvatar";

const paymentRoutes = new Set([
  "/card-payment",
  "/payment-progress",
]);

const navigationItems = [
  { label: "Home", href: "/client/dashboard" },
  { label: "My events", href: "/client/events" },
  { label: "Payments", href: "/payment-progress" },
  { label: "Receipts", href: "/receipts" },
  { label: "Refund status", href: "/refund-status" },
  { label: "Messages", href: "/client/messages" },
];

export function DashboardHeader() {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <header className="dashboard-header">
      <Link className="brand" href="/" aria-label="EventHub home">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 1 1 14 0Z" />
          <circle cx="12" cy="10" r="2.2" />
        </svg>
        <span>EventHub</span>
      </Link>
      <nav
        className={`dashboard-nav${isMenuOpen ? " is-open" : ""}`}
        id="main-navigation"
        aria-label="Main navigation"
      >
        {navigationItems.map((item) => {
          const isPaymentsItem = item.href === "/payment-progress";
          const isActive = isPaymentsItem
            ? paymentRoutes.has(pathname)
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              href={item.href}
              onClick={() => setIsMenuOpen(false)}
              className={isActive ? "active" : ""}
              aria-current={pathname === item.href ? "page" : undefined}
              key={item.label}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="dashboard-user">
        <Link
          href="/client/notifications"
          className="notification-icon"
          aria-label="Notifications"
          aria-current={pathname === "/client/notifications" ? "page" : undefined}
          onClick={() => setIsMenuOpen(false)}
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
            <path d="M10 21h4" />
          </svg>
          <b aria-hidden="true">3</b>
        </Link>
        <Link
          href="/client/profile"
          className="dashboard-profile-link"
          aria-label="Nadeesha P. profile"
          aria-current={pathname === "/client/profile" ? "page" : undefined}
          onClick={() => setIsMenuOpen(false)}
        >
          <ProfileAvatar
            alt=""
            className="user-avatar h-8 w-8"
            fallbackText="NP"
          />
          <span className="user-name">Nadeesha P.</span>
        </Link>
        <button
          type="button"
          className="dashboard-menu-toggle"
          aria-label={isMenuOpen ? "Close navigation" : "Open navigation"}
          aria-controls="main-navigation"
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            {isMenuOpen ? (
              <path d="m6 6 12 12M18 6 6 18" />
            ) : (
              <path d="M3 6h18M3 12h18M3 18h18" />
            )}
          </svg>
        </button>
      </div>
    </header>
  );
}
