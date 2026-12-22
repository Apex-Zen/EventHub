"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const paymentSections = [
  { label: "Payments", href: "/payment-progress" },
  { label: "Receipts", href: "/receipts" },
  { label: "Refund status", href: "/refund-status" },
];

export function PaymentSectionNav() {
  const pathname = usePathname();

  return (
    <nav className="payment-section-nav" aria-label="Payment sections">
      {paymentSections.map((section) => {
        const isActive = pathname === section.href;
        return (
          <Link
            href={section.href}
            className={isActive ? "active" : ""}
            aria-current={isActive ? "page" : undefined}
            key={section.href}
          >
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
