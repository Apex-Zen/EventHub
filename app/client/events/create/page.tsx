'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  PlanEventHeader,
  EventDetailsForm,
  HowMatchingWorksCard,
  EventDetailsFormData,
} from '@/components/client/events/create';

function CreatePrivateEventContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const parsePositiveNumber = (value: string | null, fallback: number) => {
    if (!value) return fallback;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  };

  const [formData, setFormData] = useState<EventDetailsFormData>(() => ({
    eventType: searchParams.get('eventType') ?? '',
    targetDate: searchParams.get('date') ?? '',
    timeSlot: (searchParams.get('timeSlot') ?? '') as EventDetailsFormData['timeSlot'],
    district: searchParams.get('district') ?? '',
    expectedAttendance: parsePositiveNumber(searchParams.get('guests'), 250),
    totalBudget: parsePositiveNumber(searchParams.get('budget'), 1500000),
  }));

  const [draftEventId, setDraftEventId] = useState<string | null>(
    searchParams.get('eventId') || searchParams.get('draft') || null
  );

  useEffect(() => {
    const draftId = searchParams.get('draft') || searchParams.get('eventId');
    if (!draftId || draftId === '1') return;
    let cancelled = false;

    const inferTimeSlot = (
      startTime: string | null,
      endTime: string | null
    ): EventDetailsFormData['timeSlot'] => {
      const s = (startTime ?? '').slice(0, 5);
      const e = (endTime ?? '').slice(0, 5);
      if (s === '08:00' && e === '22:00') return 'Full Day' as EventDetailsFormData['timeSlot'];
      if (s === '08:00') return 'Morning' as EventDetailsFormData['timeSlot'];
      if (s === '13:00') return 'Afternoon' as EventDetailsFormData['timeSlot'];
      if (s === '18:00') return 'Night' as EventDetailsFormData['timeSlot'];
      return '' as EventDetailsFormData['timeSlot'];
    };

    fetch(`/api/client/events/${encodeURIComponent(draftId)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        const ev = json?.data?.event;
        if (cancelled || !ev) return;
        setDraftEventId(ev.event_id);
        setFormData({
          eventType: ev.event_type ?? '',
          targetDate: ev.event_date ?? '',
          timeSlot: inferTimeSlot(ev.start_time, ev.end_time),
          district: ev.district ?? '',
          expectedAttendance: Number(ev.expected_attendees ?? 250),
          totalBudget: Number(ev.total_budget ?? 1500000),
        });
      })
      .catch(() => {
        // Keep current form state if draft fetch fails.
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams]);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [notification, setNotification] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const notificationTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotification = (
    type: 'success' | 'info' | 'error',
    message: string
  ) => {
    setNotification({ type, message });
    if (notificationTimeout.current !== null) {
      clearTimeout(notificationTimeout.current);
    }
    notificationTimeout.current = setTimeout(() => {
      setNotification(null);
      notificationTimeout.current = null;
    }, 4000);
  };

  useEffect(
    () => () => {
      if (notificationTimeout.current !== null) {
        clearTimeout(notificationTimeout.current);
      }
    },
    []
  );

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

    const handleSaveDraft = async (data: EventDetailsFormData) => {
      setFormData(data);
      if (!data.targetDate) {
        showNotification('error', 'Please select a target date before saving a draft.');
        return;
      }
      setIsSavingDraft(true);
      const { startTime, endTime } = mapTimeSlot(data.timeSlot);
      try {
        const response = await fetch('/api/client/events', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventName: `${data.eventType} - ${data.district}`,
            eventType: data.eventType,
            eventVisibility: 'private',
            eventDate: data.targetDate,
            startTime,
            endTime,
            district: data.district,
            expectedAttendees: data.expectedAttendance,
            totalBudget: data.totalBudget,
            eventStatus: 'draft',
          }),
        });
        const result = await response.json();
        if (!response.ok || !result?.success) {
          showNotification(
            'error',
            result?.error?.message ?? 'Could not save draft. Please sign in and try again.'
          );
          return;
        }
        if (result.data?.event?.event_id) {
          setDraftEventId(result.data.event.event_id);
        }
        showNotification('success', 'Draft saved successfully. Redirecting to My events…');
        router.push('/client/events');
        router.refresh();
      } catch {
        showNotification('error', 'Network error while saving draft.');
      } finally {
        setIsSavingDraft(false);
      }
    };

      const handleFindVendors = (data: EventDetailsFormData) => {
        if (!data.eventType || !data.district || !data.targetDate || !data.timeSlot) {
          showNotification(
            'error',
            'Please select an event type, target date, time slot, and district before finding vendors.'
          );
          return;
        }
        setFormData(data);

        // Build query string so the vendor page can read event context
        const params = new URLSearchParams({
          date: data.targetDate,
          timeSlot: data.timeSlot,
          district: data.district,
          guests: String(data.expectedAttendance),
          budget: String(data.totalBudget),
          eventType: data.eventType,
        });

        const targetEventId = draftEventId ?? '1';
        router.push(`/client/events/${targetEventId}/vendors?${params.toString()}`);
      };

      return (
        <div className="p-6 md:p-8 max-w-7xl mx-auto">
          {/* Header with Title and Step Progress */}
          <PlanEventHeader currentStep={1} />

          {/* Temporary feedback banner for mock actions */}
          {notification && notification.type !== 'error' && (
            <div
              role="status"
              className={`mb-6 p-4 rounded-lg text-sm font-medium transition-all ${
                notification.type === 'success'
                  ? 'bg-[var(--color-primary-tint)] text-[var(--color-primary)] border border-[var(--color-primary)]/20'
                  : 'bg-gray-100 text-[var(--color-ink)] border border-gray-200'
              }`}
            >
              {notification.message}
            </div>
          )}

          {/* Main 2-column layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Form Details */}
            <div className="lg:col-span-8">
              <EventDetailsForm
                initialData={formData}
                onSaveDraft={handleSaveDraft}
                onFindVendors={handleFindVendors}
                isSavingDraft={isSavingDraft}
                errorMessage={notification?.type === 'error' ? notification.message : null}
              />
            </div>

            {/* Right Column: How Matching Works Sidebar */}
            <div className="lg:col-span-4">
              <HowMatchingWorksCard />
            </div>
          </div>
        </div>
      );
    }

export default function CreatePrivateEventPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 md:p-8 max-w-7xl mx-auto text-sm text-[var(--ink-muted)]">
          Loading event details…
        </div>
      }
    >
      <CreatePrivateEventContent />
    </Suspense>
  );
}

