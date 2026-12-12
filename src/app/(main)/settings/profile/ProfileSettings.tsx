'use client';

import { useEffect, useMemo, useState } from 'react';
import { useUnsavedWarning } from '@/app/(main)/settings/unsaved';
import { useApi, useLoginQuery, useTimezone } from '@/components/hooks';
import { Lock } from '@/components/icons';
import { DATE_RANGE_CONFIG, DEFAULT_DATE_RANGE_VALUE } from '@/lib/constants';
import { getTimezone } from '@/lib/date';
import { rememberDateRange } from '@/lib/dashboard-date';
import { signOut } from '@/lib/sign-out';
import { getItem, setItem } from '@/lib/storage';
import { accountRole } from '@/stellog/project-nav';
import { setDateRangeValue, setUser } from '@/store/app';

const RANGES = [
  { value: '30day', label: 'Last 30 days' },
  { value: '7day', label: 'Last 7 days' },
  { value: '24hour', label: 'Last 24 hours' },
];
const TIMEZONE_MODE = 'stellog.timezone-mode';

export function ProfileSettings() {
  const { user } = useLoginQuery();
  const { post } = useApi();
  const { timezone, saveTimezone } = useTimezone();
  const zones = useMemo(
    () => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC']),
    [],
  );
  const username = user?.username || '';
  const displayName = user?.displayName || '';
  const logoUrl = user?.logoUrl || '';
  const saved = useMemo(
    () => readSaved({ username, displayName, logoUrl }, timezone),
    [username, displayName, logoUrl, timezone],
  );
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const dirty = !sameDraft(draft, saved);
  useUnsavedWarning(dirty);

  useEffect(() => {
    setDraft(saved);
  }, [saved]);

  if (!user) return null;

  const initials = (user.displayName || user.username || '?').trim().slice(0, 2).toUpperCase();
  const set = (patch: Partial<Draft>) => {
    setNotice('');
    setError('');
    setDraft(current => ({ ...current, ...patch }));
  };

  const discard = () => {
    setDraft(saved);
    setNotice('');
    setError('');
  };

  const save = async () => {
    setPending(true);
    setError('');
    try {
      const profileChanged =
        draft.username !== saved.username ||
        draft.displayName !== saved.displayName ||
        draft.logoUrl !== saved.logoUrl;
      if (profileChanged) {
        const updated = await post('/me', {
          username: draft.username,
          displayName: draft.displayName,
          logoUrl: draft.logoUrl,
        });
        setUser({ ...user, ...updated });
      }
      rememberDateRange(draft.range);
      setDateRangeValue(draft.range);
      if (draft.zone === '__auto__') {
        saveTimezone(getTimezone());
        setItem(TIMEZONE_MODE, 'auto');
      } else {
        saveTimezone(draft.zone);
        setItem(TIMEZONE_MODE, 'fixed');
      }
      setNotice('Saved');
      window.setTimeout(() => setNotice(''), 1000);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save those changes.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="stellog-settings">
      <header className="stellog-settings-head">
        <h1>Profile</h1>
        <p>Your name, photo, and the defaults Stellog uses.</p>
      </header>
      <section className="stellog-card stellog-settings-card">
        <div className="stellog-settings-row">
          <div>
            <h3>Photo</h3>
            <p>Shown on your account.</p>
          </div>
          <div className="stellog-settings-photo">
            {draft.logoUrl ? (
              <img className="stellog-avatar stellog-photo" src={draft.logoUrl} alt="" />
            ) : (
              <span className="stellog-avatar stellog-photo">{initials}</span>
            )}
            <label className="stellog-pill">
              Upload
              <input
                type="file"
                accept="image/*"
                hidden
                aria-label="Upload"
                onChange={async event => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  try {
                    set({ logoUrl: await shrinkPhoto(file) });
                  } catch (reason) {
                    setError(reason instanceof Error ? reason.message : 'Could not use that photo.');
                  }
                }}
              />
            </label>
          </div>
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Display name</h3>
            <p>How your name appears in Stellog.</p>
          </div>
          <input
            className="stellog-settings-input"
            aria-label="Display name"
            value={draft.displayName}
            onChange={event => set({ displayName: event.target.value })}
          />
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Username</h3>
            <p>Used to sign in.</p>
          </div>
          <input
            className="stellog-settings-input"
            aria-label="Username"
            value={draft.username}
            autoComplete="username"
            onChange={event => set({ username: event.target.value })}
          />
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Role</h3>
            <p>Set by your organization</p>
          </div>
          <span className="stellog-settings-lock">
            <Lock size={14} />
            {accountRole(user)}
          </span>
        </div>
      </section>
      <section className="stellog-card stellog-settings-card">
        <div className="stellog-settings-row">
          <div>
            <h3>Preferences</h3>
            <p>Defaults for the reports you open.</p>
          </div>
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Default date range</h3>
            <p>Used on every page until you pick another range.</p>
          </div>
          <select
            className="stellog-settings-select"
            aria-label="Default date range"
            value={draft.range}
            onChange={event => set({ range: event.target.value })}
          >
            {RANGES.map(item => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
            {!RANGES.some(item => item.value === draft.range) && (
              <option value={draft.range}>{draft.range}</option>
            )}
          </select>
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Time zone</h3>
            <p>Report times follow this zone.</p>
          </div>
          <select
            className="stellog-settings-select"
            aria-label="Time zone"
            value={draft.zone}
            onChange={event => set({ zone: event.target.value })}
          >
            <option value="__auto__">Automatic</option>
            <option value="UTC">UTC</option>
            {zones
              .filter(zone => zone !== 'UTC')
              .map(zone => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
          </select>
        </div>
        <div className="stellog-settings-row">
          <div>
            <h3>Sign out</h3>
            <p>End this session on this device.</p>
          </div>
          <button type="button" className="stellog-pill" onClick={() => signOut()}>
            Sign out
          </button>
        </div>
      </section>
      {(dirty || notice) && (
        <div className="stellog-savebar" role="status">
          <span>{notice && !dirty ? 'Saved' : 'Unsaved changes'}</span>
          {dirty && (
            <span>
              <button type="button" className="stellog-pill" onClick={discard}>
                Discard
              </button>
              <button type="button" className="stellog-pill is-primary" disabled={pending} onClick={save}>
                Save changes
              </button>
            </span>
          )}
        </div>
      )}
      {error && <p className="stellog-settings-error">{error}</p>}
    </div>
  );
}

type Draft = { username: string; displayName: string; logoUrl: string; range: string; zone: string };

function readSaved(user: { username?: string; displayName?: string | null; logoUrl?: string | null } | null, timezone: string): Draft {
  const storedRange = getItem(DATE_RANGE_CONFIG);
  const mode = getItem(TIMEZONE_MODE);
  const range = typeof storedRange === 'string' && storedRange ? storedRange : DEFAULT_DATE_RANGE_VALUE;
  const zone = mode === 'fixed' ? timezone : mode === 'auto' || timezone === getTimezone() ? '__auto__' : timezone;
  return {
    username: user?.username || '',
    displayName: user?.displayName || '',
    logoUrl: user?.logoUrl || '',
    range,
    zone,
  };
}

function sameDraft(left: Draft, right: Draft) {
  return (
    left.username === right.username &&
    left.displayName === right.displayName &&
    left.logoUrl === right.logoUrl &&
    left.range === right.range &&
    left.zone === right.zone
  );
}

async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const size = 48;
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not use that photo.');
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
  let quality = 0.6;
  let url = canvas.toDataURL('image/jpeg', quality);
  while (url.length > 2100 && quality > 0.25) {
    quality -= 0.1;
    url = canvas.toDataURL('image/jpeg', quality);
  }
  if (url.length > 2183) throw new Error('That photo is too large.');
  return url;
}
