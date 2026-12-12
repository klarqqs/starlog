'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Row, Switch, Text, Tooltip, TooltipTrigger } from '@umami/react-zen';
import { useState } from 'react';
import { useUnsavedWarning } from '@/app/(main)/settings/unsaved';
import { useConfig, useMessages, useTwoFactorStatusQuery, useUpdateQuery } from '@/components/hooks';
import { TwoFactorDisableModal } from '@/components/modals/TwoFactorDisableModal';
import { TwoFactorSetupModal } from '@/components/modals/TwoFactorSetupModal';
import { setClientAuthToken } from '@/lib/client';

export function UserSecurityPage() {
  const { t, labels, messages, getErrorMessage } = useMessages();
  const { cloudMode } = useConfig();
  const { data: status, isLoading } = useTwoFactorStatusQuery(true);
  const queryClient = useQueryClient();
  const { mutateAsync, error, isPending } = useUpdateQuery('/me/password');
  const [showSetup, setShowSetup] = useState(false);
  const [showDisable, setShowDisable] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [localError, setLocalError] = useState('');
  const dirty = !!(currentPassword || newPassword || confirmPassword);
  useUnsavedWarning(dirty && !cloudMode);

  const isEnabled = status?.isEnabled ?? false;
  const isRequired = status?.isRequired ?? false;
  const isConfigured = status?.isConfigured;
  const showConfigurationError = isConfigured === false;

  const handleToggle = (value: boolean) => {
    if (value) setShowSetup(true);
    else setShowDisable(true);
  };

  const discard = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setLocalError('');
    setNotice('');
  };

  const save = async () => {
    setLocalError('');
    if (!currentPassword || !newPassword || !confirmPassword) {
      setLocalError('Required');
      return;
    }
    if (newPassword.length < 8) {
      setLocalError(t(messages.minPasswordLength, { n: '8' }));
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError(t(messages.noMatchPassword));
      return;
    }
    await mutateAsync(
      { currentPassword, newPassword },
      {
        onSuccess: async ({ token }) => {
          if (token) setClientAuthToken(token);
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
          setLocalError('');
          setNotice('Saved');
          window.setTimeout(() => setNotice(''), 1000);
        },
      },
    );
  };

  if (isLoading) return null;

  return (
    <div className="stellog-settings">
      <header className="stellog-settings-head">
        <h1>Password</h1>
        <p>Change the password you use to sign in.</p>
      </header>
      {!cloudMode && (
        <section className="stellog-card stellog-settings-card">
          <PasswordRow label="Current password" hint="The password you use now." value={currentPassword} autoComplete="current-password" onChange={setCurrentPassword} />
          <PasswordRow label="New password" hint="At least 8 characters." value={newPassword} autoComplete="new-password" onChange={setNewPassword} />
          <PasswordRow label="Confirm password" hint="Repeat the new password." value={confirmPassword} autoComplete="new-password" onChange={setConfirmPassword} />
        </section>
      )}
      <section className="stellog-card stellog-settings-card">
        <div className="stellog-settings-row">
          <div>
            <h3>{t(labels.twoFactorAuth)}</h3>
            <p>
              {showConfigurationError
                ? t(messages.twoFactorErrorNotConfigured)
                : isEnabled
                  ? t(messages.twoFactorActiveDescription)
                  : t(messages.twoFactorUserDescription)}
            </p>
          </div>
          {isConfigured === true && (
            <TwoFactorControl
              enabled={isEnabled}
              required={isRequired}
              label={t(labels.twoFactorEnable)}
              requiredMessage={t(messages.twoFactorRequiredMessage)}
              onChange={handleToggle}
            />
          )}
        </div>
      </section>
      {!cloudMode && (dirty || notice) && (
        <div className="stellog-savebar" role="status">
          <span>{notice && !dirty ? 'Saved' : 'Unsaved changes'}</span>
          {dirty && (
            <span>
              <button type="button" className="stellog-pill" onClick={discard}>
                Discard
              </button>
              <button type="button" className="stellog-pill is-primary" disabled={isPending} onClick={save}>
                Save changes
              </button>
            </span>
          )}
        </div>
      )}
      {(localError || error) && <p className="stellog-settings-error">{localError || getErrorMessage(error)}</p>}
      {showSetup && (
        <TwoFactorSetupModal
          required={false}
          onClose={() => {
            setShowSetup(false);
            queryClient.invalidateQueries({ queryKey: ['2fa-status'] });
          }}
        />
      )}
      {showDisable && (
        <TwoFactorDisableModal
          onClose={() => setShowDisable(false)}
          onSuccess={() => {
            setShowDisable(false);
            queryClient.invalidateQueries({ queryKey: ['2fa-status'] });
          }}
        />
      )}
    </div>
  );
}

function PasswordRow({
  label,
  hint,
  value,
  autoComplete,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  autoComplete: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="stellog-settings-row">
      <div>
        <h3>{label}</h3>
        <p>{hint}</p>
      </div>
      <input
        className="stellog-settings-input"
        type="password"
        aria-label={label}
        autoComplete={autoComplete}
        value={value}
        onChange={event => onChange(event.target.value)}
      />
    </div>
  );
}

function TwoFactorControl({
  enabled,
  required,
  label,
  requiredMessage,
  onChange,
}: {
  enabled: boolean;
  required: boolean;
  label: string;
  requiredMessage: string;
  onChange: (value: boolean) => void;
}) {
  const control = (
    <Row alignItems="center" gap="3">
      <Switch isSelected={enabled} isDisabled={enabled && required} onChange={onChange} />
      <Text>{label}</Text>
    </Row>
  );
  if (enabled && required) {
    return (
      <TooltipTrigger>
        {control}
        <Tooltip>{requiredMessage}</Tooltip>
      </TooltipTrigger>
    );
  }
  return control;
}
