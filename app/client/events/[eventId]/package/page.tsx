'use client';

import React, { Suspense, useState, useEffect, useRef } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  PackageVendorsTable,
  PackageSummaryCard,
  PackageVendor,
} from '@/components/client/events/package';
import BookingStepper from '@/components/client/events/BookingStepper';

// Default service options & initial services by category
const CATEGORY_SERVICES: Record<string, { defaultService: string; options: string[] }> = {
  photography: {
    defaultService: 'Full-day coverage',
    options: ['Full-day coverage', 'Half-day coverage', 'Engagement only'],
  },
  catering: {
    defaultService: 'Buffet, 3,200 / guest',
    options: ['Buffet, 3,200 / guest', 'Set menu, 4,000 / guest', 'Cocktail style, 2,800 / guest'],
  },
  decoration: {
    defaultService: 'Hall and poruwa',
    options: ['Hall and poruwa', 'Poruwa only', 'Complete theme styling'],
  },
};

function getServiceConfig(category: string) {
  const key = category.toLowerCase();
  return (
    CATEGORY_SERVICES[key] || {
      defaultService: 'Standard package',
      options: ['Standard package', 'Premium package', 'Custom package'],
    }
  );
}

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
  const [vendorServicePrices, setVendorServicePrices] = useState<
    Record<string, Record<string, number>>
  >({});
  const removedVendorIds = useRef(new Set<string>());

  useEffect(() => {
    const vendorParam = searchParams.get('vendors') ?? '';
    const selectedIds = vendorParam
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);

    if (selectedIds.length === 0) {
      setVendors([]);
      return;
    }

    let cancelled = false;
    const selectedSet = new Set(selectedIds);

    fetch('/api/client/vendors?limit=100')
      .then(async (res) => {
        if (!res.ok) return;
        const result = await res.json();
        if (cancelled || !result?.success) return;
        const rows = Array.isArray(result.data?.vendors) ? result.data.vendors : [];
        const priceMap: Record<string, Record<string, number>> = {};

        const mapped: PackageVendor[] = rows
          .filter((row: { vendor_id: string }) => selectedSet.has(row.vendor_id))
          .filter((row: { vendor_id: string }) => !removedVendorIds.current.has(row.vendor_id))
          .map(
            (row: {
              vendor_id: string;
              business_name: string;
              service_categories?:
                | { category_name?: string }
                | Array<{ category_name?: string }>
                | null;
              vendor_services?: Array<{
                service_name?: string;
                base_price?: number;
                is_active?: boolean;
              }>;
            }) => {
              const catRef = row.service_categories;
              const categoryName = Array.isArray(catRef)
                ? catRef[0]?.category_name ?? 'Other'
                : catRef?.category_name ?? 'Other';

              const activeServices = (row.vendor_services ?? []).filter(
                (s) => s.is_active !== false && s.service_name,
              );
              const serviceConfig = getServiceConfig(categoryName);
              const serviceOptions =
                activeServices.length > 0
                  ? activeServices.map((s) => String(s.service_name))
                  : serviceConfig.options;

              const perServicePrices: Record<string, number> = {};
              for (const s of activeServices) {
                perServicePrices[String(s.service_name)] = Number(s.base_price ?? 0);
              }
              priceMap[row.vendor_id] = perServicePrices;

              const defaultService = serviceOptions[0] ?? serviceConfig.defaultService;
              const defaultPrice =
                activeServices.length > 0
                  ? Number(activeServices[0].base_price ?? 0)
                  : 0;

              return {
                id: row.vendor_id,
                name: row.business_name,
                category: categoryName,
                image: '/vendor-images/placeholder.jpg',
                service: defaultService,
                serviceOptions,
                quantityDisplay: '1',
                price: defaultPrice,
              };
            },
          );

        setVendorServicePrices(priceMap);
        setVendors(mapped);
      })
      .catch(() => {
        if (!cancelled) setVendors([]);
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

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
    removedVendorIds.current.add(id);
    setVendors((prev) => prev.filter((v) => v.id !== id));
  };

  const handleServiceChange = (id: string, newService: string) => {
    const nextPrice = vendorServicePrices[id]?.[newService];
    setVendors((prev) =>
      prev.map((v) =>
        v.id === id
          ? {
              ...v,
              service: newService,
              price: nextPrice !== undefined ? nextPrice : v.price,
            }
          : v,
      ),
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

  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  const mapTimeSlot = (slot: string): { startTime: string; endTime: string } => {
    switch (slot) {
      case 'Morning':
        return { startTime: '08:00', endTime: '12:00' };
      case 'Afternoon':
        return { startTime: '13:00', endTime: '17:00' };
      case 'Full Day':
        return { startTime: '08:00', endTime: '22:00' };
      case 'Night':
      default:
        return { startTime: '18:00', endTime: '23:00' };
    }
  };

  const handleSendPackageRequest = async () => {
    setIsSending(true);
    setSubmitError(null);
    try {
      let targetEventId = eventId;

      // If arriving from Create Event without saving a draft first (e.g. eventId === "1"),
      // persist the event first to obtain a real UUID.
      if (!UUID_RE.test(targetEventId)) {
        const { startTime, endTime } = mapTimeSlot(timeSlot);
        const createRes = await fetch('/api/client/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventName: `${eventType} - ${district}`,
            eventType,
            eventVisibility: 'private',
            eventDate: date,
            startTime,
            endTime,
            district,
            expectedAttendees: guestCount,
            totalBudget: budget,
            eventStatus: 'submitted',
          }),
        });
        const createJson = await createRes.json().catch(() => null);
        if (!createRes.ok || !createJson?.success || !createJson.data?.event?.event_id) {
          setSubmitError(
            createJson?.error?.message ?? 'Could not create event before sending package request.'
          );
          return;
        }
        targetEventId = createJson.data.event.event_id;
      }

      const response = await fetch('/api/client/package-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: targetEventId,
          message,
          items: vendors.map((v) => ({
            vendorId: v.id,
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
      router.push(`/client/events/${encodeURIComponent(targetEventId)}/waiting${query ? `?${query}` : ''}`);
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
            isSubmitting={isSending}
            errorMessage={submitError}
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
