'use client';

import { useEffect, useState } from 'react';
import type { VendorReviewData } from '@/app/api/vendor/reviews/validation';
import { profileStore, useVendorProfile } from '../profile/store';
import ReviewCards from './review-cards';

function Feedback({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="text-sm text-ink-600">
      {error} <button type="button" className="ml-2 text-green-600 hover:underline" onClick={profileStore.load}>Retry</button>
    </p>
  ) : <p role="status" className="text-sm text-ink-600">Loading reviews…</p>;
}

function SessionReviews({ vendorId }: { vendorId: string }) {
  const [reviews, setReviews] = useState<VendorReviewData>();
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch('/api/vendor/reviews', {
          signal, credentials: 'same-origin', cache: 'no-store',
          headers: { 'X-Expected-Vendor-Id': vendorId },
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!result.success || !result.data) throw new Error();
        if (!signal.aborted) setReviews(result.data);
      } catch {
        if (!signal.aborted) setError('Could not load reviews.');
      }
    }
    void load();
    return () => controller.abort();
  }, [vendorId]);

  return reviews ? <ReviewCards data={reviews} /> : <Feedback error={error} />;
}

export default function VendorReviews() {
  const { session, profile, error } = useVendorProfile();
  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">

      {/* Top Header Section */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Reviews</h1>
        <p className="text-sm text-ink-600">Your public score is what clients see on your profile and in matching.</p>
      </div>

      {profile
        ? <SessionReviews key={session + ':' + profile.vendorId} vendorId={profile.vendorId} />
        : <Feedback error={error} />}
    </div>
  );
}
