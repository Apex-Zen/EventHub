'use client';

import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { Check, Upload, UserRound } from 'lucide-react';
import { WorkspacePageLayout } from '@/components/admin/navigation/WorkspacePageLayout';
import ThemedSelect from '@/components/shared/ui/ThemedSelect';

const initialAlerts = [
  { label: 'New package to approve', value: 'Email and push' },
  { label: 'Incidents', value: 'SMS and push' },
  { label: 'Disputes', value: 'Email' },
  { label: 'Daily summary', value: 'Email at 7.00 am' },
];

export default function ProfilePage() {
  const [name, setName] = useState('Shehan Gunawardena');
  const [email, setEmail] = useState('shehan@eventhub.lk');
  const [phone, setPhone] = useState('077 123 9876');
  const [photo, setPhoto] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [alerts, setAlerts] = useState(initialAlerts);
  const [alertsSaved, setAlertsSaved] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const photoInput = useRef<HTMLInputElement>(null);

  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileSaved(true);
  };

  const updatePassword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!currentPassword || newPassword.length < 8) {
      setPasswordMessage('Enter your current password and a new password with at least 8 characters.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPasswordMessage('Password updated for this frontend session.');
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
    <WorkspacePageLayout title="Profile" description="Your account. You are the system admin.">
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
          {photoError && <p className="mt-2 text-sm text-rose-700" role="alert">{photoError}</p>}
          {profileSaved && (
            <p aria-live="polite" className="mt-4 flex items-center gap-2 text-sm text-emerald-700" role="status">
              <Check size={16} /> Profile changes saved for this session.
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
                value="Event Manager (admin)"
              />
            </label>
            <label className="text-sm font-medium text-slate-800" htmlFor="profile-email">
              Email
              <input
                autoComplete="email"
                className="mt-1.5 w-full border border-slate-200 px-3 py-2.5 text-sm font-normal text-slate-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-emerald-100"
                id="profile-email"
                onChange={(event) => { setEmail(event.target.value); setProfileSaved(false); }}
                required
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
          <button className="mt-4 bg-green-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-green-600" type="submit">
            Save changes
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
            <button className="mt-3 border border-emerald-700 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50" type="submit">
              Update password
            </button>
            {passwordMessage && <p aria-live="polite" className="mt-3 text-xs text-slate-600" role="status">{passwordMessage}</p>}
            <p className="mt-4 flex justify-between border-t border-slate-100 pt-3 text-sm text-slate-500">
              <span>Two-step verification</span>
              <span>On (SMS)</span>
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
