'use client';

import { useEffect, useRef, useState } from 'react';
import PrimaryButton from '@/components/shared/ui/PrimaryButton';
import ThemedSelect from '@/components/shared/ui/ThemedSelect';
import ProfileAvatar from '@/components/client/profile/ProfileAvatar';
import { DISTRICT_OPTIONS } from '@/components/client/events/create/types';

const CURRENCY_OPTIONS = [
  'LKR, Sri Lankan rupee',
  'USD, US dollar',
  'EUR, Euro',
  'GBP, British pound',
];

const initialDetails = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  district: 'Colombo',
  currency: 'LKR, Sri Lankan rupee',
};

function ProfileSelect({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-[var(--color-ink)]">
        {label}
      </label>
      <div className="relative">
        <ThemedSelect
          id={id}
          value={value}
          onValueChange={onChange}
          className="h-[49px] w-full appearance-none border border-[var(--line)] bg-white px-4 pr-10 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </ThemedSelect>
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="m19 9-7 7-7-7" />
        </svg>
      </div>
    </div>
  );
}

export default function ClientProfilePage() {
  const [details, setDetails] = useState(initialDetails);
  const [photoSrc, setPhotoSrc] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [memberSince, setMemberSince] = useState('Aug 2026');
  const [eventCount, setEventCount] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/client/profile')
      .then(async (res) => {
        const result = await res.json();
        if (!res.ok || !result?.success) {
          throw new Error(
            result?.error?.message ?? 'Could not load profile. Please sign in and try again.'
          );
        }
        if (cancelled) return;
        const p = result.data?.profile;
        if (!p) return;
        const parts = String(p.full_name ?? '').trim().split(/\s+/);
        const firstName = parts[0] ?? '';
        const lastName = parts.slice(1).join(' ');
        setDetails((current) => ({
          ...current,
          firstName,
          lastName,
          email: p.email ?? current.email,
          phone: p.phone ?? '',
          district: p.district ?? current.district,
        }));
        if (p.profile_image) setPhotoSrc(p.profile_image);
        if (p.created_at) {
          setMemberSince(
            new Date(p.created_at).toLocaleDateString('en-US', {
              month: 'short',
              year: 'numeric',
            })
          );
        }
        setEventCount(Number(p.eventCount ?? 0));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Network error loading profile.'
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoSrc.startsWith('blob:')) URL.revokeObjectURL(photoSrc);
    };
  }, [photoSrc]);

  const updateDetail = (field: keyof typeof initialDetails, value: string) => {
    setDetails((current) => ({ ...current, [field]: value }));
    setSaveMessage('');
    setErrorMessage('');
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploadingPhoto(true);
    setSaveMessage('');
    setErrorMessage('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/client/profile/avatar', {
        method: 'POST',
        body: formData,
      });
      const result = await res.json();
      if (!res.ok || !result?.success || !result.data?.profile_image) {
        setErrorMessage(
          result?.error?.message ?? 'Could not upload profile photo.'
        );
        return;
      }
      setPhotoSrc(result.data.profile_image);
      setSaveMessage('Profile photo updated.');
    } catch {
      setErrorMessage('Network error while uploading profile photo.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSaving(true);
    setSaveMessage('');
    setErrorMessage('');
    try {
      const fullName = `${details.firstName} ${details.lastName}`.trim();
      const res = await fetch('/api/client/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          phone: details.phone,
          district: details.district,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result?.success) {
        setErrorMessage(
          result?.error?.message ?? 'Could not save changes. Please sign in and try again.'
        );
        return;
      }
      setSaveMessage('Changes saved successfully.');
    } catch {
      setErrorMessage('Network error while saving changes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1224px]">
        <form onSubmit={handleSave}>
          <div className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-serif text-4xl font-bold leading-tight tracking-tight text-[var(--color-ink)]">
                Your profile
              </h1>
              <p className="mt-1 text-[15px] text-[var(--ink-muted)]">
                This is what vendors and the EventHub team see.
              </p>
            </div>
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <PrimaryButton type="submit" disabled={isSaving} className="h-11 px-6">
                {isSaving ? 'Saving…' : 'Save changes'}
              </PrimaryButton>
              {saveMessage && (
                <p role="status" className="text-xs text-[var(--color-primary)]">
                  {saveMessage}
                </p>
              )}
              {errorMessage && (
                <p role="alert" className="text-xs text-red-600">
                  {errorMessage}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(270px,0.69fr)_minmax(0,1.7fr)]">
            <aside className="flex flex-col items-center rounded-[4px] border border-gray-100/80 bg-white px-6 py-5 text-center shadow-sm">
              <ProfileAvatar
                src={photoSrc || undefined}
                fallbackText={
                  `${details.firstName?.[0] ?? ''}${details.lastName?.[0] ?? ''}`.toUpperCase() ||
                  details.email?.[0]?.toUpperCase() ||
                  'U'
                }
                alt={`${details.firstName} ${details.lastName}`.trim() || 'Client'}
                className="h-24 w-24 bg-gray-200"
              />
              <h2 className="mt-4 font-serif text-[26px] font-bold leading-tight text-[var(--color-ink)]">
                {`${details.firstName} ${details.lastName}`.trim() || 'Client'}
              </h2>
              <p className="mt-3 text-[13px] text-[var(--ink-subtle)]">
                Client since {memberSince} · {eventCount} {eventCount === 1 ? 'event' : 'events'}
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoChange}
                className="hidden"
                aria-label="Choose a new profile photo"
              />
              <button
                type="button"
                disabled={isUploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex h-12 items-center justify-center border border-[var(--color-primary)] px-6 text-sm font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-tint)]/50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
              >
                {isUploadingPhoto ? 'Uploading…' : 'Change photo'}
              </button>
            </aside>

            <div className="space-y-6">
              <section
                aria-labelledby="personal-details-heading"
                className="rounded-[4px] border border-gray-100/80 bg-white p-5 shadow-sm sm:p-5"
              >
                <h2
                  id="personal-details-heading"
                  className="mb-4 font-serif text-2xl font-bold leading-tight text-[var(--color-ink)]"
                >
                  Personal details
                </h2>
                <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="first-name" className="mb-2 block text-sm font-medium text-[var(--color-ink)]">
                      First name
                    </label>
                    <input
                      id="first-name"
                      type="text"
                      autoComplete="given-name"
                      value={details.firstName}
                      onChange={(event) => updateDetail('firstName', event.target.value)}
                      className="h-[49px] w-full border border-[var(--line)] px-4 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="last-name" className="mb-2 block text-sm font-medium text-[var(--color-ink)]">
                      Last name
                    </label>
                    <input
                      id="last-name"
                      type="text"
                      autoComplete="family-name"
                      value={details.lastName}
                      onChange={(event) => updateDetail('lastName', event.target.value)}
                      className="h-[49px] w-full border border-[var(--line)] px-4 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="email" className="mb-2 block text-sm font-medium text-[var(--color-ink)]">
                      Email
                    </label>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      value={details.email}
                      onChange={(event) => updateDetail('email', event.target.value)}
                      className="h-[49px] w-full border border-[var(--line)] px-4 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                    />
                  </div>
                  <div>
                    <label htmlFor="phone" className="mb-2 block text-sm font-medium text-[var(--color-ink)]">
                      Phone number
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      autoComplete="tel"
                      value={details.phone}
                      onChange={(event) => updateDetail('phone', event.target.value)}
                      className="h-[49px] w-full border border-[var(--line)] px-4 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                    />
                  </div>
                  <ProfileSelect
                    id="district"
                    label="District"
                    value={details.district}
                    options={DISTRICT_OPTIONS}
                    onChange={(value) => updateDetail('district', value)}
                  />
                  <ProfileSelect
                    id="preferred-currency"
                    label="Preferred currency"
                    value={details.currency}
                    options={CURRENCY_OPTIONS}
                    onChange={(value) => updateDetail('currency', value)}
                  />
                </div>
              </section>

              <section
                aria-labelledby="security-heading"
                className="rounded-[4px] border border-gray-100/80 bg-white p-5 shadow-sm sm:p-5"
              >
                <h2
                  id="security-heading"
                  className="mb-4 font-serif text-2xl font-bold leading-tight text-[var(--color-ink)]"
                >
                  Sign-in and security
                </h2>
                <div className="space-y-3 text-sm text-[var(--ink-muted)]">
                  <div className="flex items-center justify-between gap-4">
                    <span>Password</span>
                    <span>Last changed 2 months ago</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span>Google account</span>
                    <span>Connected</span>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-3">
                  <button
                    type="button"
                    className="inline-flex h-12 items-center justify-center border border-[var(--color-primary)] px-6 text-sm font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-tint)]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                  >
                    Change password
                  </button>
                  <button
                    type="button"
                    className="text-sm font-medium text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-pressed)] focus:outline-none focus-visible:underline"
                  >
                    Delete account
                  </button>
                </div>
              </section>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
