'use client';

import React, { useEffect, useRef, useState } from 'react';

type PendingPhoto = { id: string; file: File; url: string; caption: string };
type UploadedPhoto = { id: string; url: string; caption: string };

function formatFileSize(size: number): string {
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export default function VendorPortfolio() {
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [uploaded, setUploaded] = useState<UploadedPhoto[]>([]);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const objectUrls = objectUrlsRef.current;
    return () => {
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
      objectUrls.clear();
    };
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timeoutId = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  function addFiles(files: FileList | File[]) {
    const availableSlots = Math.max(0, 12 - pending.length);
    const addedPhotos: PendingPhoto[] = [];
    const errors: string[] = [];
    let limitErrorAdded = false;

    Array.from(files).forEach((file) => {
      if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
        errors.push(`${file.name}: only JPG or PNG files are allowed`);
        return;
      }

      if (file.size > 10 * 1024 * 1024) {
        errors.push(`${file.name}: larger than 10 MB`);
        return;
      }

      if (addedPhotos.length >= availableSlots) {
        if (!limitErrorAdded) {
          errors.push('You can add up to 12 photos at a time');
          limitErrorAdded = true;
        }
        return;
      }

      const url = URL.createObjectURL(file);
      objectUrlsRef.current.add(url);
      addedPhotos.push({
        id: crypto.randomUUID(),
        file,
        url,
        caption: '',
      });
    });

    setPending((current) => [...current, ...addedPhotos]);
    setUploadErrors(errors);
  }

  function removePendingPhoto(id: string) {
    const photo = pending.find((item) => item.id === id);
    if (photo) {
      URL.revokeObjectURL(photo.url);
      objectUrlsRef.current.delete(photo.url);
      setPending((current) => current.filter((item) => item.id !== id));
    }
  }

  function handleCancel() {
    pending.forEach((photo) => {
      URL.revokeObjectURL(photo.url);
      objectUrlsRef.current.delete(photo.url);
    });
    setPending([]);
    setUploadErrors([]);
  }

  function handleUpload() {
    if (pending.length === 0) {
      return;
    }

    const photoCount = pending.length;
    // TODO: replace with multipart POST /api/vendor/portfolio when backend is ready (image compression is handled by the backend per the project report)
    const uploadedPhotos = pending.map((photo) => ({
      id: photo.id,
      url: photo.url,
      caption: photo.caption.trim() || photo.file.name.replace(/\.[^.]+$/, ''),
    }));

    setUploaded((current) => [...uploadedPhotos, ...current]);
    setPending([]);
    setUploadErrors([]);
    setToast({
      title: 'Photos uploaded',
      message: `${photoCount} photo${photoCount === 1 ? '' : 's'} added to your portfolio.`,
    });
  }

  return (
    <div className="max-w-6xl mx-auto p-6 bg-page">
      
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png"
        multiple
        className="hidden"
        aria-label="Choose photos to upload"
        onChange={(event) => {
          if (event.currentTarget.files) {
            addFiles(event.currentTarget.files);
          }
          event.currentTarget.value = '';
        }}
      />

      {/* Top Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-ink-900 font-serif mb-1">Portfolio</h1>
          <p className="text-sm text-ink-600">Clients see these photos while choosing a vendor.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (pending.length > 0) {
              handleUpload();
            } else {
              inputRef.current?.click();
            }
          }}
          className="px-5 py-2.5 bg-green-600 text-white font-medium hover:bg-[#14532d] transition-colors text-sm rounded-sm"
        >
          Upload photo
        </button>
      </div>

      {/* Upload Dropzone Section */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        className={`border-2 border-dashed ${isDragging ? 'border-green-600' : 'border-green-600/40'} bg-green-50 rounded-sm p-8 text-center mb-10 transition-colors hover:border-green-600`}
      >
        <div className="flex flex-col items-center justify-center space-y-2">
          <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center text-green-600 mb-1">
            ↑
          </div>
          <p className="text-sm font-medium text-ink-900">
            Drop photos here or{' '}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-green-600 cursor-pointer hover:underline bg-transparent p-0 border-0"
            >
              choose files
            </button>
          </p>
          <p className="text-xs text-ink-400">
            JPG or PNG, up to 10 MB each. Add a caption so clients know the event.
          </p>
        </div>
      </div>

      {uploadErrors.length > 0 && (
        <ul role="alert" className="mb-4 space-y-1 text-xs text-red-600">
          {uploadErrors.map((error, index) => (
            <li key={`${error}-${index}`}>{error}</li>
          ))}
        </ul>
      )}

      {pending.length > 0 && (
        <div className="bg-white border border-line rounded-sm shadow-sm p-6 mb-10">
          <h2 className="font-serif font-bold text-xl text-ink-900 mb-4">
            Selected photos ({pending.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {pending.map((photo) => (
              <div key={photo.id} className="space-y-2 min-w-0">
                <img
                  src={photo.url}
                  alt={photo.file.name}
                  className="h-28 w-full object-cover rounded-sm bg-gray-200"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs text-ink-900">{photo.file.name}</p>
                  <p className="text-xs text-ink-400">{formatFileSize(photo.file.size)}</p>
                </div>
                <label htmlFor={`caption-${photo.id}`} className="sr-only">
                  Caption for {photo.file.name}
                </label>
                <input
                  id={`caption-${photo.id}`}
                  type="text"
                  value={photo.caption}
                  onChange={(event) => {
                    const caption = event.currentTarget.value;
                    setPending((current) =>
                      current.map((item) =>
                        item.id === photo.id ? { ...item, caption } : item,
                      ),
                    );
                  }}
                  placeholder="Caption, e.g. Kandy homecoming, Jan 2026"
                  className="w-full p-3 border border-line rounded-sm text-sm focus:outline-none focus:border-green-500"
                />
                <button
                  type="button"
                  onClick={() => removePendingPhoto(photo.id)}
                  className="text-red-500 hover:underline text-xs"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={handleUpload}
              className="px-5 py-2.5 bg-green-600 text-white font-medium hover:bg-[#14532d] transition-colors text-sm rounded-sm"
            >
              Upload {pending.length} photo{pending.length === 1 ? '' : 's'}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="px-5 py-2.5 border border-green-500 text-green-500 hover:bg-green-50 text-sm rounded-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Portfolio Photo Grid Section (8 items) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        
        {/* Uploaded in this session (not saved yet) */}
        {uploaded.map((photo) => (
          <div key={photo.id} className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
            <div className="h-44 bg-gray-200 overflow-hidden">
              <img src={photo.url} alt={photo.caption} className="w-full h-full object-cover hover:scale-105 transition-transform" />
            </div>
            <div className="p-4 flex flex-col justify-between flex-grow">
              <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">{photo.caption}</p>
              <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
                <button type="button" className="text-green-600 hover:underline font-medium">Edit caption</button>
                <button type="button" className="text-red-500 hover:underline">Delete</button>
              </div>
            </div>
          </div>
        ))}

        {/* Photo Card 1 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/hotelwedding.jpg" alt="Wedding" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Mount Lavinia Hotel wedding, March 2026</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 2 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/homecoming.jpg" alt="Homecoming" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Kandy homecoming, January 2026</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 3 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/office%20award%20night.jpg" alt="Awards Night" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Office awards night, Hilton Colombo</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 4 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/vendor-images/portfolioimg4.jpg" alt="Engagement" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Beach engagement, Bentota</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 5 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/templeceromany.jpg" alt="Temple Ceremony" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Temple ceremony, Kelaniya</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 6 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/birthdayparty.jpg" alt="Birthday Party" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Birthday party, Nugegoda</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 7 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/product%20launch.jpg" alt="Product Launch" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Product launch, Colombo 07</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
            </div>
          </div>
        </div>

        {/* Photo Card 8 */}
        <div className="bg-white rounded-sm overflow-hidden border border-line shadow-sm flex flex-col">
          <div className="h-44 bg-gray-200 overflow-hidden">
            <img src="/preshoot.jpg" alt="Pre-shoot" className="w-full h-full object-cover hover:scale-105 transition-transform" />
          </div>
          <div className="p-4 flex flex-col justify-between flex-grow">
            <p className="text-xs font-medium text-ink-900 mb-4 leading-relaxed">Pre-shoot, Galle Fort</p>
            <div className="flex items-center justify-between text-xs pt-3 border-t border-line">
              <button className="text-green-600 hover:underline font-medium">Edit caption</button>
              <button className="text-red-500 hover:underline">Delete</button>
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
          </div>
          <button
            type="button"
            aria-label="Close message"
            onClick={() => setToast(null)}
          >
            ✕
          </button>
        </div>
      )}

    </div>
  );
}