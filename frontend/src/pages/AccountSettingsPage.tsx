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
      setMessage('Mật khẩu mới phải khớp và có ít nhất 12 ký tự.');
      return;
    }
    const ok = await session.changePassword(currentPassword, newPassword);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setMessage(
      ok
        ? 'Đã đổi mật khẩu và xoay phiên hiện tại.'
        : 'Không đổi được mật khẩu; kiểm tra mật khẩu hiện tại hoặc phiên.',
    );
  };
  return (
    <>
      <PageHeader
        crumb="Tài khoản"
        title="Cài đặt tài khoản"
        subtitle="Thông tin do server xác nhận; mật khẩu không được lưu tại trình duyệt."
      />
      <section className="card">
        <dl className="kv">
          <dt>Tên đăng nhập</dt>
          <dd>{session.identity?.username ?? 'Legacy bearer console'}</dd>
          <dt>Vai trò</dt>
          <dd>{session.identity?.role ?? session.workspace ?? '—'}</dd>
        </dl>
      </section>
      {session.identity ? (
        <form className="card top-gap" onSubmit={(event) => void submit(event)}>
          <h2>Đổi mật khẩu</h2>
          <label className="field">
            <span className="label">Mật khẩu hiện tại</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">Mật khẩu mới</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="label">Xác nhận mật khẩu mới</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn btn-primary">
            Đổi mật khẩu
          </button>
        </form>
      ) : (
        <Banner tone="info">Legacy bearer không có password settings qua UI này.</Banner>
      )}
      {message ? <Banner tone="info">{message}</Banner> : null}
      <section className="card top-gap">
        <label className="field">
          <span className="label">Giao diện</span>
          <Select
            value={preference}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'system' || value === 'light' || value === 'dark') setPreference(value);
            }}
          >
            <option value="system">Hệ thống</option>
            <option value="light">Sáng</option>
            <option value="dark">Tối</option>
          </Select>
        </label>
      </section>
    </>
  );
}
