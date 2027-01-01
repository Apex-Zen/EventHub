'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  PackageVendorsTable,
  PackageSummaryCard,
  PackageVendor,
} from '@/components/client/events/package';
import BookingStepper from '@/components/client/events/BookingStepper';

function parsePositiveNumber(value: string | null, fallback: number): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePositiveInteger(value: string | null, fallback: number): number {
  const parsed = parsePositiveNumber(value, fallback);
  return Number.isInteger(parsed) ? parsed : fallback;
}

function BuildPackagePageContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const eventId = (params?.eventId as string) || '1';

  const guestCount = parsePositiveInteger(searchParams.get('guests'), 250);
  const budget = parsePositiveNumber(searchParams.get('budget'), 1500000);
  const eventType = searchParams.get('eventType') || 'wedding';
  const date = searchParams.get('date') || '2026-12-12';
  const timeSlot = searchParams.get('timeSlot') || 'Night';
  const district = searchParams.get('district') || 'Colombo';
  const selectedVendorIds = searchParams.get('vendors') ?? '';
  const eventDate = new Date(`${date}T00:00:00`);
  const formattedDate = Number.isNaN(eventDate.getTime())
    ? date
    : eventDate.toLocaleDateString('en-US', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

  const [vendors, setVendors] = useState<PackageVendor[]>([]);
  const [isLoadingVendors, setIsLoadingVendors] = useState(true);
  const [vendorsError, setVendorsError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadSelectedVendors() {
      setIsLoadingVendors(true);
      setVendorsError(null);
      setVendors([]);
      try {
        const selectedIds = [...new Set(selectedVendorIds.split(',').map((id) => id.trim()).filter(Boolean))];
        if (selectedIds.length === 0) {
          setVendors([]);
          return;
        }
        const apiParams = new URLSearchParams({ district, date, budget: String(budget) });
        const response = await fetch(`/api/client/vendors?${apiParams.toString()}`, {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        const result = await response.json();
        if (!response.ok || !result?.success || !Array.isArray(result.data?.vendors)) {
          throw new Error(result?.error?.message ?? 'Could not load selected vendors.');
        }

        const selected = result.data.vendors.filter(
          (vendor: { vendor_id: string }) => selectedIds.includes(vendor.vendor_id),
        );
        if (selected.length !== selectedIds.length) {
          throw new Error('One or more selected vendors are no longer available. Return to vendor selection.');
        }

        const mapped: PackageVendor[] = selected.map(
          (vendor: {
            vendor_id: string;
            business_name: string;
            service_categories?: { category_name?: string } | Array<{ category_name?: string }> | null;
            vendor_services?: Array<{
              service_id: string;
              service_name: string;
              base_price: number;
              is_active: boolean;
            }>;
          }) => {
            const categoryRef = vendor.service_categories;
            const category = Array.isArray(categoryRef)
              ? categoryRef[0]?.category_name ?? 'Other'
              : categoryRef?.category_name ?? 'Other';
            const services = (vendor.vendor_services ?? [])
              .filter((service) => service.is_active)
              .map((service) => ({
                id: service.service_id,
                name: service.service_name,
                basePrice: Number(service.base_price),
              }))
              .filter((service) => Number.isFinite(service.basePrice) && service.basePrice >= 0);
            if (services.length === 0) {
              throw new Error(`${vendor.business_name} has no active services available.`);
            }
            return {
              id: vendor.vendor_id,
              name: vendor.business_name,
              category,
              image: '/vendor-images/placeholder.jpg',
              serviceId: services[0].id,
              services,
              quantityDisplay: '1',
              price: services[0].basePrice,
            };
          },
        );
        if (cancelled) return;
        setVendors(mapped);
      } catch (loadError) {
        if (cancelled) return;
        setVendorsError(
          loadError instanceof Error ? loadError.message : 'Could not load selected vendors.',
        );
      } finally {
        if (!cancelled) setIsLoadingVendors(false);
      }
    }

    void loadSelectedVendors();
    return () => {
      cancelled = true;
    };
  }, [budget, date, district, selectedVendorIds]);

  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [eventSummary, setEventSummary] = useState<{
    event_name: string;
    event_type: string;
    event_date: string;
    district: string | null;
    expected_attendees: number | null;
    total_budget: number | null;
  } | null>(null);

  useEffect(() => {
    if (!eventId || eventId === '1') return;
    let cancelled = false;
    fetch(`/api/client/events/${encodeURIComponent(eventId)}`)
      .then(async (res) => {
        if (!res.ok) return;
        const result = await res.json();
        if (!cancelled && result?.success && result.data?.event) {
          setEventSummary(result.data.event);
        }
      })
      .catch(() => {
        // Keep URL searchParam fallback when event cannot be fetched.
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const handleRemove = (id: string) => {
    setVendors((prev) => prev.filter((v) => v.id !== id));
  };

  const handleServiceChange = (id: string, serviceId: string) => {
    setVendors((prev) =>
      prev.map((vendor) => {
        if (vendor.id !== id) return vendor;
        const selectedService = vendor.services.find((service) => service.id === serviceId);
        return selectedService
          ? { ...vendor, serviceId, price: selectedService.basePrice }
          : vendor;
      }),
    );
  };

  const total = vendors.reduce((sum, v) => sum + v.price, 0);

  // When returning to vendors, pass the currently remaining vendor IDs
  const getBackToVendorsHref = () => {
    const currentParams = new URLSearchParams(searchParams.toString());
    const remainingIds = vendors.map((v) => v.id);
    if (remainingIds.length > 0) {
      currentParams.set('vendors', remainingIds.join(','));
    } else {
      currentParams.set('vendors', '');
    }
    const query = currentParams.toString();
    return `/client/events/${encodeURIComponent(eventId)}/vendors${query ? `?${query}` : ''}`;
  };

  const handleStepClick = (stepNumber: number) => {
    if (stepNumber === 1) {
      const currentParams = new URLSearchParams(searchParams.toString());
      currentParams.set('eventId', eventId);
      router.push(`/client/events/create?${currentParams.toString()}`);
    } else if (stepNumber === 2) {
      router.push(getBackToVendorsHref());
    }
  };

  const handleSendPackageRequest = async () => {
    setIsSending(true);
    setSubmitError(null);
    try {
      const response = await fetch('/api/client/package-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          message,
          items: vendors.map((v) => ({
            vendorId: v.id,
            serviceId: v.serviceId,
            agreedPrice: v.price,
            quantity: 1,
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result?.success) {
        setSubmitError(
          result?.error?.message ?? 'Could not send package request. Please sign in and try again.'
        );
        return;
      }
      const currentParams = new URLSearchParams(searchParams.toString());
      const remainingIds = vendors.map((v) => v.id);
      currentParams.set('vendors', remainingIds.join(','));
      const query = currentParams.toString();
      router.push(`/client/events/${encodeURIComponent(eventId)}/waiting${query ? `?${query}` : ''}`);
    } catch {
      setSubmitError('Network error while sending package request.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header section */}
      <div className="mb-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[var(--color-ink)] leading-tight">
          Build your package
        </h1>
        <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-1 font-normal">
          {[
            eventSummary?.event_name ?? eventType,
            eventSummary?.event_date
              ? new Date(`${eventSummary.event_date}T00:00:00`).toLocaleDateString('en-US', {
                  weekday: 'short',
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : formattedDate,
            timeSlot,
            eventSummary?.district ?? district,
            `${eventSummary?.expected_attendees ?? guestCount} guests`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>

        {/* Stepper Progress */}
        <BookingStepper
          currentStep={3}
          onStepClick={handleStepClick}
          className="pt-4"
        />
      </div>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Vendors in this package */}
        <div className="lg:col-span-8">
          <PackageVendorsTable
            vendors={vendors}
            onRemoveVendor={handleRemove}
            onServiceChange={handleServiceChange}
            onAddAnotherVendor={() => router.push(getBackToVendorsHref())}
            message={message}
            onMessageChange={setMessage}
          />
        </div>

        {/* Right Column: Summary Card */}
        <div className="lg:col-span-4">
          <PackageSummaryCard
            vendorCount={vendors.length}
            total={total}
            budget={eventSummary?.total_budget ?? budget}
            onSendPackageRequest={handleSendPackageRequest}
            isSubmitting={isSending || isLoadingVendors}
            errorMessage={submitError ?? vendorsError}
          />
        </div>
      </div>
    </div>
  );
}

export default function BuildPackagePage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 md:p-8 max-w-7xl mx-auto text-sm text-[var(--ink-muted)]">
          Loading package...
        </div>
      }
    >
      <BuildPackagePageContent />
    </Suspense>
  );
}
