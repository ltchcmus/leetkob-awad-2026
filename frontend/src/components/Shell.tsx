import { useState, type ReactNode } from 'react';
import { ROUTES } from '../state/router';
import { useSession, type Workspace } from '../state/session';
import { Badge } from './ui';

const WS_LABEL: Record<Workspace, string> = {
  ta: 'Trợ giảng',
  student: 'Sinh viên',
  admin: 'Quản trị',
};

export function Shell({
  route,
  navigate,
  children,
}: {
  route: string;
  navigate: (to: string) => void;
  children: ReactNode;
}) {
  const session = useSession();
  const [menu, setMenu] = useState(false);
  const connected = session.conn === 'accepted' && session.client !== null;
  const items = ROUTES.filter(
    (r) => r.workspace === 'any' || (connected && r.workspace === session.workspace),
  );
  const current = ROUTES.find((r) => r.path === route);

  const logout = () => {
    if (
      session.isDirty() &&
      !window.confirm('Có bản nháp chưa gửi sẽ bị xoá khi ngắt kết nối. Tiếp tục?')
    ) {
      return;
    }
    session.logout();
    navigate('/connect');
  };

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Bỏ qua điều hướng
      </a>
      <aside className={menu ? 'sidebar open' : 'sidebar'}>
        <div className="sidebar-head">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              &lt;/&gt;
            </span>
            <span>
              LeeTKOB
              <small>C++ classroom judge</small>
            </span>
          </div>
          <button
            type="button"
            className="menu-btn"
            aria-expanded={menu}
            aria-controls="nav"
            onClick={() => setMenu((v) => !v)}
          >
            ☰ Menu
          </button>
        </div>
        <nav id="nav" aria-label="Điều hướng chính" className="nav">
          {items.map((r, i) => {
            const prev = items[i - 1];
            const heading =
              !prev || prev.workspace !== r.workspace
                ? r.workspace === 'any'
                  ? r.path === '/help'
                    ? 'Chung'
                    : 'Phiên'
                  : WS_LABEL[r.workspace]
                : null;
            return (
              <div key={r.path}>
                {heading ? <p className="nav-heading">{heading}</p> : null}
                <a
                  href={`#${r.path}`}
                  className={r.path === route ? 'nav-link active' : 'nav-link'}
                  aria-current={r.path === route ? 'page' : undefined}
                  onClick={() => setMenu(false)}
                >
                  <span aria-hidden="true" className="nav-icon">
                    {r.icon}
                  </span>
                  {r.label}
                </a>
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <small>Token chỉ lưu trong bộ nhớ tab này. Không localStorage, không URL.</small>
        </div>
      </aside>
      <div className="main-col">
        <header className="topbar">
          <span className="muted">LeeTKOB / {current?.label ?? '…'}</span>
          <div className="topbar-right">
            {session.workspace ? (
              <Badge tone="gray" title="Workspace do bạn tự chọn, không phải danh tính đã xác minh">
                Workspace: {WS_LABEL[session.workspace]} (tự chọn)
              </Badge>
            ) : null}
            <ConnBadge />
            {connected ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>
                Ngắt kết nối
              </button>
            ) : null}
          </div>
        </header>
        <main id="main" className="page" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}

function ConnBadge() {
  const { conn } = useSession();
  switch (conn) {
    case 'accepted':
      return (
        <Badge tone="green" icon="✓" title="Server chấp nhận token; không xác nhận role">
          Token được server chấp nhận
        </Badge>
      );
    case 'checking':
      return (
        <Badge tone="blue" icon="…">
          Đang kiểm tra token
        </Badge>
      );
    case 'rejected':
    case 'expired':
      return (
        <Badge tone="red" icon="✕">
          Token bị từ chối (401)
        </Badge>
      );
    case 'error':
      return (
        <Badge tone="amber" icon="!">
          Chưa kết nối
        </Badge>
      );
    default:
      return (
        <Badge tone="gray" icon="○">
          Chưa kết nối
        </Badge>
      );
  }
}
