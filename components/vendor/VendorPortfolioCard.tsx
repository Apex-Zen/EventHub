"use client";

import type { VendorData } from "@/lib/server/dashboard-page";
import Link from "next/link";
import { useVendorPortfolio } from "@/app/vendor/portfolio/store";

// Dashboard rows may contain private object keys. Only the API supplies display URLs.
export default function VendorPortfolioCard({ photos: initialPhotos }: { photos: VendorData["portfolio"] }) {
  const { photos, loading, error } = useVendorPortfolio(4);
  const showLoading = loading && initialPhotos.length > 0;
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-fit">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-900 font-serif">Portfolio</h3>
        <Link href="/vendor/portfolio" className="text-xs text-teal-700 font-semibold hover:underline">
          Open gallery
        </Link>
      </div>

      {(showLoading || error) && <p role={error ? 'alert' : 'status'} className="text-sm text-gray-500">{error || 'Loading portfolio…'}</p>}
      <div className="grid grid-cols-4 gap-3">
        {!showLoading && !error && !photos.length && <p className="col-span-full text-sm text-gray-500">No photos yet.</p>}
        {photos.slice(0, 4).map((photo) => (
          <div key={photo.id} className="aspect-[4/3] rounded-lg overflow-hidden bg-gray-100">
            <img
              src={photo.url}
              alt={photo.alt}
              className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
            />
          </div>
        ))}
      </div>
    </div>
  );
}
