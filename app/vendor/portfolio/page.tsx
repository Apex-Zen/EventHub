'use client';

import Image from 'next/image';
import React, { useEffect, useRef, useState } from 'react';

type PendingPhoto = { id: string; file: File; url: string };
import { useVendorPortfolio } from './store';
import { useVendorProfile } from '../profile/store';
import { changeImage } from '../image-client';

function TrashIcon({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
    </svg>
  );
}

function formatFileSize(size: number): string {
  if (size >= 1024 * 1024) {
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  return `${Math.max(1, Math.round(size / 1024))} KB`;
}

export default function VendorPortfolio() {
  const { profile, session, error } = useVendorProfile();
  if (!profile) return <div className="max-w-6xl mx-auto p-6 bg-page" role={error ? 'alert' : 'status'}>
    {error || 'Loading portfolio…'}
  </div>;
  return <Gallery key={session} vendorId={profile.vendorId} />;
}

function Gallery({ vendorId }: { vendorId: string }) {
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const { photos, loading, error, reload } = useVendorPortfolio();
  const [uploading, setUploading] = useState(false);
  const mutation = useRef<AbortController | null>(null);
  const [photoToDeleteId, setPhotoToDeleteId] = useState<string | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<{ title: string; message: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadButtonRef = useRef<HTMLButtonElement>(null);
  const photoDialogRef = useRef<HTMLDialogElement>(null);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const photoToDelete = photos.find((photo) => photo.id === photoToDeleteId);

  useEffect(() => {
    const objectUrls = objectUrlsRef.current;
    return () => {
      mutation.current?.abort();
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

  useEffect(() => {
    if (photoToDeleteId) photoDialogRef.current?.showModal();
  }, [photoToDeleteId]);

  function addFiles(files: FileList | File[]) {
    if (mutation.current) return;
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
        id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
        file,
        url,
      });
    });

    setPending((current) => [...current, ...addedPhotos]);
    setUploadErrors(errors);
  }

  function removePendingPhoto(id: string) {
    if (mutation.current) return;
    const photo = pending.find((item) => item.id === id);
    if (photo) {
      URL.revokeObjectURL(photo.url);
      objectUrlsRef.current.delete(photo.url);
      setPending((current) => current.filter((item) => item.id !== id));
    }
  }

  function handleCancel() {
    clearPending();
  }

  function clearPending() {
    pending.forEach((photo) => {
      URL.revokeObjectURL(photo.url);
      objectUrlsRef.current.delete(photo.url);
    });
    setPending([]);
    setUploadErrors([]);
  }

  async function handleUpload() {
    if (mutation.current || !pending.length) return;
    const controller = new AbortController();
    mutation.current = controller;
    setUploading(true);
    setUploadErrors([]);
    try {
      for (const photo of pending) {
        if (controller.signal.aborted) return;
        await changeImage(vendorId, controller.signal, { method: 'POST', file: photo.file });
        if (controller.signal.aborted) return;
        URL.revokeObjectURL(photo.url);
        objectUrlsRef.current.delete(photo.url);
        setPending(items => items.filter(item => item.id !== photo.id));
      }
      setToast({ title: 'Photos saved', message: 'Your portfolio was updated.' });
    } catch {
      if (!controller.signal.aborted) setUploadErrors(['Upload not confirmed. Check your gallery before retrying the remaining photos.']);
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) {
        setUploading(false);
        reload();
      }
    }
  }

  function closePhotoDialog() {
    photoDialogRef.current?.close();
    setPhotoToDeleteId(null);
  }

  async function deletePhoto() {
    if (!photoToDelete || mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setUploading(true);
    try {
      const result = await changeImage(vendorId, controller.signal, { method: 'DELETE', id: photoToDelete.id });
      if (!controller.signal.aborted) setToast({ title: 'Photo removed', message: result.cleanupFailed ?
        'Removed from the gallery, but file cleanup failed.' : 'The photo was removed from your portfolio.' });
    } catch {
      if (!controller.signal.aborted) setToast({ title: 'Deletion not confirmed', message: 'Check your gallery before retrying.' });
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) {
        closePhotoDialog();
        setUploading(false);
        reload();
        uploadButtonRef.current?.focus({ preventScroll: true });
      }
    }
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
          <p className="text-sm text-ink-600">Gallery changes are saved to your portfolio.</p>
        </div>
        <button
          ref={uploadButtonRef}
          type="button"
          disabled={uploading}
          onClick={() => pending.length ? handleUpload() : inputRef.current?.click()}
          className="px-5 py-2.5 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-sm"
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
              className="rounded-sm text-green-600 cursor-pointer bg-transparent p-0 border-0 hover:bg-green-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
            >
              choose files
            </button>
          </p>
          <p className="text-xs text-ink-400">
            JPG or PNG, up to 10 MB each.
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
                <button
                  type="button"
                  onClick={() => removePendingPhoto(photo.id)}
                  className="rounded-sm text-xs text-green-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={handleUpload}
              className="px-5 py-2.5 bg-green-600 text-white font-medium hover:bg-[var(--color-primary-pressed)] transition-colors text-sm rounded-sm"
            >
              Upload {pending.length} photo{pending.length === 1 ? '' : 's'}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={uploading}
              className="px-5 py-2.5 border border-green-500 text-green-500 hover:bg-green-50 text-sm rounded-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Portfolio Photo Grid */}
      {loading || error ? (
        <p role={error ? 'alert' : 'status'} className="text-sm text-ink-600">{error || 'Loading portfolio…'}</p>
      ) : photos.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
          {photos.map((photo) => (
            <div key={photo.id} className="group relative aspect-square overflow-hidden rounded-xl border border-line bg-green-50/40 shadow-sm hover:border-green-500/40 hover:shadow-md motion-safe:transition-shadow">
              <Image
                id={`portfolio-photo-${photo.id}`}
                src={photo.url}
                alt={photo.alt}
                fill
                unoptimized
                className="object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.02]"
              />
              <button
                type="button"
                disabled={uploading}
                aria-label="Delete photo"
                aria-describedby={`portfolio-photo-${photo.id}`}
                title="Delete photo"
                onClick={(event) => {
                  event.currentTarget.focus();
                  setPhotoToDeleteId(photo.id);
                }}
                className="absolute top-2.5 right-2.5 inline-flex size-11 items-center justify-center rounded-lg border border-green-100 bg-white text-green-600 shadow-sm hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors sm:size-10"
              >
                <TrashIcon className="size-5" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-green-500/40 bg-green-50 p-8 text-center">
          <p className="font-serif text-lg font-bold text-ink-900">No portfolio photos yet</p>
          <p className="mt-1 text-sm text-ink-600">Upload photos to start building your gallery.</p>
        </div>
      )}

      <dialog
        ref={photoDialogRef}
        aria-labelledby="portfolio-photo-dialog-title"
        aria-describedby="portfolio-delete-description"
        onCancel={(event) => {
          event.preventDefault();
          closePhotoDialog();
        }}
        className="m-auto w-11/12 max-w-sm rounded-xl border border-green-100 bg-white p-6 text-center shadow-lg backdrop:bg-ink-900/40"
      >
        {photoToDelete && (
          <>
            <div className="mx-auto mb-4 inline-flex size-12 items-center justify-center rounded-full bg-green-50 text-green-600">
              <TrashIcon className="size-6" />
            </div>
            <h2 id="portfolio-photo-dialog-title" className="font-serif font-bold text-xl text-ink-900">Delete photo?</h2>
            <p id="portfolio-delete-description" className="mt-2 text-sm leading-relaxed text-ink-600">
              Are you sure you want to remove this photo from your portfolio? This action cannot be undone.
            </p>
            <div className="relative mx-auto mt-4 size-20 overflow-hidden rounded-lg border border-green-100 bg-green-50">
              <Image src={photoToDelete.url} alt={photoToDelete.alt} fill unoptimized className="object-contain" />
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={closePhotoDialog}
                className="px-5 py-2.5 rounded-md border border-line text-sm font-medium text-ink-600 hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={deletePhoto}
                className="px-5 py-2.5 rounded-md bg-green-600 text-sm font-medium text-white hover:bg-green-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-500 motion-safe:transition-colors"
              >
                Delete Photo
              </button>
            </div>
          </>
        )}
      </dialog>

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
