import type { ReactNode } from "react";
import LandingContent from "@/components/auth-landing/landing/LandingContent";

const vendorCategories = [
  { icon: "camera", title: "Photography", price: "From LKR 45,000 a session" },
  { icon: "fork", title: "Catering", price: "From LKR 2,400 per guest" },
  { icon: "flower", title: "Decoration", price: "From LKR 60,000 a hall" },
  { icon: "music", title: "Sound and lighting", price: "From LKR 35,000 a night" },
  { icon: "cake", title: "Cakes", price: "From LKR 18,000 a tier set" },
  { icon: "car", title: "Wedding cars", price: "From LKR 25,000 a day" },
] as const;

type VendorIconName = (typeof vendorCategories)[number]["icon"];
type Vendor = (typeof vendorCategories)[number];

const vendorIconPaths: Record<VendorIconName, ReactNode> = {
  camera: <><path d="M4 8.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 10v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5Z" /><circle cx="12" cy="13.5" r="3.5" /></>,
  fork: <><path d="M6 3v6M10 3v6M6 6h4M8 9v12M16 3v18M16 3c3 2 3 6 0 8" /></>,
  flower: <><circle cx="12" cy="12" r="2" /><circle cx="12" cy="5.5" r="3" /><circle cx="18" cy="9" r="3" /><circle cx="18" cy="16" r="3" /><circle cx="12" cy="19" r="3" /><circle cx="6" cy="16" r="3" /><circle cx="6" cy="9" r="3" /></>,
  music: <><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>,
  cake: <><path d="M3 11h18v9H3zM3 15h18M7 11V8M12 11V8M17 11V8M5 6h14" /><path d="M12 3c-2 2 2 2 0 5" /></>,
  car: <><path d="m4 11 2-5h12l2 5 2 2v5h-2M4 18H2v-5l2-2Z" /><path d="M4 11h16M6 18h12" /><circle cx="6" cy="17" r="2" /><circle cx="18" cy="17" r="2" /></>,
};

function VendorIcon({ name }: { name: VendorIconName }) {
  return (
    <svg aria-hidden="true" className="vendor-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {vendorIconPaths[name]}
    </svg>
  );
}

function VendorCard({ vendor }: { vendor: Vendor }) {
  return (
    <article className="landing-vendor-card">
      <VendorIcon name={vendor.icon} />
      <h3>{vendor.title}</h3>
      <p>{vendor.price}</p>
    </article>
  );
}

export default function VendorsSection() {
  return (
    <section className="landing-vendors" id="services">
      <LandingContent>
        <div className="landing-centered-heading">
          <h2>Vendors you can book</h2>
          <p>Explore popular services and starting prices for your next event.</p>
        </div>
        <div className="landing-vendor-grid">
          {vendorCategories.map((vendor) => <VendorCard key={vendor.title} vendor={vendor} />)}
        </div>
      </LandingContent>
    </section>
  );
}
