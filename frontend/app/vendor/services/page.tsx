'use client';

import React, { useEffect, useRef, useState } from 'react';

type Service = { id: string; name: string; duration: string; price: string; showEdit?: boolean };

const initialServices: Service[] = [
  { id: 's-1', name: 'Full-day wedding coverage', duration: '10 hours', price: '180,000' },
  { id: 's-2', name: 'Half-day coverage', duration: '5 hours', price: '95,000' },
  { id: 's-3', name: 'Pre-shoot session', duration: '3 hours', price: '45,000' },
  { id: 's-4', name: 'Drone add-on', duration: '2 hours', price: '25,000' },
  { id: 's-5', name: 'Printed album, 40 pages', duration: '—', price: '35,000', showEdit: true },
];

type FormErrors = {
  name?: string;
  duration?: string;
  price?: string;
};

export default function VendorServices() {
  const [services, setServices] = useState<Service[]>(initialServices);
  const [name, setName] = useState('');
  const [duration, setDuration] = useState('');
  const [price, setPrice] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const serviceIdCounter = useRef(0);
  const formCardRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;

    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleAdd = () => {
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const trimmedDuration = duration.trim();
    const trimmedPrice = price.trim();

    if (!trimmedName) {
      nextErrors.name = 'Enter a service name';
    } else if (
      services.some(
        (service) =>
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

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length === 0) {
      const digitsOnly = trimmedPrice.replace(/,/g, '');
      const normalizedPrice = digitsOnly.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      const newService: Service = {
        id: `s-${++serviceIdCounter.current + 5}`,
        name: trimmedName,
        duration: trimmedDuration,
        price: normalizedPrice,
      };

      // TODO: replace with POST /api/vendor/services when backend is ready
      setServices((current) => [...current, newService]);
      setName('');
      setDuration('');
      setPrice('');
      setErrors({});
      setToast({
        title: 'Service added',
        message: `"${trimmedName}" was added to your services.`,
      });
    }
  };

  const handleHeaderAddService = () => {
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    nameInputRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 bg-page">
      
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Services</h1>
          <p className="text-sm text-ink-600">Prices here are what clients see in their package.</p>
        </div>
        <button type="button" onClick={handleHeaderAddService} className="px-5 py-2.5 bg-green-500 text-white font-medium hover:bg-green-600 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2 self-start sm:self-auto">
          + Add service
        </button>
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
                {service.showEdit ? (
                  <div className="col-span-3 text-right flex items-center justify-end gap-3">
                    <span className="font-bold text-ink-900">{service.price}</span>
                    <button type="button" className="text-xs text-green-500 hover:underline font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500">Edit</button>
                  </div>
                ) : (
                  <div className="col-span-3 text-right font-bold text-ink-900">{service.price}</div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Right Section: Add Service Form Card */}
        <div ref={formCardRef} className="lg:col-span-4 bg-white p-4 sm:p-6 rounded-sm shadow-sm border border-line space-y-5">
          <h3 className="font-serif font-bold text-xl text-ink-900">Add service</h3>
          
          <div>
            <label htmlFor="service-name" className="block text-xs font-bold uppercase tracking-wider text-ink-600 mb-2">Service name</label>
            <input
              ref={nameInputRef}
              id="service-name"
              type="text"
              value={name}
              onKeyDown={(event) => {
                if (event.key === 'Enter') handleAdd();
              }}
              onChange={(event) => {
                setName(event.target.value);
                setErrors((current) => ({ ...current, name: undefined }));
              }}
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
                if (event.key === 'Enter') handleAdd();
              }}
              onChange={(event) => {
                setDuration(event.target.value);
                setErrors((current) => ({ ...current, duration: undefined }));
              }}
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
                if (event.key === 'Enter') handleAdd();
              }}
              onChange={(event) => {
                setPrice(event.target.value);
                setErrors((current) => ({ ...current, price: undefined }));
              }}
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

          <button type="button" onClick={handleAdd} className="w-full py-3 bg-green-500 text-white font-medium hover:bg-green-600 transition-colors text-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-500 focus-visible:ring-offset-2">
            Add
          </button>

          <div className="p-4 bg-green-50 border border-green-100 rounded-sm text-xs text-green-600 leading-relaxed">
            ℹ️ A changed price shows in new client packages. Packages already accepted keep the agreed price.
          </div>
        </div>

      </div>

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