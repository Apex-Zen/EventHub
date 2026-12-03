import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EventHub | Vendor Payouts",
  description: "Review your vendor payouts, transfer status, and payout receipts.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
