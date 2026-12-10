const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 1_000_000;
const MAX_DECODED_PIXELS = 16_000_000;
const MAX_JPEG_HEADER_BYTES = 256 * 1024;
const JPEG_DIMENSION_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

type ImageHeader = { format: 'jpeg' | 'png'; width: number; height: number };

function invalidImage(message = 'Unsupported or malformed image.') {
  return new Error(message);
}

function validateDimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
    width < 1 || height < 1 || width > Math.floor(MAX_DECODED_PIXELS / height)) {
    throw new Error('Image dimensions exceed the 16-megapixel limit.');
  }
}

async function readImageHeader(file: File): Promise<ImageHeader> {
  if (file.size === 0) throw invalidImage();
  if (file.size > MAX_INPUT_BYTES) throw new Error('Image input exceeds the 10 MB limit.');

  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const isPng = signature.length === 8 &&
    signature[0] === 0x89 && signature[1] === 0x50 && signature[2] === 0x4e &&
    signature[3] === 0x47 && signature[4] === 0x0d && signature[5] === 0x0a &&
    signature[6] === 0x1a && signature[7] === 0x0a;

  if (isPng) {
    if (file.size < 24) throw invalidImage();
    const header = new DataView(await file.slice(0, 24).arrayBuffer());
    if (header.getUint32(8) !== 13 ||
      header.getUint8(12) !== 0x49 || header.getUint8(13) !== 0x48 ||
      header.getUint8(14) !== 0x44 || header.getUint8(15) !== 0x52) {
      throw invalidImage();
    }

    const width = header.getUint32(16);
    const height = header.getUint32(20);
    validateDimensions(width, height);
    return { format: 'png', width, height };
  }

  if (signature[0] !== 0xff || signature[1] !== 0xd8) throw invalidImage();
  const bytes = new Uint8Array(await file.slice(0, Math.min(file.size, MAX_JPEG_HEADER_BYTES)).arrayBuffer());
  let offset = 2;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw invalidImage();
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;

    const marker = bytes[offset];
    offset += 1;
    if (marker === 0x00 || marker === 0xd9 || marker === 0xda || marker === 0xd8) {
      throw invalidImage();
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) break;

    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2) throw invalidImage();
    const segmentEnd = offset + segmentLength;
    if (segmentEnd > bytes.length) {
      throw file.size > bytes.length
        ? invalidImage('Image header exceeds the 256 KB validation limit.')
        : invalidImage();
    }

    if (JPEG_DIMENSION_MARKERS.has(marker)) {
      if (segmentLength < 7) throw invalidImage();
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      validateDimensions(width, height);
      return { format: 'jpeg', width, height };
    }

    offset = segmentEnd;
  }

  if (file.size > bytes.length) {
    throw invalidImage('Image header exceeds the 256 KB validation limit.');
  }
  throw invalidImage();
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('The image could not be compressed.'));
        return;
      }
      resolve(blob);
    }, 'image/webp', quality);
  });
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('The compressed image could not be read.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('The compressed image could not be read.'));
    reader.onabort = () => reject(new Error('Reading the compressed image was interrupted.'));
    reader.readAsDataURL(blob);
  });
}

export async function preparePhoto(file: File, maxSide: number) {
  if (!Number.isFinite(maxSide) || maxSide < 1) {
    throw new Error('A valid maximum image dimension is required.');
  }
  const header = await readImageHeader(file);
  let bitmap: ImageBitmap | null = null;
  let image: HTMLImageElement | null = null;
  let objectUrl: string | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    let source: CanvasImageSource;
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      validateDimensions(bitmap.width, bitmap.height);
      source = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      image = new Image();
      image.src = objectUrl;
      await image.decode();
      validateDimensions(image.naturalWidth, image.naturalHeight);
      source = image;
    }

    const sourceWidth = bitmap?.width ?? image?.naturalWidth ?? 0;
    const sourceHeight = bitmap?.height ?? image?.naturalHeight ?? 0;
    if (sourceWidth * sourceHeight !== header.width * header.height) {
      throw invalidImage('Decoded image dimensions do not match the validated header.');
    }
    const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image conversion is unavailable.');
    context.drawImage(source, 0, 0, canvas.width, canvas.height);

    let blob: Blob | null = null;
    for (const quality of [0.82, 0.76, 0.7, 0.64]) {
      blob = await canvasToBlob(canvas, quality);
      if (blob.size <= MAX_OUTPUT_BYTES || blob.type !== 'image/webp') break;
    }
    if (!blob || blob.size > MAX_OUTPUT_BYTES) {
      throw new Error('The compressed image exceeds the 1 MB storage limit.');
    }
    if (blob.type !== 'image/webp' && blob.type !== 'image/png') {
      throw new Error('The browser returned an unsupported image format.');
    }

    const dataUrl = await blobToDataUrl(blob);
    if (dataUrl.length > 1_400_000) {
      throw new Error('The compressed image exceeds the browser storage limit.');
    }
    return dataUrl;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    bitmap?.close();
    image?.removeAttribute('src');
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
