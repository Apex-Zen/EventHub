import {
  MAX_DESCRIPTION_LENGTH,
  MAX_DISTRICT_LENGTH,
  MAX_PROFILE_NAME_LENGTH,
  MIN_BUSINESS_NAME_LENGTH,
} from '@/lib/vendor-limits';
export type Category = { category_id: string; category_name: string };
export type ProfileForm = {
  businessName: string;
  contactName: string;
  category: string;
  district: string;
  description: string;
};

type Profile = { vendorId: string; form: ProfileForm; photoUrl: string | null };
type Snapshot = {
  session: number;
  profile: Profile | null;
  categories: Category[];
  categoryError: string;
  error: string;
  saving: boolean;
};
type Patch = Partial<Record<'full_name' | 'business_name' | 'category_id' | 'district' | 'description', string | null>>;

export const initial: Snapshot = {
  session: 0, profile: null, categories: [], categoryError: '', error: '', saving: false,
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nullableText(value: unknown) {
  if (value !== null && typeof value !== 'string') throw new Error();
  return value;
}

function readProfile(data: Record<string, unknown>): Profile {
  const { vendor_id, full_name, business_name, category_id } = data;
  if (typeof vendor_id !== 'string' || !uuid.test(vendor_id) ||
      typeof category_id !== 'string' || !uuid.test(category_id) ||
      typeof full_name !== 'string' || typeof business_name !== 'string') throw new Error();
  const image = nullableText(data.profile_image);
  return {
    vendorId: vendor_id,
    photoUrl: image && /^(https:\/\/|\/(?![\/\\]))/i.test(image) ? image : null,
    form: {
      businessName: business_name,
      contactName: full_name,
      category: category_id.toLowerCase(),
      district: nullableText(data.district) ?? '',
      description: nullableText(data.description) ?? '',
    },
  };
}

function readCategories(data: Record<string, unknown>): Category[] {
  if (!Array.isArray(data.categories)) throw new Error();
  return data.categories.map((item: unknown) => {
    if (!record(item) || typeof item.category_id !== 'string' || !uuid.test(item.category_id) ||
        typeof item.category_name !== 'string' || !item.category_name.trim()) throw new Error();
    return { category_id: item.category_id.toLowerCase(), category_name: item.category_name };
  });
}

export function categoryName(categories: Category[], id: string) {
  return categories.find((item) => item.category_id === id)?.category_name;
}

export function validateForm(form: ProfileForm, saved: ProfileForm, categories: Category[]) {
  const errors: Partial<Record<keyof ProfileForm, string>> = {};
  const business = form.businessName.trim();
  const contact = form.contactName.trim();
  if (business.length < MIN_BUSINESS_NAME_LENGTH || business.length > MAX_PROFILE_NAME_LENGTH) {
    errors.businessName = `Enter a business name of ${MIN_BUSINESS_NAME_LENGTH}–${MAX_PROFILE_NAME_LENGTH} characters`;
  }
  if (!contact || contact.length > MAX_PROFILE_NAME_LENGTH) {
    errors.contactName = `Enter a contact name of up to ${MAX_PROFILE_NAME_LENGTH} characters`;
  }
  if (form.category !== saved.category && !categoryName(categories, form.category)) {
    errors.category = 'Choose an available category';
  }
  if (form.district.trim().length > MAX_DISTRICT_LENGTH) errors.district = 'Choose a valid district';
  if (form.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use up to ${MAX_DESCRIPTION_LENGTH} characters`;
  }
  return errors;
}

function changes(form: ProfileForm, saved: ProfileForm): Patch[] {
  const groups: Patch[] = [];
  if (form.contactName.trim() !== saved.contactName.trim()) groups.push({ full_name: form.contactName.trim() });
  const details: Patch = {};
  if (form.businessName.trim() !== saved.businessName.trim()) details.business_name = form.businessName.trim();
  if (form.category !== saved.category) details.category_id = form.category;
  if (form.district.trim() !== saved.district.trim()) details.district = form.district.trim() || null;
  if (form.description.trim() !== saved.description.trim()) details.description = form.description.trim() || null;
  if (Object.keys(details).length) groups.push(details);
  return groups;
}

class AccessError extends Error {}

const sessionChanged = 'Your session changed. Reload the profile before editing.';

async function request(path: 'profile' | 'categories', signal: AbortSignal, patch?: { vendorId: string; fields: Patch }) {
  const response = await fetch('/api/vendor/' + path, {
    signal, cache: 'no-store', credentials: 'same-origin',
    ...(patch && {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'X-Expected-Vendor-Id': patch.vendorId },
      body: JSON.stringify(patch.fields),
    }),
  });
  if (response.status === 401) throw new AccessError('Sign in with a Vendor account to access your profile.');
  if (response.status === 403) throw new AccessError('This account cannot access the Vendor profile.');
  if (response.status === 404 && path === 'profile') throw new AccessError('Vendor profile not found.');
  if (patch && response.status === 409) throw new AccessError(sessionChanged);
  if (!response.ok) throw new Error();
  const result: unknown = await response.json();
  if (!record(result) || result.success !== true || !record(result.data)) throw new Error();
  return result.data;
}

// Share only the current mounted Vendor session. Never persist profile data in browser storage.
export function createProfileStore() {
  let current = initial;
  let ownerId: string | undefined;
  let pending: AbortController | undefined;
  const listeners = new Set<() => void>();
  function publish(next: Snapshot) {
    current = next;
    listeners.forEach((notify) => notify());
  }
  // Hide stale data while revalidating, but keep the draft generation for the same owner.
  function suspend() {
    pending?.abort();
    publish({ ...initial, session: current.session });
  }
  function invalidate(error: string) {
    pending?.abort();
    ownerId = undefined;
    publish({ ...initial, session: current.session + 1, error });
  }
  async function load() {
    suspend();
    pending = new AbortController();
    const { signal } = pending;
    try {
      const [profile, categories] = await Promise.all([
        request('profile', signal).then(readProfile),
        request('categories', signal).then(readCategories).catch((error) => {
          if (error instanceof AccessError) throw error;
          return null;
        }),
      ]);
      if (signal.aborted) return;
      const session = ownerId === profile.vendorId ? current.session : current.session + 1;
      ownerId = profile.vendorId;
      publish({
        ...initial, session, profile, categories: categories ?? [],
        categoryError: !categories ? 'Could not load categories.' :
          !categories.length ? 'No categories available.' : '',
      });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AccessError) invalidate(error.message);
      else publish({ ...current, error: 'Could not load your profile.' });
    }
  }

  async function save(vendorId: string, form: ProfileForm, session = current.session) {
    const { profile, categories, saving } = current;
    if (!profile || profile.vendorId !== vendorId || session !== current.session || saving) return;
    if (Object.keys(validateForm(form, profile.form, categories)).length) return;
    const groups = changes(form, profile.form);
    if (!groups.length) return 'unchanged';
    const controller = new AbortController();
    pending = controller;
    publish({ ...current, saving: true });
    const confirmed: Patch = {};
    let completed = 0;
    try {
      // Cookies can change in another tab while the form is open. Never send
      // a draft to a different session, even when the original page is still mounted.
      const owner = await request('profile', controller.signal);
      if (controller.signal.aborted) return;
      if (owner.vendor_id !== vendorId) throw new AccessError(sessionChanged);
      for (const group of groups) {
        try {
          const data = await request('profile', controller.signal, { vendorId, fields: group });
          if (controller.signal.aborted) return;
          if (!Object.entries(group).every(([key, value]) => data[key] === value)) throw new Error();
        } catch (error) {
          if (!completed || controller.signal.aborted || error instanceof AccessError) throw error;
          // Refresh the confirmed contact change even if the business write failed.
          break;
        }
        // Advance only the confirmed group so a retry skips completed changes.
        Object.assign(confirmed, group);
        const saved = {
          contactName: confirmed.full_name ?? profile.form.contactName,
          businessName: confirmed.business_name ?? profile.form.businessName,
          category: confirmed.category_id ?? profile.form.category,
          district: confirmed.district === undefined ? profile.form.district : confirmed.district ?? '',
          description: confirmed.description === undefined ? profile.form.description : confirmed.description ?? '',
        };
        publish({ ...current, profile: { ...profile, form: saved } });
        completed++;
      }
      const refreshed = await request('profile', controller.signal);
      if (controller.signal.aborted) return;
      if (refreshed.vendor_id !== vendorId) throw new AccessError(sessionChanged);
      // A stale read must not undo fields already acknowledged by PATCH.
      const updated = readProfile({ ...refreshed, ...confirmed });
      publish({ ...current, profile: updated });
      return completed === groups.length ? 'saved' : 'partial';
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof AccessError) {
        const prefix = completed === groups.length ? 'Profile saved. ' : completed ? 'Contact name saved. ' : '';
        invalidate(prefix + error.message);
        return;
      }
      if (completed === groups.length) return 'saved-refresh-failed';
      return completed ? 'partial' : 'failed';
    } finally {
      if (!controller.signal.aborted) publish({ ...current, saving: false });
    }
  }
  async function refreshPhoto() {
    const { profile } = current;
    if (!profile || current.saving) return;
    const controller = new AbortController();
    pending = controller;
    try {
      const fresh = readProfile(await request('profile', controller.signal));
      if (controller.signal.aborted || pending !== controller || current.profile !== profile) return;
      if (fresh.vendorId !== profile.vendorId) return invalidate(sessionChanged);
      if (fresh.photoUrl !== profile.photoUrl) publish({ ...current, profile: { ...profile, photoUrl: fresh.photoUrl } });
    } catch (error) {
      if (!controller.signal.aborted && pending === controller && error instanceof AccessError) invalidate(error.message);
    }
  }
  return {
    load, refreshPhoto, suspend, clear: () => invalidate(''), save, snapshot: () => current,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
  };
}
