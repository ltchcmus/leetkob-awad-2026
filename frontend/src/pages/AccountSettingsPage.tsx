import { useState } from 'react';
import { Banner, PageHeader } from '../components/ui';
import { useSession, useWorkspaceCopy } from '../state/session';
import { Select } from '../components/ui/controls';
import { useTheme } from '../state/theme';

export function AccountSettingsPage() {
  const session = useSession();
  const copy = useWorkspaceCopy();
  const { preference, setPreference } = useTheme();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword || newPassword.length < 12) {
      setMessage(
        copy(
          'Mật khẩu mới phải khớp và có ít nhất 12 ký tự.',
          'The new passwords must match and be at least 12 characters long.',
        ),
      );
      return;
    }
    const ok = await session.changePassword(currentPassword, newPassword);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setMessage(
      ok
        ? copy('Đã đổi mật khẩu.', 'Password changed.')
        : copy(
            'Không đổi được mật khẩu; kiểm tra mật khẩu hiện tại hoặc phiên.',
            'Could not change the password. Check your current password or session.',
          ),
    );
  };
  return (
    <>
      <PageHeader title={copy('Cài đặt tài khoản', 'Account settings')} />
      <section className="card">
        <dl className="kv">
          <dt>{copy('Tên đăng nhập', 'Username')}</dt>
          <dd>{session.identity?.username ?? '—'}</dd>
          <dt>{copy('Vai trò', 'Role')}</dt>
          <dd>{session.identity?.role ?? session.workspace ?? '—'}</dd>
        </dl>
      </section>
      {session.identity ? (
        <form className="card top-gap" onSubmit={(event) => void submit(event)}>
          <h2>{copy('Đổi mật khẩu', 'Change password')}</h2>
          <label className="field">
            <span className="label">{copy('Mật khẩu hiện tại', 'Current password')}</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">{copy('Mật khẩu mới', 'New password')}</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">{copy('Xác nhận mật khẩu mới', 'Confirm new password')}</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn btn-primary">
            {copy('Đổi mật khẩu', 'Change password')}
          </button>
        </form>
      ) : null}
      {message ? <Banner tone="info">{message}</Banner> : null}
      <section className="card top-gap">
        <label className="field">
          <span className="label">{copy('Giao diện', 'Appearance')}</span>
          <Select
            value={preference}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'system' || value === 'light' || value === 'dark') setPreference(value);
            }}
          >
            <option value="system">{copy('Hệ thống', 'System')}</option>
            <option value="light">{copy('Sáng', 'Light')}</option>
            <option value="dark">{copy('Tối', 'Dark')}</option>
          </Select>
        </label>
      </section>
    </>
  );
}
