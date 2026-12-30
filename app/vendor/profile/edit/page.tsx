'use client';

import { MAX_DESCRIPTION_LENGTH } from '@/lib/vendor-limits';
import React, { useEffect, useRef, useState } from 'react';
import { changeImage } from '../../image-client';
import Link from 'next/link';
import { DISTRICT_OPTIONS } from '@/components/client/events/create/types';
import { profileStore, useVendorProfile } from '../store';
import { categoryName, validateForm, type ProfileForm } from '../client';

const PROFILE_TOAST_MS = 4_000;
const districts: readonly string[] = DISTRICT_OPTIONS;

export default function EditVendorProfile() {
  const state = useVendorProfile();
  const picker = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const [changing, setChanging] = useState(false);
  useEffect(() => () => { upload.current?.abort(); }, [state.session]);
  const { profile, categories, categoryError, error, saving, session } = state;
  const [draft, setDraft] = useState<{ session: number; fields: Partial<ProfileForm> } | null>(null);
  const [validation, setValidation] = useState<{ session: number; errors: ReturnType<typeof validateForm> } | null>(null);
  const errors = validation?.session === session ? validation.errors : {};
  const [toast, setToast] = useState<{ session: number; title: string; message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), PROFILE_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!profile) return (
    <div className="max-w-6xl mx-auto p-6 bg-page" role={error ? 'alert' : 'status'}>
      {error || 'Loading profile…'}
      {error && <button className="ml-2 underline" onClick={profileStore.load}>Retry</button>}
    </div>
  );

  const { vendorId, form: saved, photoUrl } = profile;
  async function changePhoto(file: File) {
    if (saving || upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    setChanging(true);
    try {
      const result = await changeImage(vendorId, controller.signal, { method: 'PUT', file });
      if (!controller.signal.aborted) setToast({ session, title: 'Photo updated',
        message: result.cleanupFailed ? 'Previous file cleanup failed.' : 'Your profile photo was updated.' });
    } catch {
      if (!controller.signal.aborted) setToast({ session, title: 'Photo update not confirmed',
        message: 'Check your profile and image before retrying.' });
    } finally {
      upload.current = null;
      setChanging(false);
      if (!controller.signal.aborted && session === profileStore.snapshot().session) void profileStore.load();
    }
  }
  // Background refreshes can update untouched fields but never another Vendor's draft.
  const form = { ...saved, ...(draft?.session === session ? draft.fields : {}) };
  const category = categoryName(categories, form.category);
  function edit(field: keyof ProfileForm, value: string) {
    setDraft((current) => ({
      session,
      fields: { ...(current?.session === session ? current.fields : {}), [field]: value },
    }));
    setValidation({ session, errors: { ...errors, [field]: undefined } });
    setToast(null);
  }

  async function handleSave() {
    const nextErrors = validateForm(form, saved, categories);
    setValidation({ session, errors: nextErrors });
    const first = Object.keys(nextErrors)[0];
    if (first) {
      const field = first === 'businessName' ? 'business-name' : first === 'contactName' ? 'contact-name' : first;
      document.getElementById('profile-' + field)?.focus();
      return;
    }
    const result = await profileStore.save(vendorId, form, session);
    if (!result || profileStore.snapshot().session !== session) return;
    if (result === 'saved' || result === 'unchanged' || result === 'saved-refresh-failed') {
      setDraft(null);
      setToast({
        session,
        title: result === 'unchanged' ? 'No changes' : 'Profile saved',
        message: result === 'saved-refresh-failed' ? 'Changes saved. Could not refresh your profile.' :
          result === 'saved' ? 'Your profile was updated.' : 'Your profile is already up to date.',
      });
    } else {
      if (result === 'partial' && draft?.session === session) {
        const fields = { ...draft.fields };
        delete fields.contactName;
        setDraft({ session, fields });
      }
      setToast({ session, title: result === 'partial' ? 'Contact name saved' : 'Save not confirmed',
        message: result === 'partial' ? 'Business details were not confirmed. Retry Save changes.' :
          'Check your connection and profile details, then retry Save changes.' });
    }
  }

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-8">
        <h1 className="text-3xl font-bold text-ink-900 font-serif">Edit profile</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link 
            href="/vendor/profile" 
            className="px-5 py-2.5 border border-gray-300 text-gray-700 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm text-center"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || changing}
            aria-busy={saving}
            className="px-5 py-2.5 bg-green-500 text-white font-medium hover:bg-green-600 transition-colors text-sm rounded-sm"
          >
            Save changes
          </button>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Form Section */}
        <div className="lg:col-span-8 bg-white p-8 rounded-sm shadow-sm border border-gray-100 space-y-6">
          
          {/* Avatar Section */}
          <div className="flex items-center gap-6 pb-6 border-b border-gray-100">
            <div className="w-20 h-20 rounded-full overflow-hidden bg-gray-200 flex-shrink-0">
              {photoUrl && <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />}
            </div>
            <div>
              <input hidden type="file" ref={picker} accept="image/jpeg,image/png" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void changePhoto(file);
              }} />
              <button
                type="button"
                disabled={saving || changing}
                onClick={() => picker.current?.click()}
                aria-describedby="profile-photo-help"
                className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-sm hover:bg-gray-50 mb-1"
              >
                Change photo
              </button>
              <p id="profile-photo-help" className="text-xs text-gray-400" role="note">JPG or PNG, up to 10 MB.</p>
            </div>
          </div>

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="profile-business-name" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Business name</label>
              <input
                id="profile-business-name"
                type="text"
                value={form.businessName}
                disabled={saving}
                onChange={(event) => edit('businessName', event.target.value)}
                aria-describedby={errors.businessName ? 'profile-business-name-error' : undefined}
                className={errors.businessName
                  ? 'w-full p-3 border border-red-500 rounded-sm text-sm focus:outline-none focus:border-green-500'
                  : 'w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500'}
              />
              {errors.businessName && (
                <p id="profile-business-name-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.businessName}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="profile-contact-name" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Contact name</label>
              <input
                id="profile-contact-name"
                type="text"
                value={form.contactName}
                disabled={saving}
                onChange={(event) => edit('contactName', event.target.value)}
                aria-describedby={errors.contactName ? 'profile-contact-name-error' : undefined}
                className={errors.contactName
                  ? 'w-full p-3 border border-red-500 rounded-sm text-sm focus:outline-none focus:border-green-500'
                  : 'w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500'}
              />
              {errors.contactName && (
                <p id="profile-contact-name-error" className="text-xs text-red-600 mt-1" role="alert">
                  {errors.contactName}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor="profile-category" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Category</label>
              <select
                id="profile-category"
                value={form.category}
                disabled={saving || !categories.length}
                onChange={(event) => edit('category', event.target.value)}
                className="w-full p-3 border border-line rounded-sm text-sm bg-white focus:outline-none focus:border-green-500"
              >
                {!category && <option value={form.category} disabled>{categoryError || 'Choose a category'}</option>}
                {categories.map((item) => (
                  <option key={item.category_id} value={item.category_id}>{item.category_name}</option>
                ))}
              </select>
              {errors.category && <p className="text-xs text-red-600 mt-1" role="alert">{errors.category}</p>}
              {categoryError && <button type="button" disabled={saving} className="text-xs underline" onClick={profileStore.load}>Retry categories</button>}
            </div>
            <div>
              <label htmlFor="profile-district" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">District</label>
              <select
                id="profile-district"
                value={form.district}
                disabled={saving}
                onChange={(event) => edit('district', event.target.value)}
                className="w-full p-3 border border-line rounded-sm text-sm bg-white focus:outline-none focus:border-green-500"
              >
                <option value="">Select district</option>
                {saved.district && !districts.includes(saved.district) && <option>{saved.district}</option>}
                {districts.map((district) => <option key={district}>{district}</option>)}
              </select>
              {errors.district && <p className="text-xs text-red-600 mt-1" role="alert">{errors.district}</p>}
            </div>
          </div>

          <div>
            <label htmlFor="profile-description" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Description</label>
            <textarea
              id="profile-description"
              rows={4}
              maxLength={MAX_DESCRIPTION_LENGTH}
              value={form.description}
              disabled={saving}
              onChange={(event) => edit('description', event.target.value)}
              aria-describedby={errors.description ? 'profile-description-error' : 'profile-description-count'}
              className={errors.description
                ? 'w-full p-3 border border-red-500 rounded-sm text-sm focus:outline-none focus:border-green-500'
                : 'w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500'}
            />
            {errors.description && (
              <p id="profile-description-error" className="text-xs text-red-600 mt-1" role="alert">
                {errors.description}
              </p>
            )}
            <p id="profile-description-count" className="text-right text-xs text-gray-400 mt-1">{form.description.length} / 600 characters</p>
          </div>

        </div>

        {/* Right Preview Card Section */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white p-6 rounded-sm shadow-sm border border-gray-100">
            <h3 className="font-bold text-gray-900 mb-4">Preview</h3>
            <div className="rounded-sm overflow-hidden border border-gray-100">
              <div className="h-32 bg-gray-900 relative">
                <img src="/vendor-images/portfolioimg1.jpg" className="w-full h-full object-cover opacity-60" alt="Banner"/>
              </div>
              <div className="p-4 bg-white relative">
                <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-white absolute -top-6 left-4 shadow-sm">
                  {photoUrl && <img src={photoUrl} className="w-full h-full object-cover" alt="Avatar"/>}
                </div>
                <div className="pt-4">
                  <h4 className="font-bold text-sm text-gray-900">
                    {form.businessName.trim() || 'Your business name'}
                  </h4>
                  <p className="text-xs text-gray-500">
                    {[category || categoryError || 'Category unavailable', form.district].filter(Boolean).join(' • ')}
                  </p>
                </div>
              </div>
            </div>
            
            <div className="mt-4 p-4 bg-green-50 border border-green-100 rounded-sm text-xs text-green-600 leading-relaxed">
              ℹ️ Rating and review count come from client reviews and cannot be edited. After saving, clients see the updated profile.
            </div>
          </div>
        </div>

      </div>
      {toast?.session === session && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-6 right-6 z-50 rounded-sm shadow-sm px-4 py-3 text-sm flex items-start gap-3 bg-green-50 border border-green-100 text-green-600"
        >
          <div>
            <p className="font-bold">{toast.title}</p>
            <p>{toast.message}</p>
            <Link
              href="/vendor/profile"
              className="font-medium underline focus:outline-none focus:ring-2 focus:ring-green-600"
            >
              View profile
            </Link>
          </div>
          <button
            type="button"
            aria-label="Close message"
            onClick={() => setToast(null)}
            className="focus:outline-none focus:ring-2 focus:ring-green-600"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
