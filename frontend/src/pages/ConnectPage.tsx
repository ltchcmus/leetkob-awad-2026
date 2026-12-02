import { useEffect, useState, type FormEvent } from 'react';
import { Banner, Spinner } from '../components/ui';
import { defaultRoute } from '../state/router';
import { useSession, type Workspace } from '../state/session';

const OPTIONS: { value: Workspace; title: string; text: string }[] = [
  { value: 'ta', title: 'Trợ giảng (TA)', text: 'Tạo lab, kiểm duyệt từng constraint, công bố.' },
  { value: 'student', title: 'Sinh viên', text: 'Nộp C++, theo dõi kết quả judge.' },
  { value: 'admin', title: 'Quản trị', text: 'Chỉ thông tin hệ thống; không có API quản trị.' },
];

export function ConnectPage({ navigate }: { navigate: (to: string) => void }) {
  const session = useSession();
  const [workspace, setWorkspace] = useState<Workspace>(session.workspace ?? 'ta');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
      !window.confirm('Chuyển tài khoản sẽ xoá bản nháp chưa gửi trong phiên hiện tại. Tiếp tục?')
    ) {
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
        <div className="brand brand-dark">
          <span className="mark" aria-hidden="true">
            &lt;/&gt;
          </span>
          <span>LeeTKOB</span>
        </div>
        <h1>Kết nối tài khoản</h1>
        <p className="muted">Đăng nhập bằng tài khoản LeeTKOB. Quyền được xác nhận bởi server.</p>

        <label className="row small">
          <input type="checkbox" checked={legacy} onChange={(e) => setLegacy(e.target.checked)} />{' '}
          Dùng bearer console legacy
        </label>

        {legacy ? (
          <fieldset className="ws-picker">
            <legend>Workspace (bạn tự chọn)</legend>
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
                <span>
                  <strong>{o.title}</strong>
                  <small>{o.text}</small>
                </span>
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
              placeholder="Dán token (không hiển thị)"
              aria-describedby="token-help"
            />
          </label>
        ) : (
          <>
            <label className="field">
              <span className="label">Tên đăng nhập</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label className="field">
              <span className="label">Mật khẩu</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
          </>
        )}
        <p id="token-help" className="hint">
          {legacy
            ? 'Bearer token chỉ dùng cho console legacy.'
            : 'Cookie phiên HttpOnly và CSRF do server cấp; không lưu mật khẩu hoặc token trong localStorage.'}
        </p>

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={busy || (legacy ? token.trim() === '' : !username || !password)}
        >
          {busy ? <Spinner label="Đang kiểm tra…" /> : legacy ? 'Mở workspace' : 'Đăng nhập'}
        </button>

        <div aria-live="polite">
          {session.conn === 'rejected' || session.conn === 'expired' || session.conn === 'error' ? (
            <div className="banner banner-error" role="alert">
              <strong>Không thể mở workspace</strong>
              <p>{session.note}</p>
            </div>
          ) : null}
          {connected ? (
            <Banner tone="success" title="Đã kết nối">
              {session.note}
            </Banner>
          ) : null}
        </div>
      </form>
      <p className="muted small connect-foot">
        Mẹo quay demo: mở mỗi tài khoản trong một tab trình duyệt riêng và tự dán token. Không để
        token xuất hiện trong video.
      </p>
    </div>
  );
}
