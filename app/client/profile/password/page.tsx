'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import PrimaryButton from '@/components/shared/ui/PrimaryButton';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export default function ClientChangePasswordPage() {
  const router = useRouter();
  const redirectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [hasPassword, setHasPassword] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    return () => {
      if (redirectTimeoutRef.current !== null) {
        clearTimeout(redirectTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const supabase = createBrowserSupabaseClient();
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (cancelled) return;
        const user = data.user;
        if (user) {
          setUserEmail(user.email ?? '');
          const identities = user.identities ?? [];
          setHasPassword(identities.some((id) => id.provider === 'email'));
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSuccessMessage('');
    setErrorMessage('');

    if (newPassword.length < 8) {
      setErrorMessage('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { password_updated_at: new Date().toISOString() },
      });
      if (error) {
        setErrorMessage(error.message || 'Could not update password.');
        return;
      }
      setNewPassword('');
      setConfirmPassword('');
      setHasPassword(true);
      setSuccessMessage('Password updated successfully. Redirecting to your profile…');
      redirectTimeoutRef.current = setTimeout(() => {
        router.push('/client/profile');
        router.refresh();
      }, 1000);
    } catch {
      setErrorMessage('Network error while updating password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendResetEmail = async () => {
    if (!userEmail) {
      setErrorMessage('No email address is associated with this account.');
      return;
    }
    setIsSendingReset(true);
    setSuccessMessage('');
    setErrorMessage('');
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        setErrorMessage(error.message || 'Could not send reset email.');
        return;
      }
      setSuccessMessage(`A password reset link has been sent to ${userEmail}.`);
    } catch {
      setErrorMessage('Network error while sending reset email.');
    } finally {
      setIsSendingReset(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[640px]">
        <div className="mb-6">
          <h1 className="font-serif text-4xl font-bold leading-tight tracking-tight text-[var(--color-ink)]">
            Change password
          </h1>
          <p className="mt-1 text-[15px] text-[var(--ink-muted)]">
            Update the password for your EventHub account.
          </p>
        </div>

        <div className="rounded-[4px] border border-gray-100/80 bg-white p-6 shadow-sm">
          {isLoading ? (
            <p className="text-sm text-[var(--ink-muted)]">Loading account security settings…</p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {!hasPassword && (
                <div className="rounded-[4px] border border-[var(--color-primary)]/20 bg-[var(--color-primary-tint)]/50 p-4 text-sm text-[var(--color-ink)]">
                  <p>
                    Your account currently signs in with an external provider (such as Google).
                    You can set a password below or send a reset link to your email.
                  </p>
                  <button
                    type="button"
                    disabled={isSendingReset}
                    onClick={handleSendResetEmail}
                    className="mt-3 inline-flex h-10 items-center justify-center border border-[var(--color-primary)] px-4 text-xs font-medium text-[var(--color-primary)] transition-colors hover:bg-[var(--color-primary-tint)] disabled:opacity-60"
                  >
                    {isSendingReset ? 'Sending…' : 'Send password reset email'}
                  </button>
                </div>
              )}

              <div>
                <label
                  htmlFor="new-password"
                  className="mb-2 block text-sm font-medium text-[var(--color-ink)]"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showNewPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    className="h-[49px] w-full border border-[var(--line)] px-4 pr-12 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-ink)] focus:outline-none"
                  >
                    {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-2 block text-sm font-medium text-[var(--color-ink)]"
                >
                  Confirm new password
                </label>
                <div className="relative">
                  <input
                    id="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Re-enter your new password"
                    className="h-[49px] w-full border border-[var(--line)] px-4 pr-12 text-sm text-[var(--color-ink)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--color-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)] hover:text-[var(--color-ink)] focus:outline-none"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {errorMessage && (
                <p role="alert" className="text-sm text-red-600">
                  {errorMessage}
                </p>
              )}
              {successMessage && (
                <p role="status" className="text-sm text-[var(--color-primary)]">
                  {successMessage}
                </p>
              )}

              <div className="flex items-center gap-4 pt-2">
                <PrimaryButton type="submit" disabled={isSubmitting} className="h-11 px-6">
                  {isSubmitting ? 'Updating…' : 'Update password'}
                </PrimaryButton>
                <button
                  type="button"
                  onClick={() => router.push('/client/profile')}
                  className="text-sm font-medium text-[var(--ink-muted)] hover:text-[var(--color-ink)]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
