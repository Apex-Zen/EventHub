'use client';

import React from 'react';
import Link from 'next/link';

import { portfolioStore } from '@/app/vendor/portfolio/store';

export default function VendorPortfolioCard() {
  const photos = portfolioStore.useValue();
  return (
    <div className="bg-white p-6 rounded-xl border border-gray-100 shadow-sm h-fit">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-bold text-gray-900 font-serif">Portfolio</h3>
        <Link href="/vendor/portfolio" className="text-xs text-teal-700 font-semibold hover:underline">
          Open gallery
        </Link>
      </div>

      <div className="grid grid-cols-4 gap-3">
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