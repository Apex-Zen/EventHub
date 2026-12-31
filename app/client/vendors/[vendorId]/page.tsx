'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';

interface VendorDetailData {
  vendor: {
    vendor_id: string;
    business_name: string;
    description: string | null;
    district: string | null;
    verification_status: string;
    category_name: string;
    owner_name: string | null;
    profile_image: string | null;
    created_at: string;
  };
  services: Array<{
    service_id: string;
    service_name: string;
    description: string | null;
    base_price: number;
    is_active: boolean;
  }>;
  portfolio: Array<{
    portfolio_id: string;
    image_url: string;
    description: string | null;
  }>;
  reviews: {
    averageRating: number;
    reviewCount: number;
    items: Array<{
      review_id: string;
      rating: number;
      comment: string | null;
      created_at: string;
      reviewer_name: string;
    }>;
  };
}

function VendorProfileContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const vendorId = String(params?.vendorId ?? '');
  const eventId = searchParams.get('eventId') || '1';

  const [data, setData] = useState<VendorDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!vendorId) return;
    let cancelled = false;
    setIsLoading(true);
    setErrorMessage(null);

    fetch(`/api/client/vendors/${encodeURIComponent(vendorId)}`)
      .then(async (res) => {
        const result = await res.json().catch(() => null);
        if (!res.ok || !result?.success) {
          throw new Error(
            result?.error?.message ?? 'Could not load vendor profile.',
          );
        }
        if (!cancelled) {
          setData(result.data as VendorDetailData);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error ? err.message : 'Network error loading vendor.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [vendorId]);

  const backHref = `/client/events/${encodeURIComponent(eventId)}/vendors`;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-[var(--ink-muted)] sm:px-6 lg:px-8">
        Loading vendor profile…
      </div>
    );
  }

  if (errorMessage || !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {errorMessage ?? 'Vendor not found.'}
        </div>
        <Link
          href={backHref}
          className="mt-4 inline-block text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          ← Back to vendors
        </Link>
      </div>
    );
  }

  const { vendor, services, portfolio, reviews } = data;
  const initials = vendor.business_name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'V';

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <Link
          href={backHref}
          className="text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          ← Back to vendors
        </Link>
      </div>

      {/* Vendor Header */}
      <header className="flex flex-col gap-5 rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-5">
          {vendor.profile_image ? (
            <img
              src={vendor.profile_image}
              alt={vendor.business_name}
              className="h-20 w-20 rounded-full object-cover bg-gray-100"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-tint)] font-serif text-2xl font-bold text-[var(--color-primary)]">
              {initials}
            </div>
          )}
          <div>
            <h1 className="font-serif text-3xl font-bold text-[var(--color-ink)]">
              {vendor.business_name}
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {[vendor.category_name, vendor.district, vendor.owner_name]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
              <span className="rounded-full bg-[var(--color-primary-tint)] px-2.5 py-0.5 font-medium capitalize text-[var(--color-primary)]">
                {vendor.verification_status.replaceAll('_', ' ')}
              </span>
              <span className="text-[var(--ink-muted)]">
                {reviews.reviewCount > 0
                  ? `${reviews.averageRating} ★ (${reviews.reviewCount} ${
                      reviews.reviewCount === 1 ? 'review' : 'reviews'
                    })`
                  : 'No reviews yet'}
              </span>
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          {/* About */}
          <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
            <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
              About
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-muted)]">
              {vendor.description?.trim() || 'No description provided yet.'}
            </p>
          </section>

          {/* Services */}
          <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
            <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
              Services
            </h2>
            {services.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ink-muted)]">
                No active services listed yet.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-gray-100">
                {services.map((service) => (
                  <div
                    key={service.service_id}
                    className="flex items-start justify-between gap-4 py-4"
                  >
                    <div>
                      <h3 className="text-sm font-semibold text-[var(--color-ink)]">
                        {service.service_name}
                      </h3>
                      {service.description && (
                        <p className="mt-1 text-xs text-[var(--ink-muted)]">
                          {service.description}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-[var(--color-ink)]">
                      LKR {Number(service.base_price).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Portfolio */}
          <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
            <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
              Portfolio
            </h2>
            {portfolio.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--ink-muted)]">
                No portfolio images uploaded yet.
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {portfolio.map((item) => (
                  <figure
                    key={item.portfolio_id}
                    className="overflow-hidden rounded-lg border border-gray-100 bg-gray-50"
                  >
                    <img
                      src={item.image_url}
                      alt={item.description || vendor.business_name}
                      className="h-48 w-full object-cover"
                    />
                    {item.description && (
                      <figcaption className="px-3 py-2 text-xs text-[var(--ink-muted)]">
                        {item.description}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Reviews Sidebar */}
        <aside className="lg:col-span-4">
          <section className="rounded-xl border border-gray-200/80 bg-white p-6 shadow-xs">
            <h2 className="font-serif text-2xl font-bold text-[var(--color-ink)]">
              Ratings & Reviews
            </h2>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              {reviews.reviewCount > 0
                ? `${reviews.averageRating} out of 5 · ${reviews.reviewCount} ${
                    reviews.reviewCount === 1 ? 'review' : 'reviews'
                  }`
                : 'No reviews yet'}
            </p>
            {reviews.items.length > 0 && (
              <div className="mt-4 divide-y divide-gray-100">
                {reviews.items.map((review) => (
                  <div key={review.review_id} className="py-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--color-ink)]">
                        {review.reviewer_name}
                      </span>
                      <span className="text-[var(--color-primary)]">
                        {review.rating} ★
                      </span>
                    </div>
                    {review.comment && (
                      <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
                        {review.comment}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-gray-400">
                      {new Date(review.created_at).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

export default function VendorProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-[var(--ink-muted)] sm:px-6 lg:px-8">
          Loading vendor profile…
        </div>
      }
    >
      <VendorProfileContent />
    </Suspense>
  );
}
