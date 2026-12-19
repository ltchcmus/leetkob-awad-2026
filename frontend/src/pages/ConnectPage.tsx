import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Spinner } from '../components/ui';
import { defaultRoute } from '../state/router';
import { useSession, useWorkspaceCopy, type Workspace } from '../state/session';

const OPTIONS: { value: Workspace; title: string; english: string }[] = [
  { value: 'ta', title: 'Trợ giảng (TA)', english: 'Teaching assistant (TA)' },
  { value: 'student', title: 'Sinh viên', english: 'Student' },
  { value: 'admin', title: 'Quản trị', english: 'Admin' },
];

export function ConnectPage({ navigate }: { navigate: (to: string) => void }) {
  const session = useSession();
  const copy = useWorkspaceCopy();
  const [workspace, setWorkspace] = useState<Workspace>(session.workspace ?? 'ta');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [registrationMessage, setRegistrationMessage] = useState('');
  const [legacy, setLegacy] = useState(true);
  const busy = session.conn === 'checking';
  const connected = session.conn === 'accepted';

  useEffect(() => {
    if (!legacy && session.conn === 'accepted' && session.identity) {
      navigate(defaultRoute(session.identity.role));
    }
  }, [legacy, navigate, session.conn, session.identity]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (
      connected &&
      session.isDirty() &&
      !window.confirm(
        copy(
          'Chuyển tài khoản sẽ xoá bản nháp chưa gửi trong phiên hiện tại. Tiếp tục?',
          'Switching accounts will discard unsent drafts. Continue?',
        ),
      )
    ) {
      return;
    }
    if (registering) {
      if (password !== confirmPassword || password.length < 12 || !displayName.trim()) {
        setRegistrationMessage(
          copy(
            'Kiểm tra display name, xác nhận mật khẩu và mật khẩu tối thiểu 12 ký tự.',
            'Enter a display name and a matching password of at least 12 characters.',
          ),
        );
        return;
      }
      const ok = await session.register(username, password, displayName.trim());
      setPassword('');
      setConfirmPassword('');
      setRegistrationMessage(
        ok
          ? copy(
              'Đăng ký Student thành công. Hãy đăng nhập.',
              'Student registration complete. Sign in to continue.',
            )
          : copy(
              'Đăng ký bị từ chối hoặc hiện chưa được bật.',
              'Registration was denied or is disabled.',
            ),
      );
      if (ok) {
        setRegistering(false);
        setDisplayName('');
      }
      return;
    }
    const ok = legacy
      ? await session.connect(workspace, token)
      : await session.login(username, password);
    if (ok) {
      setToken('');
      setPassword('');
      if (legacy) navigate(defaultRoute(session.workspace ?? workspace));
    }
  };

  return (
    <div className="connect-wrap">
      <form className="card connect-card" onSubmit={submit} autoComplete="off">
        <h1>{copy('Kết nối tài khoản', 'Connect account')}</h1>

        <label className="row small">
          <input type="checkbox" checked={legacy} onChange={(e) => setLegacy(e.target.checked)} />{' '}
          {copy('Dùng bearer console legacy', 'Use legacy bearer console')}
        </label>

        {legacy ? (
          <fieldset className="ws-picker">
            <legend>{copy('Workspace (bạn tự chọn)', 'Workspace (select a role)')}</legend>
            {OPTIONS.map((o) => (
              <label
                key={o.value}
                className={workspace === o.value ? 'ws-option selected' : 'ws-option'}
              >
                <input
                  type="radio"
                  name="workspace"
                  value={o.value}
                  checked={workspace === o.value}
                  onChange={() => setWorkspace(o.value)}
                />
                <strong>{copy(o.title, o.english)}</strong>
              </label>
            ))}
          </fieldset>
        ) : null}

        {legacy ? (
          <label className="field">
            <span className="label">Bearer token</span>
            <input
              type="password"
              name="leetkob-token"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder={copy('Dán token', 'Paste token')}
            />
          </label>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setRegistering((value) => !value);
                setRegistrationMessage('');
              }}
            >
              {registering
                ? copy('Quay lại đăng nhập', 'Back to sign in')
                : copy('Đăng ký Student', 'Register as a student')}
            </button>
            <label className="field">
              <span className="label">{copy('Tên đăng nhập', 'Username')}</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            {registering ? (
              <label className="field">
                <span className="label">{copy('Tên hiển thị', 'Display name')}</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  autoComplete="name"
                  required
                />
              </label>
            ) : null}
            <label className="field">
              <span className="label">{copy('Mật khẩu', 'Password')}</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            {registering ? (
              <label className="field">
                <span className="label">{copy('Xác nhận mật khẩu', 'Confirm password')}</span>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>
            ) : null}
          </>
        )}

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={
            busy ||
            (legacy
              ? token.trim() === ''
              : !username || !password || (registering && (!displayName || !confirmPassword)))
          }
        >
          {busy ? (
            <Spinner label={copy('Đang kiểm tra…', 'Checking…')} />
          ) : legacy ? (
            copy('Mở workspace', 'Open workspace')
          ) : registering ? (
            copy('Đăng ký Student', 'Register as a student')
          ) : (
            copy('Đăng nhập', 'Sign in')
          )}
        </button>

        <div aria-live="polite">
          {session.conn === 'rejected' || session.conn === 'expired' || session.conn === 'error' ? (
            <div className="banner banner-error" role="alert">
              <strong>{copy('Không thể mở workspace', 'Could not open workspace')}</strong>
              <p>{session.note}</p>
            </div>
          ) : null}
          {connected ? <Banner tone="success">{copy('Đã kết nối', 'Connected')}</Banner> : null}
          {registrationMessage ? <Banner tone="info">{registrationMessage}</Banner> : null}
        </div>
      </form>
    </div>
  );
}
