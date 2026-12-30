'use client';

import { useEffect, useRef, useState, type ComponentType } from 'react';
import { profileStore, useVendorProfile } from '../profile/store';
import { fetchRequests, RequestError, type Action, type LiveRequest } from './client';

const EXPIRY_GRACE_MS = 100;
const MAX_TIMER_MS = 2_147_483_647;

type Props = {
  id?: string;
  view: ComponentType<{ requests: LiveRequest[]; decide: (action: Action) => void }>;
};

export function LiveRequests(props: Props) {
  const { session, profile, error } = useVendorProfile();
  if (!profile) return error
    ? <p role="alert">{error} <button className="underline" onClick={profileStore.load}>Retry</button></p>
    : <p role="status">Loading requests…</p>;

  // Remount to discard rows, dialogs and pending work on identity or route changes.
  return <SessionRequests key={session + ':' + profile.vendorId + ':' + props.id}
    {...props} vendorId={profile.vendorId} session={session} />;
}

function SessionRequests({ id, vendorId, session, view: View }: Props & { vendorId: string; session: number }) {
  const [rows, setRows] = useState<LiveRequest[]>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const mutation = useRef<AbortController | null>(null);

  function reload() {
    setRows(undefined);
    setError('');
    setRevision(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const current = await fetchRequests(vendorId, signal, id);
        const history = id ? await fetchRequests(vendorId, signal) : [];
        if (!signal.aborted) setRows([...current, ...history.filter(row => row.id !== id && row.status !== 'pending')]);
      } catch (failure) {
        if (signal.aborted) return;
        if (failure instanceof RequestError && [401, 403, 409].includes(failure.status)) {
          setError('Session or access changed. Reload your profile.');
        } else {
          setError(failure instanceof RequestError && [400, 404].includes(failure.status)
            ? 'Request not found.' : 'Could not load package requests.');
        }
      }
    }
    void read();
    return () => {
      controller.abort();
      mutation.current?.abort();
    };
  }, [vendorId, id, revision]);

  useEffect(() => {
    if (!rows) return;
    const now = Date.now();
    const next = rows.reduce((time, row) => row.status === 'pending' && row.expires && row.expires > now
      ? Math.min(time, row.expires) : time, Infinity);
    if (Number.isFinite(next)) {
      const timer = window.setTimeout(reload, Math.min(next - now + EXPIRY_GRACE_MS, MAX_TIMER_MS));
      return () => window.clearTimeout(timer);
    }
  }, [rows]);

  async function decide(action: Action) {
    const owner = profileStore.snapshot();
    if (!id || mutation.current || owner.session !== session || owner.profile?.vendorId !== vendorId) return;
    const controller = new AbortController();
    mutation.current = controller;
    setRows(undefined);
    setNotice('');
    try {
      await fetchRequests(vendorId, controller.signal, id, action);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setNotice(failure instanceof RequestError && failure.status === 409
        ? 'The request changed, is no longer eligible or the date is unavailable.'
        : 'Could not confirm your decision. Check the current status before trying again.');
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) reload();
    }
  }

  return <>
    {notice && <p role="alert" className="text-sm text-red-700">{notice}</p>}
    {error ? <p role="alert">{error} <button className="underline" onClick={profileStore.load}>Retry</button></p>
      : rows ? <View requests={rows} decide={decide} /> : <p role="status">Loading requests…</p>}
  </>;
}
