import { createBrowserStore, isPhotoUrl, isRecord, isText } from '../browser-store';

type PortfolioPhoto = { id: string; url: string; alt: string };

const initialPhotos: PortfolioPhoto[] = [
  { id: 'wedding-garden-aisle', fileName: 'WhatsApp Image 2026-12-08 at 23.48.15 (1).jpeg', alt: 'Bride and groom walking along a flower-strewn garden aisle' },
  { id: 'wedding-ceremony-couple', fileName: 'WhatsApp Image 2026-12-08 at 23.48.14 (1).jpeg', alt: 'Bride and groom together in ivory wedding attire' },
  { id: 'wedding-couple-portrait', fileName: 'WhatsApp Image 2026-12-08 at 23.48.16 (2).jpeg', alt: 'Close-up portrait of the groom leaning toward the bride' },
  { id: 'wedding-party', fileName: 'WhatsApp Image 2026-12-08 at 23.48.13.jpeg', alt: 'Wedding party posing together in ivory outfits' },
  { id: 'wedding-selfie', fileName: 'WhatsApp Image 2026-12-08 at 23.48.14.jpeg', alt: 'Bride, groom, and guests smiling for a group selfie' },
  { id: 'wedding-outdoor-ceremony', fileName: 'WhatsApp Image 2026-12-08 at 23.48.15.jpeg', alt: 'Two photos of the wedding party at an outdoor ceremony under a blue sky' },
  { id: 'wedding-canopy', fileName: 'WhatsApp Image 2026-12-08 at 23.48.16.jpeg', alt: 'Wedding guests seated beneath a draped canopy' },
  { id: 'wedding-waterfront-venue', fileName: 'WhatsApp Image 2026-12-08 at 23.48.16 (1).jpeg', alt: 'Two views of the waterfront wedding venue' },
  { id: 'wedding-aisle-guests', fileName: 'WhatsApp Image 2026-12-08 at 23.48.17.jpeg', alt: 'Bride and groom walking past guests at an outdoor ceremony' },
].map(({ id, fileName, alt }) => ({ id, url: `/${encodeURIComponent(fileName)}`, alt }));

export const portfolioStore = createBrowserStore('portfolio', initialPhotos, (value): value is PortfolioPhoto[] =>
  Array.isArray(value) && value.every((photo: unknown) => isRecord(photo) &&
    isText(photo.id, 100) && isPhotoUrl(photo.url) && isText(photo.alt, 255)),
{ memoryOnly: true });
