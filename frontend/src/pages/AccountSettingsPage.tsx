import { useState } from 'react';
import { Banner, PageHeader } from '../components/ui';
import { useSession } from '../state/session';
import { Select } from '../components/ui/controls';
import { useTheme } from '../state/theme';

export function AccountSettingsPage() {
  const session = useSession();
  const { preference, setPreference } = useTheme();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword || newPassword.length < 12) {
      setMessage('The new passwords must match and be at least 12 characters long.');
      return;
    }
    const ok = await session.changePassword(currentPassword, newPassword);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setMessage(
      ok
        ? 'Password changed.'
        : 'Could not change the password. Check your current password or session.',
    );
  };
  return (
    <>
      <PageHeader title={'Account settings'} />
      <section className="card">
        <dl className="kv">
          <dt>{'Username'}</dt>
          <dd>{session.identity?.username ?? '—'}</dd>
          <dt>{'Role'}</dt>
          <dd>{session.identity?.role ?? session.workspace ?? '—'}</dd>
        </dl>
      </section>
      {session.identity ? (
        <form className="card top-gap" onSubmit={(event) => void submit(event)}>
          <h2>{'Change password'}</h2>
          <label className="field">
            <span className="label">{'Current password'}</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">{'New password'}</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">{'Confirm new password'}</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn btn-primary">
            {'Change password'}
          </button>
        </form>
      ) : null}
      {message ? <Banner tone="info">{message}</Banner> : null}
      <section className="card top-gap">
        <label className="field">
          <span className="label">{'Appearance'}</span>
          <Select
            value={preference}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'system' || value === 'light' || value === 'dark') setPreference(value);
            }}
          >
            <option value="system">{'System'}</option>
            <option value="light">{'Light'}</option>
            <option value="dark">{'Dark'}</option>
          </Select>
        </label>
      </section>
    </>
  );
}
