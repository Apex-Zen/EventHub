'use client';

import { IMAGE_REFRESH_MS, PORTFOLIO_PAGE_SIZE } from '@/lib/vendor-limits';
import { useEffect, useState } from 'react';
import { useVendorProfile } from '../profile/store';

type PortfolioPhoto = { id: string; url: string; alt: string };

export async function loadPortfolio(vendorId: string, signal: AbortSignal, preview?: number) {
  const photos = new Map<string, PortfolioPhoto>();
  let offset = 0;
  do {
    const response = await fetch(`/api/vendor/portfolio?offset=${offset}&limit=${preview ?? PORTFOLIO_PAGE_SIZE}`, {
      signal, cache: 'no-store', credentials: 'same-origin',
      headers: { 'X-Expected-Vendor-Id': vendorId },
    });
    if (!response.ok) throw new Error('Portfolio unavailable');
    const { success, data } = await response.json();
    if (!success || !Array.isArray(data?.portfolio)) throw new Error('Invalid portfolio');
    for (const { portfolio_id: id, image_url: url, description } of data.portfolio) {
      if (typeof id !== 'string' || !id || photos.has(id) || typeof url !== 'string' ||
          !url.startsWith('https://') || (description !== null && typeof description !== 'string')) {
        throw new Error('Invalid portfolio photo');
      }
      photos.set(id, { id, url, alt: description?.trim() || 'Portfolio photo' });
    }
    if (preview || data.next_offset === null) break;
    if (data.next_offset !== photos.size || photos.size <= offset) throw new Error('Invalid portfolio page');
    offset = photos.size;
  } while (!signal.aborted);
  return Array.from(photos.values());
}

export function useVendorPortfolio(preview?: number) {
  const { profile, error } = useVendorProfile();
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision(value => value + 1);
  const [result, setResult] = useState<{
    owner: typeof profile; photos: PortfolioPhoto[]; error: string;
  }>();
  useEffect(() => {
    if (!profile) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function refresh(owner: NonNullable<typeof profile>) {
      try {
        const photos = await loadPortfolio(owner.vendorId, signal, preview);
        if (!signal.aborted) setResult({ owner, photos, error: '' });
      } catch {
        if (!signal.aborted) setResult({ owner, photos: [], error: 'Could not load your portfolio.' });
      }
    }
    void refresh(profile);
    // Renew 15-minute links while mounted. The profile store suspends on hide.
    const timer = window.setInterval(refresh, IMAGE_REFRESH_MS, profile);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [profile, preview, revision]);

  // Hide old links immediately, even before effect cleanup on a session change.
  if (!profile || result?.owner !== profile) return { photos: [], error, loading: !error, reload };
  return { photos: result.photos, error: result.error, loading: false, reload };
}
