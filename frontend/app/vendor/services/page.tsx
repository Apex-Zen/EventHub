'use client';

import React, { useEffect, useRef, useState } from 'react';

import { servicesStore, type Service } from './store';
import { rulesStore } from '../pricing/store';

type FormErrors = {
  name?: string;
  duration?: string;
  price?: string;
};

type ServiceFields = Omit<Service, 'id'>;
type ServiceDraft = ServiceFields & { errors: FormErrors };

const emptyDraft: ServiceDraft = { name: '', duration: '', price: '', errors: {} };

export default function VendorServices() {
  const services = servicesStore.useValue();
  const [addDraft, setAddDraft] = useState(emptyDraft);
  const [editDraft, setEditDraft] = useState<(ServiceDraft & { id: string }) | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<Service | null>(null);
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const formCardRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const draft = editDraft ?? addDraft;
  const { name, duration, price, errors } = draft;

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (serviceToDelete) deleteDialogRef.current?.showModal();
  }, [serviceToDelete]);

  const updateDraft = (nextDraft: ServiceDraft) => {
    if (editDraft) {
      setEditDraft({ ...nextDraft, id: editDraft.id });
    } else {
      setAddDraft(nextDraft);
    }
  };

  const updateField = (field: keyof ServiceFields, value: string) => {
    updateDraft({ ...draft, [field]: value, errors: { ...errors, [field]: undefined } });
  };

  const handleSave = () => {
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const trimmedDuration = duration.trim();
    const trimmedPrice = price.trim();

    if (!trimmedName) {
      nextErrors.name = 'Enter a service name';
    } else if (
      services.some(
        (service) =>
          service.id !== editDraft?.id &&
          service.name.trim().toLowerCase() === trimmedName.toLowerCase(),
      )
    ) {
      nextErrors.name = 'A service with this name already exists';
    }

    if (!trimmedDuration) {
      nextErrors.duration = 'Enter a duration, for example 4 hours';
    }

    if (!/^\d+(,\d{3})*$/.test(trimmedPrice)) {
      nextErrors.price = 'Enter a price greater than 0, for example 60,000';
    } else {
      const numericPrice = Number(trimmedPrice.replace(/,/g, ''));
      if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
        nextErrors.price = 'Enter a price greater than 0, for example 60,000';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      updateDraft({ ...draft, errors: nextErrors });
      return;
    }

    const digitsOnly = trimmedPrice.replace(/,/g, '');
    const fields: ServiceFields = {
      name: trimmedName,
      duration: trimmedDuration,
      price: digitsOnly.replace(/\B(?=(\d{3})+(?!\d))/g, ','),
    };

    const id = editDraft?.id ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
    const saved = servicesStore.set((current) => editDraft
      ? current.map((service) => service.id === id ? { id, ...fields } : service)
      : [...current, { id, ...fields }]);

    if (!saved) {
      setToast({ title: 'Service could not be saved', message: 'Browser storage is unavailable or full.' });
      return;
    }

    if (editDraft) {
      setEditDraft(null);
      setToast({
        title: 'Service updated',
        message: `"${trimmedName}" was updated.`,
      });
      return;
    }

    setAddDraft(emptyDraft);
    setToast({
      title: 'Service added',
      message: `"${trimmedName}" was added to your services.`,
    });
  };

  const handleEdit = (service: Service) => {
    setEditDraft({ ...service, errors: {} });
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    nameInputRef.current?.focus({ preventScroll: true });
  };

  const closeDelete = () => {
    deleteDialogRef.current?.close();
    setServiceToDelete(null);
  };

  const confirmDelete = () => {
    if (!serviceToDelete) return;

    const serviceId = serviceToDelete.id;
    const activeRuleIds = new Set(rulesStore.getSnapshot()
      .filter((rule) => rule.serviceId === serviceId && rule.enabled)
      .map((rule) => rule.id));

    if (activeRuleIds.size > 0 && !rulesStore.set((current) => current.map((rule) =>
      rule.serviceId === serviceId && activeRuleIds.has(rule.id)
        ? { ...rule, enabled: false }
        : rule))) {
      closeDelete();
      setToast({
        title: 'Service could not be deleted',
        message: 'Its pricing rules could not be paused. No services or rules were changed.',
      });
      return;
    }

    if (!servicesStore.set((current) => current.filter((service) => service.id !== serviceId))) {
      const restored = activeRuleIds.size === 0 || rulesStore.set((current) => current.map((rule) =>
        rule.serviceId === serviceId && activeRuleIds.has(rule.id)
          ? { ...rule, enabled: true }
          : rule));
      closeDelete();
      setToast({
        title: 'Service could not be deleted',
        message: restored
          ? 'The service remains available and its pricing rules were restored.'
          : 'The service remains available, but its pricing rules remain paused because the rollback could not be saved.',
      });
      return;
    }

    setEditDraft((current) => current?.id === serviceToDelete.id ? null : current);
    closeDelete();
    setToast({ title: 'Service deleted', message: 'Any active pricing rules for this service were paused.' });
  };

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
            {services.map((service) => (
              <div key={service.id} className="grid grid-cols-12 px-3 sm:px-6 py-4 items-center text-sm">
                <div className="col-span-6 pr-2 font-medium text-ink-900 break-words">{service.name}</div>
                <div className="col-span-3 text-ink-600">{service.duration}</div>
                <div className="col-span-3 text-right flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                  <span className="font-bold text-ink-900">{service.price}</span>
                  <div className="inline-flex shrink-0 items-center gap-1">
                    <button
                      type="button"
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
                      onClick={() => setServiceToDelete(service)}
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
          <h3 className="font-serif font-bold text-xl text-ink-900">{editDraft ? 'Edit service' : 'Add service'}</h3>
          
          <div>
            <label htmlFor="service-name" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Service name</label>
            <input
              ref={nameInputRef}
              id="service-name"
              type="text"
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

          <button type="button" onClick={handleSave} className="w-full py-3 bg-green-500 text-white font-medium hover:bg-green-600 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2">
            {editDraft ? 'Save' : 'Add'}
          </button>
          {editDraft && (
            <button type="button" onClick={() => setEditDraft(null)} className="w-full py-3 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2">
              Cancel
            </button>
          )}

          <div className="p-4 bg-green-50 border border-green-100 rounded-sm text-xs text-green-600 leading-relaxed">
            ℹ️ A changed price shows in new client packages. Packages already accepted keep the agreed price.
          </div>
        </div>

      </div>

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-service-title"
        aria-describedby="delete-service-description"
        onCancel={(event) => {
          event.preventDefault();
          closeDelete();
        }}
        className="m-auto w-11/12 max-w-sm bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-4 backdrop:bg-gray-900/50"
      >
        <h3 id="delete-service-title" className="font-serif font-bold text-xl text-ink-900">Delete service</h3>
        <p id="delete-service-description" className="text-sm text-ink-600 break-words">
          Delete <strong>{serviceToDelete?.name}</strong> from your services?
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={closeDelete} className="px-5 py-2.5 border border-line text-ink-600 font-medium hover:bg-gray-50 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500">
            Cancel
          </button>
          <button type="button" onClick={confirmDelete} className="px-5 py-2.5 bg-red-600 text-white font-medium hover:bg-red-700 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2">
            Confirm Delete
          </button>
        </div>
      </dialog>

      {toast && (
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
