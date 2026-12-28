'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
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
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="mb-2 block text-sm font-medium text-[var(--color-ink)]"
      >
        {label}
      </label>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-[49px] w-full items-center justify-between border border-[var(--line)] bg-white px-4 text-left text-sm text-[var(--color-ink)] transition-colors hover:border-[var(--color-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
      >
        <span className="truncate">{value}</span>
        <svg
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="m19 9-7 7-7-7"
          />
        </svg>
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby={id}
          className="absolute z-40 mt-1.5 max-h-60 w-full overflow-y-auto rounded-lg border border-line bg-white py-1 shadow-lg focus:outline-none"
        >
          {options.map((option) => {
            const isSelected = option === value;
            return (
              <li
                key={option}
                role="option"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => {
                  onChange(option);
                  setOpen(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onChange(option);
                    setOpen(false);
                  }
                }}
                className={`flex cursor-pointer items-center justify-between rounded-md px-4 py-2 text-sm transition-colors ${
                  isSelected
                    ? 'bg-green-100 font-medium text-ink-900'
                    : 'text-ink-900 hover:bg-green-100 focus:bg-green-100 focus:outline-none'
                }`}
              >
                <span>{option}</span>
                {isSelected && (
                  <svg
                    className="h-4 w-4 text-green-500"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ClientProfilePage() {
  const router = useRouter();
  const [details, setDetails] = useState(initialDetails);
  const [photoSrc, setPhotoSrc] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [hasPassword, setHasPassword] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [memberSince, setMemberSince] = useState('');
  const [eventCount, setEventCount] = useState(0);
  const [googleConnected, setGoogleConnected] = useState<boolean | null>(null);
  const [passwordUpdatedAt, setPasswordUpdatedAt] = useState<string | null>(null);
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
        if (p.security) {
          setGoogleConnected(Boolean(p.security.googleConnected));
          setHasPassword(Boolean(p.security.hasPassword));
          setPasswordUpdatedAt(p.security.passwordUpdatedAt ?? null);
        }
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
                    <span>
                      {passwordUpdatedAt
                        ? `Last changed ${new Date(passwordUpdatedAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}`
                        : 'Not recorded'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span>Google account</span>
                    <span>
                      {googleConnected === null
                        ? 'Checking…'
                        : googleConnected
                          ? 'Connected'
                          : 'Not connected'}
                    </span>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-3">
                  <Link
                    href="/client/profile/password"
                    className="inline-flex h-12 items-center justify-center border border-[var(--color-primary)] px-6 text-sm font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-tint)]/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
                  >
                    Change password
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteConfirmText('');
                      setDeletePassword('');
                      setShowDeletePassword(false);
                      setDeleteError('');
                      setShowDeleteModal(true);
                    }}
                    className="text-sm font-medium text-red-600 transition-colors hover:text-red-700 focus:outline-none focus-visible:underline"
                  >
                    Delete account
                  </button>
                </div>
              </section>
            </div>
          </div>
        </form>
      </div>

      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-md rounded-[4px] bg-white p-6 shadow-xl">
            <h3
              id="delete-account-title"
              className="font-serif text-2xl font-bold text-[var(--color-ink)]"
            >
              Delete account
            </h3>
            {hasPassword ? (
              <>
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  This action permanently deletes your profile (or deactivates it if you have
                  existing bookings/events). Enter your current password to confirm.
                </p>
                <div className="relative mt-4">
                  <input
                    type={showDeletePassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    placeholder="Current password"
                    className="h-[45px] w-full border border-[var(--line)] px-4 pr-11 text-sm text-[var(--color-ink)] focus:border-red-600 focus:outline-none focus:ring-1 focus:ring-red-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowDeletePassword((prev) => !prev)}
                    aria-label={showDeletePassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-ink)] focus:outline-none"
                  >
                    {showDeletePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  This action permanently deletes your profile (or deactivates it if you have
                  existing bookings/events). Type <strong>DELETE</strong> or your email to confirm.
                </p>
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(event) => setDeleteConfirmText(event.target.value)}
                  placeholder="Type DELETE or your email"
                  className="mt-4 h-[45px] w-full border border-[var(--line)] px-4 text-sm text-[var(--color-ink)] focus:border-red-600 focus:outline-none focus:ring-1 focus:ring-red-600"
                />
              </>
            )}
            {deleteError && (
              <p role="alert" className="mt-2 text-xs text-red-600">
                {deleteError}
              </p>
            )}
            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isDeleting ||
                  (hasPassword
                    ? deletePassword.length === 0
                    : deleteConfirmText !== 'DELETE' &&
                      deleteConfirmText.trim().toLowerCase() !== details.email.toLowerCase())
                }
                onClick={async () => {
                  setIsDeleting(true);
                  setDeleteError('');
                  try {
                    const res = await fetch('/api/client/profile', {
                      method: 'DELETE',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(
                        hasPassword
                          ? { password: deletePassword }
                          : { confirmation: deleteConfirmText }
                      ),
                    });
                    const result = await res.json();
                    if (!res.ok || !result?.success) {
                      setDeleteError(
                        result?.error?.message ?? 'Could not delete account.'
                      );
                      return;
                    }
                    router.push('/');
                    router.refresh();
                  } catch {
                    setDeleteError('Network error while deleting account.');
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="rounded-[4px] bg-red-600 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDeleting ? 'Deleting…' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
