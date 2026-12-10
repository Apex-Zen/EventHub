'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { preparePhoto } from '../../prepare-photo';
import { profileStore } from '../store';

export default function EditVendorProfile() {
  const savedProfile = profileStore.useValue();
  const [draft, setDraft] = useState<typeof savedProfile.form | null>(null);
  const form = draft ?? savedProfile.form;

  function setForm(update: (current: typeof form) => typeof form) {
    setDraft((current) => update(current ?? savedProfile.form));
  }
  const [errors, setErrors] = useState<{
    businessName?: string;
    contactName?: string;
    age?: string;
    description?: string;
  }>({});
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const [draftPhoto, setDraftPhoto] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const photoUrl = draftPhoto ?? savedProfile.photoUrl;
  const [photoError, setPhotoError] = useState('');
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || preparingPhoto) return;

    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      setPhotoError('Only JPG or PNG files are allowed');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Photo must be smaller than 5 MB');
      return;
    }

    setPhotoError('');
    setPreparingPhoto(true);
    try {
      setDraftPhoto(await preparePhoto(file, 600));
    } catch {
      setPhotoError('This image could not be opened.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  function handleSave() {
    if (preparingPhoto) return;
    const nextErrors: typeof errors = {};

    if (form.businessName.trim().length < 2) {
      nextErrors.businessName = 'Enter your business name';
    }
    if (!form.contactName.trim()) {
      nextErrors.contactName = 'Enter a contact name';
    }

    const age = Number(form.age);
    if (!/^\d+$/.test(form.age.trim()) || age < 18 || age > 80) {
      nextErrors.age = 'Enter an age between 18 and 80';
    }
    if (!form.description.trim()) {
      nextErrors.description = 'Add a short description of your business';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      const firstInvalidField =
        nextErrors.businessName
          ? 'profile-business-name'
          : nextErrors.contactName
            ? 'profile-contact-name'
            : nextErrors.age
              ? 'profile-age'
              : 'profile-description';
      document.getElementById(firstInvalidField)?.focus();
      return;
    }

    const cleanedValues = {
      businessName: form.businessName.trim(),
      contactName: form.contactName.trim(),
      category: form.category,
      district: form.district,
      age: String(age),
      description: form.description.trim(),
    };
    if (!profileStore.set({ form: cleanedValues, photoUrl })) {
      setToast({ title: 'Profile could not be saved', message: 'Browser storage is unavailable or full.' });
      return;
    }
    setDraft(null);
    setDraftPhoto(null);
    setToast({ title: 'Profile saved', message: 'Your profile was updated in this browser.' });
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
            disabled={preparingPhoto}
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
              <img src={photoUrl} alt="Profile" className="w-full h-full object-cover" />
            </div>
            <div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png"
                className="hidden"
                aria-label="Choose a new profile photo"
                onChange={handlePhotoChange}
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={preparingPhoto}
                className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-sm hover:bg-gray-50 mb-1"
              >
                Change photo
              </button>
              <p className="text-xs text-gray-400">Square JPG or PNG, at least 400 px</p>
              {photoError && (
                <p className="text-xs text-red-600 mt-1" role="alert">
                  {photoError}
                </p>
              )}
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
                onChange={(event) => {
                  setForm((current) => ({ ...current, businessName: event.target.value }));
                  setErrors((current) => ({ ...current, businessName: undefined }));
                }}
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
                onChange={(event) => {
                  setForm((current) => ({ ...current, contactName: event.target.value }));
                  setErrors((current) => ({ ...current, contactName: undefined }));
                }}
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
                onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                className="w-full p-3 border border-line rounded-sm text-sm bg-white focus:outline-none focus:border-green-500"
              >
                <option>Photography</option>
                <option>Videography</option>
              </select>
            </div>
            <div>
              <label htmlFor="profile-district" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">District</label>
              <select
                id="profile-district"
                value={form.district}
                onChange={(event) => setForm((current) => ({ ...current, district: event.target.value }))}
                className="w-full p-3 border border-line rounded-sm text-sm bg-white focus:outline-none focus:border-green-500"
              >
                <option>Colombo</option>
                <option>Gampaha</option>
                <option>Kandy</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="profile-age" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Age</label>
            <input
              id="profile-age"
              type="text"
              value={form.age}
              onChange={(event) => {
                setForm((current) => ({ ...current, age: event.target.value }));
                setErrors((current) => ({ ...current, age: undefined }));
              }}
              aria-describedby={errors.age ? 'profile-age-error' : undefined}
              className={errors.age
                ? 'w-full p-3 border border-red-500 rounded-sm text-sm focus:outline-none focus:border-green-500'
                : 'w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500'}
            />
            {errors.age && (
              <p id="profile-age-error" className="text-xs text-red-600 mt-1" role="alert">
                {errors.age}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="profile-description" className="block text-xs font-bold uppercase tracking-wider text-gray-600 mb-2">Description</label>
            <textarea
              id="profile-description"
              rows={4}
              maxLength={600}
              value={form.description}
              onChange={(event) => {
                setForm((current) => ({ ...current, description: event.target.value }));
                setErrors((current) => ({ ...current, description: undefined }));
              }}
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
                  <img src={photoUrl} className="w-full h-full object-cover" alt="Avatar"/>
                </div>
                <div className="pt-4">
                  <h4 className="font-bold text-sm text-gray-900">
                    {form.businessName.trim() || 'Your business name'}
                  </h4>
                  <p className="text-xs text-gray-500">
                    {form.category} • {form.district}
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
      {toast && (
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