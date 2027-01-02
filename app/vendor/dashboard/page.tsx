import { vendorDashboard } from "@/lib/server/dashboard-page";
import React from 'react';
import VendorStatCards from '@/components/vendor/VendorStatCards';
import VendorPackageRequest from '@/components/vendor/VendorPackageRequest';
import VendorProfileCard from '@/components/vendor/VendorProfileCard';
import VendorServicesCard from '@/components/vendor/VendorServicesCard';
import VendorReviewsCard from '@/components/vendor/VendorReviewsCard';
import VendorPortfolioCard from '@/components/vendor/VendorPortfolioCard';
import VendorDiaryCard from '@/components/vendor/VendorDiaryCard';

export default async function DashboardPage() {
  const {dashboard, score, month, today, photo, request} = await vendorDashboard();
  // Pass only the display fields to the client-side stores.
  const { vendor_id, business_name, category, district, verification_status } = dashboard.profile;
  const profile = { vendor_id, business_name, category, district, verification_status };
  const services = dashboard.services.filter(row => row.is_active).map(row => ({
    id: row.service_id, name: row.service_name, duration: row.duration ?? "",
    price: row.base_price.toLocaleString("en-LK", { maximumFractionDigits: 2 }),
  }));
  const hour = Number(new Date().toLocaleString("en-GB",{timeZone:"Asia/Colombo",hour:"2-digit",hourCycle:"h23"}));
  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* Header Section */}
      <div>
        <h1 className="text-3xl font-bold font-serif text-gray-900">Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, {dashboard.userName}</h1>
        <p className="text-sm text-gray-500 mt-1">{new Date(today).toLocaleDateString("en-GB",{dateStyle:"full",timeZone:"UTC"})}</p>
      </div>

      {/* Top Stat Cards Row */}
      <VendorStatCards data={dashboard} month={month} />

      {/* Row 1: Package Request & Profile Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2">
          <VendorPackageRequest request={request} count={dashboard.pendingRequests} />
        </div>
        <div className="lg:col-span-1">
          <VendorProfileCard profile={profile} photoUrl={photo} score={score} />
        </div>
      </div>

      {/* Row 2: Services & Reviews */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2">
          <VendorServicesCard initial={services} />
        </div>
        <div className="lg:col-span-1">
          <VendorReviewsCard reviews={dashboard.reviews} score={score} />
        </div>
      </div>

      {/* Row 3: Portfolio & Diary (Calendar) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2">
          <VendorPortfolioCard photos={dashboard.portfolio} />
        </div>
        <div className="lg:col-span-1">
          <VendorDiaryCard month={month} data={dashboard} />
        </div>
      </div>
    </div>
  );
}
