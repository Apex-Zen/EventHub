'use client';

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Check, Upload, UserRound } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';
import ThemedSelect from '@/components/shared/ui/ThemedSelect';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { EventManagerProfile } from '@/services/eventManagerDashboardApi';
import {
  getEventManagerProfile,
} from '@/services/eventManagerDashboardApi';

const initialAlerts = [
  { label: 'New package to approve', value: 'Email and push' },
  { label: 'Incidents', value: 'SMS and push' },
  { label: 'Disputes', value: 'Email' },
  { label: 'Daily summary', value: 'Email at 7.00 am' },
];

export default function ProfilePage() {
  const [profile, setProfile] = useState<EventManagerProfile>();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [photo, setPhoto] = useState('');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [twoFactorStatus, setTwoFactorStatus] = useState('Checking…');
  const [alerts, setAlerts] = useState(initialAlerts);
  const [alertsSaved, setAlertsSaved] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    getEventManagerProfile()
      .then((user) => {
        if (!active) return;
        setProfile(user);
        setName(user.full_name);
        setEmail(user.email);
        setPhone(user.phone ?? '');
        setPhoto(user.profile_image ?? '');
      })
      .catch((error) => {
        if (active) {
          setProfileError(
            error instanceof Error ? error.message : 'Unable to load your profile.',
          );
        }
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const supabase = createBrowserSupabaseClient();
    supabase.auth.mfa.listFactors()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setTwoFactorStatus('Unable to verify status');
          return;
        }
        const verifiedFactors = data.all.filter((factor) => factor.status === 'verified');
        if (verifiedFactors.some((factor) => factor.factor_type === 'phone')) {
          setTwoFactorStatus('Configured (SMS)');
        } else if (verifiedFactors.length > 0) {
          setTwoFactorStatus('Configured');
        } else {
          setTwoFactorStatus('Not configured');
        }
      })
      .catch(() => {
        if (active) setTwoFactorStatus('Unable to verify status');
      });
    return () => {
      active = false;
    };
  }, []);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!profile) return;
    setProfileSaving(true);
    setProfileError('');
    setProfileSaved(false);
    try {
      const response = await fetch('/api/client/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: name.trim(),
          phone: phone.trim() || null,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.success !== true) {
        throw new Error(result?.error?.message || 'Unable to save profile changes.');
      }
      setName(name.trim());
      setPhone(phone.trim());
      setProfile((current) =>
        current
          ? { ...current, full_name: name.trim(), phone: phone.trim() || null }
          : current,
      );
      window.dispatchEvent(new Event('eventhub:profile-updated'));
      setProfileSaved(true);
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : 'Unable to save profile changes.',
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      setPasswordMessage('Enter your current password and a new password with at least 8 characters.');
      return;
    }
    setPasswordSaving(true);
    setPasswordMessage('');
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();
      if (userError || !user?.email) {
        throw new Error('Your authenticated session could not be verified. Sign in again.');
      }

      const { data: verified, error: verificationError } =
        await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });
      if (verificationError) {
        throw new Error(
          verificationError.status === 400
            ? 'The current password is incorrect.'
            : 'Could not verify the current password. Try again.',
        );
      }
      if (verified.user?.id !== user.id) {
        await supabase.auth.signOut();
        throw new Error('The authenticated account changed. Sign in again.');
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateError) throw new Error(updateError.message);

      setCurrentPassword('');
      setNewPassword('');
      setPasswordMessage('Password updated successfully.');
    } catch (error) {
      setPasswordMessage(
        error instanceof Error ? error.message : 'Unable to update your password.',
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  const changePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setPhotoError('Choose an image file to update your photo.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhoto(reader.result);
        setPhotoError('');
      }
    };
    reader.onerror = () => setPhotoError('Could not read the selected image. Please try another file.');
    reader.readAsDataURL(file);
  };

  return (
    <WorkspacePageLayout title="Profile" description="Your account details and preferences.">
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.9fr)]">
        <form className="rounded-md border border-slate-100 bg-white p-5 shadow-sm md:p-6" onSubmit={saveProfile}>
          <h2 className="text-xl font-semibold text-slate-900">Details</h2>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img alt="Profile photo" className="h-14 w-14 rounded-full object-cover" src={photo} />
            ) : (
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <UserRound size={25} />
              </span>
            )}
            <input accept="image/*" className="sr-only" onChange={changePhoto} ref={photoInput} type="file" />
            <button
              className="inline-flex items-center gap-2 border border-emerald-700 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
              onClick={() => photoInput.current?.click()}
              type="button"
            >
              <Upload size={15} />
              Change photo
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Selected photos are preview-only; profile photo upload is not configured.
          </p>
          {photoError && <p className="mt-2 text-sm text-rose-700" role="alert">{photoError}</p>}
          {profileError && <p className="mt-2 text-sm text-rose-700" role="alert">{profileError}</p>}
          {profileLoading && <p className="mt-3 text-sm text-slate-500" role="status">Loading your profile…</p>}
          {profileSaved && (
            <p aria-live="polite" className="mt-4 flex items-center gap-2 text-sm text-emerald-700" role="status">
              <Check size={16} /> Profile details saved to your account. Photo changes are preview-only.
            </p>
          )}
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-800" htmlFor="profile-name">
              Full name
              <input
                autoComplete="name"
                className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                id="profile-name"
                onChange={(event) => { setName(event.target.value); setProfileSaved(false); }}
                required
                value={name}
              />
            </label>
            <label className="text-sm font-medium text-slate-800" htmlFor="profile-role">
              Role
              <input
                className="mt-1.5 w-full border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-normal text-slate-600"
                id="profile-role"
                readOnly
                value={profile?.roles.includes('event_manager') ? 'Event Manager' : ''}
              />
            </label>
            <label className="text-sm font-medium text-slate-800" htmlFor="profile-email">
              Email
              <input
                autoComplete="email"
                className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                id="profile-email"
                readOnly
                type="email"
                value={email}
              />
            </label>
            <label className="text-sm font-medium text-slate-800" htmlFor="profile-phone">
              Phone
              <input
                autoComplete="tel"
                className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                id="profile-phone"
                onChange={(event) => { setPhone(event.target.value); setProfileSaved(false); }}
                type="tel"
                value={phone}
              />
            </label>
          </div>
          <button className="mt-4 bg-green-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-600 disabled:cursor-not-allowed disabled:opacity-50" disabled={profileLoading || profileSaving || !profile} type="submit">
            {profileSaving ? 'Saving…' : 'Save changes'}
          </button>
        </form>

        <div className="grid gap-5">
          <form className="rounded-md border border-slate-100 bg-white p-5 shadow-sm md:p-6" onSubmit={updatePassword}>
            <h2 className="text-xl font-semibold text-slate-900">Password and sign-in</h2>
            <div className="mt-3 space-y-3">
              <label className="block text-sm font-medium text-slate-800" htmlFor="current-password">
                Current password
                <input
                  autoComplete="current-password"
                  className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                  id="current-password"
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                  type="password"
                  value={currentPassword}
                />
              </label>
              <label className="block text-sm font-medium text-slate-800" htmlFor="new-password">
                New password
                <input
                  autoComplete="new-password"
                  className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                  id="new-password"
                  minLength={8}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                  type="password"
                  value={newPassword}
                />
              </label>
            </div>
            <button className="mt-3 border border-emerald-700 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50" disabled={passwordSaving} type="submit">
              {passwordSaving ? 'Updating…' : 'Update password'}
            </button>
            {passwordMessage && <p aria-live="polite" className="mt-3 text-xs text-slate-600" role="status">{passwordMessage}</p>}
            <p className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-sm text-slate-500">
              <span>Two-step verification</span>
              <span>{twoFactorStatus}</span>
            </p>
          </form>

          <section className="rounded-md border border-slate-100 bg-white p-5 shadow-sm md:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-slate-900">Alerts</h2>
              {alertsSaved && <span aria-live="polite" className="text-xs text-emerald-700" role="status">Saved</span>}
            </div>
            <div className="mt-3 divide-y divide-slate-100">
              {alerts.map((alert, index) => (
                <label className="flex items-center justify-between gap-3 py-2.5 text-sm" key={alert.label}>
                  <span className="text-slate-500">{alert.label}</span>
                  <ThemedSelect
                    aria-label={`${alert.label} notification preference`}
                    className="max-w-[155px] border-0 bg-transparent py-1 text-right text-sm text-slate-600 outline-none focus:ring-2 focus:ring-emerald-100"
                    onValueChange={(value) => {
                      setAlerts((current) => current.map((item, itemIndex) => itemIndex === index
                        ? { ...item, value }
                        : item
                      ));
                      setAlertsSaved(false);
                    }}
                    value={alert.value}
                  >
                    {['Email and push', 'SMS and push', 'Email', 'Push', 'Off', 'Email at 7.00 am'].map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </ThemedSelect>
                </label>
              ))}
            </div>
            <button
              className="mt-2 text-sm font-medium text-emerald-700 hover:text-emerald-800"
              onClick={() => setAlertsSaved(true)}
              type="button"
            >
              Save alert preferences
            </button>
          </section>
        </div>
      </div>
    </WorkspacePageLayout>
  );
}
