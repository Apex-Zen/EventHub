'use client';

import { TOAST_DURATION_MS } from '@/lib/vendor-limits';
import React, { useEffect, useRef, useState } from 'react';
import { servicesStore, useVendorServices } from './store';
import { validateEdit, type Errors, type Fields, type Service } from './client';

type Draft = Fields & { original: Service | null; errors: Errors };
const emptyDraft: Draft = { name: '', duration: '', price: '', original: null, errors: {} };

export default function VendorServices() {
  const state = useVendorServices();
  // Discard old dialogs, drafts and notifications when the profile session changes.
  return <ServiceEditor key={state.session} {...state} />;
}

function ServiceEditor({ services, session, verified, busy, loading, message, error }: ReturnType<typeof useVendorServices>) {
  const [draft, setEditDraft] = useState<Draft>(emptyDraft);
  const [deleteId, setServiceToDelete] = useState<string | null>(null);
  // Keep the draft in this keyed session, but never render it during revalidation.
  const editDraft = verified ? draft : emptyDraft;
  const serviceToDelete = services.find((service) => service.id === deleteId);
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const formCardRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const { name, duration, price, errors, original } = editDraft;
  const locked = !verified || busy || loading;
  const editingId = original?.id;
  const disabled = locked || (editingId !== undefined && !services.some(service => service.id === editingId));

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (serviceToDelete) deleteDialogRef.current?.showModal();
  }, [serviceToDelete]);

  useEffect(() => {
    if (editingId) {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      nameInputRef.current?.focus({ preventScroll: true });
    }
  }, [editingId]);

  function updateField(field: keyof Fields, value: string) {
    if (disabled) return;
    setEditDraft({ ...editDraft, [field]: value, errors: { ...errors, [field]: undefined } });
  }

  async function handleSave() {
    if (disabled) return;
    const { changes, errors } = validateEdit(original, editDraft, services);
    if (Object.keys(errors).length) {
      setEditDraft({ ...editDraft, errors });
      return;
    }
    const result = original
      ? await servicesStore.update(session, original.id, changes)
      : await servicesStore.create(session, changes);
    if (!result || result === 'failed') return;
    setEditDraft(emptyDraft);
    if (!original) {
      setToast({ title: 'Service created', message: result === 'confirmed'
        ? `"${name.trim()}" was created.` : 'Creation confirmed. Could not refresh services.' });
      return;
    }
    if (result === 'unchanged') {
      setToast({ title: 'No changes', message: 'The service is unchanged.' });
      return;
    }
    setToast({ title: 'Service updated', message: result === 'confirmed'
      ? `"${name.trim()}" was updated.` : 'Update confirmed. Could not refresh services.' });
  }

  function handleEdit(service: Service) {
    setEditDraft({ ...service, original: service, errors: {} });
  }

  function closeDelete() {
    deleteDialogRef.current?.close();
    setServiceToDelete(null);
  }

  async function confirmDelete() {
    if (!serviceToDelete || locked) return;
    const result = await servicesStore.deactivate(session, serviceToDelete.id);
    closeDelete();
    if (!result || result === 'failed') return;
    if (editingId === serviceToDelete.id) setEditDraft(emptyDraft);
    setToast({ title: 'Service deleted', message: result === 'confirmed'
      ? `"${serviceToDelete.name}" was removed from active services.` : 'Deletion confirmed. Could not refresh services.' });
  }

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Services</h1>
          <p className="text-sm text-ink-600">Prices here are what clients see in their package.</p>
        </div>
      </div>

      {/* Two Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Section: Services Table / List */}
        <div className="lg:col-span-8 bg-white rounded-sm shadow-sm border border-line overflow-hidden">
          <div className="grid grid-cols-12 bg-green-100 px-3 sm:px-6 py-3 text-xs font-bold uppercase tracking-wider text-green-600 border-b border-line">
            <div className="col-span-6">Service</div>
            <div className="col-span-3">Duration</div>
            <div className="col-span-3 text-right">Price (LKR)</div>
          </div>

          <div className="divide-y divide-line">
            {message && <p role={error ? 'alert' : 'status'} className="px-3 sm:px-6 py-4 text-sm text-ink-600">
              {message}
              {error && <button type="button" className="ml-2 underline" onClick={servicesStore.refresh}>Retry</button>}
            </p>}
            {services.map((service) => (
              <div key={service.id} className="grid grid-cols-12 px-3 sm:px-6 py-4 items-center text-sm">
                <div className="col-span-6 pr-2 font-medium text-ink-900 break-words">{service.name}</div>
                <div className="col-span-3 text-ink-600">{service.duration || '—'}</div>
                <div className="col-span-3 text-right flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                  <span className="font-bold text-ink-900">{service.price}</span>
                  <div className="inline-flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => handleEdit(service)}
                      title="Edit service"
                      aria-label={`Edit ${service.name}`}
                      className="inline-flex size-7 items-center justify-center rounded-md border border-green-100 bg-green-50 text-green-700 transition-colors hover:border-green-200 hover:bg-green-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-600 sm:size-8"
                    >
                      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                        <path d="m14 6 4 4M4 20l1-5L16 4a2.8 2.8 0 0 1 4 4L9 19l-5 1Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setServiceToDelete(service.id)}
                      title="Delete service"
                      aria-label={`Delete ${service.name}`}
                      className="inline-flex size-7 items-center justify-center rounded-md border border-red-100 bg-red-50 text-red-700 transition-colors hover:border-red-200 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 sm:size-8"
                    >
                      <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Section: Service Form Card */}
        <div ref={formCardRef} className="lg:col-span-4 bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-5">
          <h3 className="font-serif font-bold text-xl text-ink-900">{original ? 'Edit service' : 'New service'}</h3>
          
          <div>
            <label htmlFor="service-name" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Service name</label>
            <input
              ref={nameInputRef}
              id="service-name"
              type="text"
              disabled={disabled}
              value={name}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSave();
              }}
              onChange={(event) => updateField('name', event.target.value)}
              aria-describedby={errors.name ? 'service-name-error' : undefined}
              placeholder="e.g. Homecoming coverage"
              className="w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus:border-green-500"
            />
            {errors.name && (
              <p id="service-name-error" className="text-xs text-red-600 mt-1" role="alert">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="service-duration" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Duration</label>
            <input
              id="service-duration"
              type="text"
              disabled={disabled}
              value={duration}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSave();
              }}
              onChange={(event) => updateField('duration', event.target.value)}
              aria-describedby={errors.duration ? 'service-duration-error' : undefined}
              placeholder="4 hours"
              className="w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus:border-green-500"
            />
            {errors.duration && (
              <p id="service-duration-error" className="text-xs text-red-600 mt-1" role="alert">
                {errors.duration}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="service-price" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Price (LKR)</label>
            <input
              id="service-price"
              type="text"
              disabled={disabled}
              value={price}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) handleSave();
              }}
              onChange={(event) => updateField('price', event.target.value)}
              aria-describedby={errors.price ? 'service-price-error' : undefined}
              placeholder="60,000"
              className="w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus:border-green-500"
            />
            {errors.price && (
              <p id="service-price-error" className="text-xs text-red-600 mt-1" role="alert">
                {errors.price}
              </p>
            )}
          </div>

          <button type="button" disabled={disabled} onClick={handleSave} className="w-full py-3 bg-green-500 text-white font-medium hover:bg-green-600 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2">
            Save
          </button>
          {original && (
            <button type="button" disabled={busy} onClick={() => setEditDraft(emptyDraft)} className="w-full py-3 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2">
              Cancel
            </button>
          )}

          <div className="p-4 bg-green-50 border border-green-100 rounded-sm text-xs text-green-600 leading-relaxed">
            ℹ️ A changed price shows in new client packages. Packages already accepted keep the agreed price.
          </div>
        </div>

      </div>

      {serviceToDelete && <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-service-title"
        aria-describedby="delete-service-description"
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) closeDelete();
        }}
        className="m-auto w-11/12 max-w-sm bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4 backdrop:bg-gray-900/50"
      >
        <h3 id="delete-service-title" className="font-serif font-bold text-xl text-ink-900">Delete service</h3>
        <p id="delete-service-description" className="text-sm text-ink-600 break-words">
          Delete <strong>{serviceToDelete?.name}</strong> from your services?
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy} onClick={closeDelete} className="px-5 py-2.5 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500">
            Cancel
          </button>
          <button type="button" disabled={locked} onClick={confirmDelete} className="px-5 py-2.5 bg-red-600 text-white font-medium hover:bg-red-700 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">
            Confirm Delete
          </button>
        </div>
      </dialog>}

      {verified && toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 left-4 right-4 sm:left-auto sm:right-6 sm:w-80 z-50 rounded-sm shadow-sm px-4 py-3 text-sm flex items-start gap-3 bg-green-50 border border-green-100 text-green-600"
        >
          <div>
            <p className="font-bold">{toast.title}</p>
            <p>{toast.message}</p>
          </div>
          <button
            type="button"
            aria-label="Close message"
            onClick={() => setToast(null)}
            className="ml-auto text-green-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
