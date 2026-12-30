import { MAX_INPUT_BYTES } from '@/lib/vendor-limits';

const MAX_PENDING_PHOTOS = 12;
const MAX_INPUT_MB = MAX_INPUT_BYTES / (1024 * 1024);
export type PendingPhoto = { id: string; file: File; url: string };

// The gallery owns each preview URL until removal, cancellation or unmount.
export function preparePreviews(files: FileList | File[], pendingCount: number, objectUrls: Set<string>) {
  const availableSlots = Math.max(0, MAX_PENDING_PHOTOS - pendingCount);
  const addedPhotos: PendingPhoto[] = [];
  const errors: string[] = [];
  let limitErrorAdded = false;

  Array.from(files).forEach((file) => {
    if (file.type !== 'image/jpeg' && file.type !== 'image/png') {
      errors.push(`${file.name}: only JPG or PNG files are allowed`);
      return;
    }

    if (file.size > MAX_INPUT_BYTES) {
      errors.push(`${file.name}: larger than ${MAX_INPUT_MB} MB`);
      return;
    }

    if (addedPhotos.length >= availableSlots) {
      if (!limitErrorAdded) {
        errors.push(`You can add up to ${MAX_PENDING_PHOTOS} photos at a time`);
        limitErrorAdded = true;
      }
      return;
    }

    const url = URL.createObjectURL(file);
    objectUrls.add(url);
    addedPhotos.push({
      id: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      file,
      url,
    });
  });

  return { addedPhotos, errors };
}
