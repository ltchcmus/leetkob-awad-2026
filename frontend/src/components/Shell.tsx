import { createContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Info, LogOut, X } from 'lucide-react';
import { ROUTES } from '../state/router';
import { usesEnglishWorkspace, useSession, type Workspace } from '../state/session';
import { BrandLogo, Button } from './ui/controls';
import { ThemeToggle } from './ui/ThemeToggle';

export const WorkspaceHeaderSlot = createContext<HTMLDivElement | null>(null);

const WS_LABEL: Record<Workspace, string> = {
  ta: 'Trợ giảng',
  student: 'Sinh viên',
  admin: 'Quản trị',
};

const ENGLISH_ROUTE_LABELS: Record<string, string> = {
  '/connect': 'Connect account',
  '/settings': 'Account settings',
  '/operations': 'System monitoring',
  '/help': 'Help',
  '/student/work': 'Student workspace',
  '/student/submissions': 'My submissions',
};

function MenuGlyph({ open }: { open: boolean }) {
  return (
    <svg
      className="motion-menu"
      data-open={open}
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden="true"
    >
      <path d="M2.5 4.5h13" />
      <path d="M2.5 9h13" />
      <path d="M2.5 13.5h13" />
    </svg>
  );
}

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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const backdropPointer = useRef<number | null>(null);
  const drawerVersion = useRef(0);
  const nav = useRef<HTMLElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const main = useRef<HTMLElement>(null);
  const studentWork = route === '/student/work';
  const adminPage = route === '/admin/info';
  const connected = session.conn === 'accepted' && session.client !== null;
  const english =
    route === '/connect' ||
    studentWork ||
    route === '/student/submissions' ||
    (connected && usesEnglishWorkspace(session.workspace));
  const items = ROUTES.filter(
    (r) =>
      !(r.path === '/operations' && connected && session.workspace !== 'admin') &&
      (r.workspace === 'any' || (connected && r.workspace === session.workspace)),
  );
  const current = ROUTES.find((r) => r.path === route);

  const closeDrawer = (destination?: string) => {
    const panel = drawer.current;
    if (!panel?.open) return;
    const version = ++drawerVersion.current;
    backdropPointer.current = null;
    panel.close();
    setDrawerOpen(false);
    if (!destination) return;

    // The native overlay remains in the top layer during its discrete exit transition.
    const transitions =
      panel
        .getAnimations?.()
        .filter(
          (animation) =>
            'transitionProperty' in animation && animation.transitionProperty === 'transform',
        ) ?? [];
    void Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => {
      if (drawer.current === panel && drawerVersion.current === version && !panel.open)
        navigate(destination);
    });
  };

  useLayoutEffect(() => {
    drawerVersion.current++;
    if (drawer.current?.open) {
      drawer.current.close();
      setDrawerOpen(false);
    }
  }, [route]);

  useLayoutEffect(() => {
    const sidebarNav = nav.current;
    const marker = indicator.current;
    if (!sidebarNav || !marker) return;
    let frame = 0;
    const move = () => {
      const active = sidebarNav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active || !sidebarNav.getClientRects().length) {
        delete sidebarNav.dataset.indicator;
        return;
      }
      const offset =
        active.getBoundingClientRect().top -
        sidebarNav.getBoundingClientRect().top +
        sidebarNav.scrollTop;
      marker.style.transform = `translateY(${offset}px) scaleY(${active.offsetHeight / 44})`;
      if (!sidebarNav.dataset.indicator) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          sidebarNav.dataset.indicator = 'ready';
        });
      }
    };
    move();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(move);
    observer?.observe(sidebarNav);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [route, drawerOpen, connected]);

  useEffect(() => {
    const content = main.current;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !content?.animate)
      return;
    const style = getComputedStyle(content);
    const duration = parseFloat(style.getPropertyValue('--dur-route'));
    const animation = content.animate(
      [
        { opacity: 0.65, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration, easing: style.getPropertyValue('--ease-out-quart').trim() },
    );
    return () => animation.cancel();
  }, [route]);

  const logout = () => {
    if (
      session.isDirty() &&
      !window.confirm(
        english
          ? 'Signing out will discard unsent drafts. Continue?'
          : 'Có bản nháp chưa gửi sẽ bị xoá khi ngắt kết nối. Tiếp tục?',
      )
    ) {
      return;
    }
    closeDrawer();
    session.logout();
    navigate('/connect');
  };

  const sidebar = (
    <aside className="sidebar">
      <div className="sidebar-head">
        <BrandLogo />
        <Button
          size="icon"
          variant="ghost"
          className="drawer-close"
          aria-label={english ? 'Close menu' : 'Đóng menu'}
          aria-controls="sidebar-drawer"
          onClick={() => closeDrawer()}
        >
          <X size={16} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </div>
      <nav
        id="nav"
        ref={nav}
        aria-label={english ? 'Main navigation' : 'Điều hướng chính'}
        className="nav"
      >
        <span className="sidebar-indicator" ref={indicator} aria-hidden="true" />
        {items.map((r, i) => {
          const Icon = r.icon;
          const prev = items[i - 1];
          const heading =
            !prev || prev.workspace !== r.workspace
              ? r.workspace === 'any'
                ? r.path === '/operations' || r.path === '/help'
                  ? english
                    ? 'System'
                    : 'Hệ thống'
                  : english
                    ? 'Session'
                    : 'Phiên'
                : r.workspace === 'ta'
                  ? 'Teaching assistant'
                  : english && r.workspace === 'student'
                    ? 'Student'
                    : WS_LABEL[r.workspace]
              : null;
          return (
            <div key={r.path} className="nav-group" data-order={Math.min(i, 7)}>
              {heading ? <p className="nav-heading">{heading}</p> : null}
              <a
                href={`#${r.path}`}
                className={r.path === route ? 'nav-link active' : 'nav-link'}
                aria-current={r.path === route ? 'page' : undefined}
                onClick={(event) => {
                  if (
                    !drawer.current?.open ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  if (r.path !== route) closeDrawer(r.path);
                }}
              >
                <Icon aria-hidden="true" size={17} className="nav-icon" />
                {english ? (ENGLISH_ROUTE_LABELS[r.path] ?? r.label) : r.label}
              </a>
            </div>
          );
        })}
      </nav>
      {connected && (
        <div className="sidebar-foot">
          <Button size="sm" variant="ghost" className="sidebar-logout" onClick={logout}>
            <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
            {english ? 'Sign out' : 'Đăng xuất'}
          </Button>
        </div>
      )}
    </aside>
  );

  return (
    <div className={studentWork ? 'shell sw-shell' : 'shell'} lang={english ? 'en' : undefined}>
      <a className="skip-link" href="#main">
        {english ? 'Skip to content' : 'Bỏ qua điều hướng'}
      </a>
      <dialog
        className="sw-drawer"
        ref={drawer}
        id="sidebar-drawer"
        aria-label={english ? 'Navigation menu' : 'Menu điều hướng'}
        onClose={(event) => {
          if (!event.currentTarget.open) setDrawerOpen(false);
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeDrawer();
        }}
        onPointerDown={(event) => {
          if (event.button === 0 && event.target === event.currentTarget)
            backdropPointer.current = event.pointerId;
        }}
        onPointerUp={(event) => {
          if (backdropPointer.current !== event.pointerId) return;
          backdropPointer.current = null;
          if (event.target === event.currentTarget) closeDrawer();
        }}
        onPointerCancel={(event) => {
          if (backdropPointer.current === event.pointerId) backdropPointer.current = null;
        }}
      >
        {sidebar}
      </dialog>
      <div className="main-col">
        <header className="topbar">
          <div className="app-container topbar-inner">
            <div className="topbar-title">
              <Button
                size="icon"
                className="drawer-toggle"
                aria-label={english ? 'Open menu' : 'Mở menu'}
                aria-haspopup="dialog"
                aria-controls="sidebar-drawer"
                aria-expanded={drawerOpen}
                onClick={() => {
                  if (!drawer.current || drawer.current.open) return;
                  drawerVersion.current++;
                  drawer.current.showModal();
                  setDrawerOpen(true);
                }}
              >
                <MenuGlyph open={drawerOpen} />
              </Button>
              <BrandLogo />
              {adminPage ? (
                <a
                  href="#/admin/info"
                  className="topbar-route-label admin-system-link"
                  aria-current="page"
                >
                  <Info size={14} strokeWidth={1.75} aria-hidden="true" /> Thông tin hệ thống
                </a>
              ) : (
                !studentWork &&
                route !== '/connect' &&
                route !== '/ta/overview' &&
                route !== '/ta/create' &&
                route !== '/ta/reviews' &&
                route !== '/ta/publish' &&
                route !== '/operations' &&
                route !== '/help' &&
                route !== '/student/submissions' && (
                  <span className="topbar-route-label">
                    {english ? (ENGLISH_ROUTE_LABELS[route] ?? current?.label) : current?.label}
                  </span>
                )
              )}
            </div>
            {studentWork && <div className="workspace-header-slot" ref={setHeaderSlot} />}
            <div className="topbar-right">
              <ThemeToggle english={english} />
            </div>
          </div>
        </header>
        <main id="main" className="page" ref={main} tabIndex={-1}>
          <WorkspaceHeaderSlot.Provider value={headerSlot}>{children}</WorkspaceHeaderSlot.Provider>
        </main>
      </div>
    </div>
  );
}
