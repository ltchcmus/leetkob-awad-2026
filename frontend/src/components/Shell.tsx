import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Menu, PanelLeft, X } from 'lucide-react';
import { ROUTES } from '../state/router';
import { useSession, type Workspace } from '../state/session';
import { Badge } from './ui';
import { BrandLogo, Button } from './ui/controls';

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
  const drawer = useRef<HTMLDialogElement>(null);
  const studentWork = route === '/student/work';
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

  const sidebar = (
    <aside className={menu ? 'sidebar open' : 'sidebar'}>
      <div className="sidebar-head">
        <BrandLogo />
        {studentWork ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label="Đóng"
            onClick={() => drawer.current?.close()}
          >
            <X size={16} aria-hidden="true" />
          </Button>
        ) : (
          <button
            type="button"
            className="menu-btn"
            aria-expanded={menu}
            aria-controls="nav"
            onClick={() => setMenu((v) => !v)}
          >
            <Menu size={17} aria-hidden="true" /> Menu
          </button>
        )}
      </div>
      <nav id="nav" aria-label="Điều hướng chính" className="nav">
        {items.map((r, i) => {
          const Icon = r.icon;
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
                onClick={() => {
                  setMenu(false);
                  drawer.current?.close();
                }}
              >
                <Icon aria-hidden="true" size={17} className="nav-icon" />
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
  );

  return (
    <div className={studentWork ? 'shell sw-shell' : 'shell'}>
      <a className="skip-link" href="#main">
        Bỏ qua điều hướng
      </a>
      {studentWork ? (
        <dialog
          className="sw-drawer"
          ref={drawer}
          id="sw-drawer"
          aria-label="Menu điều hướng"
          onClick={(event) => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          {sidebar}
        </dialog>
      ) : (
        sidebar
      )}
      <div className="main-col">
        <header className="topbar">
          <div className="app-container topbar-inner">
            {studentWork ? (
              <div className="sw-header-brand">
                <Button
                  size="icon"
                  aria-label="Mở menu"
                  aria-haspopup="dialog"
                  aria-controls="sw-drawer"
                  onClick={() => drawer.current?.showModal()}
                >
                  <PanelLeft size={17} aria-hidden="true" />
                </Button>
                <BrandLogo />
              </div>
            ) : (
              <div className="topbar-title">
                <BrandLogo />
                <span>{current?.label}</span>
              </div>
            )}
            <div className="topbar-right">
              {connected && session.workspace ? (
                <details className="session-menu">
                  <summary>
                    <span className="session-dot" aria-hidden="true" />
                    <span>
                      {session.identity?.displayName ??
                        `Workspace: ${WS_LABEL[session.workspace]} (tự chọn)`}
                    </span>
                    <ChevronDown size={14} aria-hidden="true" />
                  </summary>
                  <div className="session-menu-panel">
                    <ConnBadge />
                    <p>
                      {session.identity ? `Vai trò: ${WS_LABEL[session.workspace]}` : session.note}
                    </p>
                  </div>
                </details>
              ) : null}
              {!connected && <ConnBadge />}
              {connected ? (
                <Button size="sm" variant="ghost" onClick={logout}>
                  Ngắt kết nối
                </Button>
              ) : null}
            </div>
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
