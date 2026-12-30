import { AVATAR_SIDE, PORTFOLIO_SIDE } from '@/lib/vendor-limits';
import { preparePhoto } from './prepare-photo';
import { profileStore } from './profile/store';

export async function changeImage(vendorId: string, signal: AbortSignal, action:
  | { method: 'POST' | 'PUT'; file: File }
  | { method: 'DELETE'; id: string }) {
  const path = action.method === 'DELETE' ? 'portfolio/' + encodeURIComponent(action.id)
    : action.method === 'PUT' ? 'profile/image' : 'portfolio';
  const body = action.method === 'DELETE' ? undefined :
    await preparePhoto(action.file, action.method === 'PUT' ? AVATAR_SIDE : PORTFOLIO_SIDE);
  if (signal.aborted || profileStore.snapshot().profile?.vendorId !== vendorId) throw new Error();
  const response = await fetch('/api/vendor/' + path, {
    method: action.method, signal, body, credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-Expected-Vendor-Id': vendorId },
  });
  if ([401, 403, 409].includes(response.status)) void profileStore.load();
  if (!response.ok) throw new Error();
  const { success, data } = await response.json();
  if (!success || !data || (action.method === 'DELETE' ?
    data.deleted !== true || data.portfolio_id !== action.id :
    action.method === 'POST' ? !data.photo?.portfolio_id : !data.profile_image)) throw new Error();
  return { cleanupFailed: data.cleanup_failed === true };
}
