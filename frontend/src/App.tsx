import { useEffect } from 'react';
import { ThemeProvider } from './state/theme';
import { Shell } from './components/Shell';
import { Inspector } from './components/Inspector';
import { ConnectPage } from './pages/ConnectPage';
import { TaOverviewPage } from './pages/TaOverviewPage';
import { TaCreatePage } from './pages/TaCreatePage';
import { TaReviewPage } from './pages/TaReviewPage';
import { TaPublishPage } from './pages/TaPublishPage';
import { StudentWorkPage } from './pages/StudentWorkPage';
import { StudentSubmissionsPage } from './pages/StudentSubmissionsPage';
import { AdminPage } from './pages/AdminPage';
import { HelpPage } from './pages/HelpPage';
import { OperationsPage } from './pages/OperationsPage';
import { AccountSettingsPage } from './pages/AccountSettingsPage';
import { DataProvider } from './state/data';
import { defaultRoute, ROUTES, useHashRoute } from './state/router';
import { SessionProvider, usesEnglishWorkspace, useSession } from './state/session';
import { ToastProvider } from './state/toast';

function Routes() {
  const session = useSession();
  const [path, navigate] = useHashRoute();
  const def = ROUTES.find((r) => r.path === path);
  const connected = session.conn === 'accepted' && session.client !== null;
  const restoringWorkspace = session.restoring && def !== undefined && def.workspace !== 'any';

  let target = path;
  if (!def) target = connected ? defaultRoute(session.workspace) : '/connect';
  else if (
    !restoringWorkspace &&
    def.workspace !== 'any' &&
    (!connected || def.workspace !== session.workspace)
  ) {
    target = connected ? defaultRoute(session.workspace) : '/connect';
  }
  useEffect(() => {
    if (target !== path) navigate(target);
  }, [target, path, navigate]);

  if (restoringWorkspace) {
    return (
      <Shell route={target} navigate={navigate}>
        <p role="status">Restoring your session…</p>
      </Shell>
    );
  }

  let page;
  switch (target) {
    case '/ta/overview':
      page = <TaOverviewPage navigate={navigate} />;
      break;
    case '/ta/create':
      page = <TaCreatePage navigate={navigate} />;
      break;
    case '/ta/reviews':
      page = <TaReviewPage navigate={navigate} />;
      break;
    case '/ta/publish':
      page = <TaPublishPage navigate={navigate} />;
      break;
    case '/student/work':
      page = <StudentWorkPage navigate={navigate} />;
      break;
    case '/student/submissions':
      page = <StudentSubmissionsPage />;
      break;
    case '/admin/info':
      page = <AdminPage />;
      break;
    case '/help':
      page = <HelpPage />;
      break;
    case '/operations':
      page = <OperationsPage />;
      break;
    case '/settings':
      page = <AccountSettingsPage />;
      break;
    default:
      page = <ConnectPage navigate={navigate} />;
  }
  return (
    <Shell route={target} navigate={navigate}>
      {page}
      {![
        '/connect',
        '/settings',
        '/ta/overview',
        '/ta/create',
        '/ta/reviews',
        '/ta/publish',
        '/operations',
        '/help',
        '/student/work',
        '/student/submissions',
      ].includes(target) && <Inspector admin={target === '/admin/info'} />}
    </Shell>
  );
}

function Keyed() {
  const { epoch, workspace } = useSession();
  return (
    <DataProvider key={epoch}>
      <ToastProvider english={usesEnglishWorkspace(workspace)}>
        <Routes />
      </ToastProvider>
    </DataProvider>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <SessionProvider>
        <Keyed />
      </SessionProvider>
    </ThemeProvider>
  );
}
