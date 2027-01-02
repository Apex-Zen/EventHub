'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  PlanEventHeader,
  EventDetailsForm,
  HowMatchingWorksCard,
  EventDetailsFormData,
} from '@/components/client/events/create';

export default function CreatePrivateEventPage() {
  const router = useRouter();

  const [formData, setFormData] = useState<EventDetailsFormData>({
    eventType: 'Wedding',
    targetDate: '2026-12-12',
    timeSlot: 'Night',
    district: 'Colombo',
    expectedAttendance: 250,
    totalBudget: 1500000,
  });

  const [draftEventId, setDraftEventId] = useState<string | null>(null);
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
          {notification && (
            <div
              role={notification.type === 'error' ? 'alert' : 'status'}
              className={`mb-6 p-4 rounded-lg text-sm font-medium transition-all ${
                notification.type === 'success'
                  ? 'bg-[var(--color-primary-tint)] text-[var(--color-primary)] border border-[var(--color-primary)]/20'
                  : notification.type === 'error'
                    ? 'bg-red-50 text-red-700 border border-red-200'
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

