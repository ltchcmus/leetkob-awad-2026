import {
  LogIn,
  Settings,
  LayoutDashboard,
  Plus,
  ClipboardCheck,
  Send,
  CodeXml,
  History,
  Users,
  Activity,
  CircleHelp,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Workspace } from './session';

export interface RouteDef {
  path: string;
  label: string;
  workspace: Workspace | 'any';
  icon: LucideIcon;
}

export const ROUTES: RouteDef[] = [
  { path: '/connect', label: 'Kết nối tài khoản', workspace: 'any', icon: LogIn },
  { path: '/settings', label: 'Cài đặt tài khoản', workspace: 'any', icon: Settings },
  { path: '/ta/overview', label: 'Overview', workspace: 'ta', icon: LayoutDashboard },
  { path: '/ta/create', label: 'Create lab', workspace: 'ta', icon: Plus },
  { path: '/ta/reviews', label: 'Review submissions', workspace: 'ta', icon: ClipboardCheck },
  { path: '/ta/publish', label: 'Publish results', workspace: 'ta', icon: Send },
  { path: '/student/work', label: 'Không gian làm bài', workspace: 'student', icon: CodeXml },
  { path: '/student/submissions', label: 'Bài nộp của tôi', workspace: 'student', icon: History },
  { path: '/admin/info', label: 'Thông tin hệ thống', workspace: 'admin', icon: Users },
  { path: '/operations', label: 'Quan sát hệ thống', workspace: 'any', icon: Activity },
  { path: '/help', label: 'Trợ giúp', workspace: 'any', icon: CircleHelp },
];

export function defaultRoute(workspace: Workspace | null): string {
  switch (workspace) {
    case 'ta':
      return '/ta/overview';
    case 'student':
      return '/student/work';
    case 'admin':
      return '/admin/info';
    default:
      return '/connect';
  }
}

export function currentPath(): string {
  const raw = window.location.hash.replace(/^#/, '');
  const path = raw.split('?')[0] ?? '';
  return ROUTES.some((r) => r.path === path) ? path : '';
}

export function useHashRoute(): [string, (path: string) => void] {
  const [path, setPath] = useState<string>(() => currentPath());
  useEffect(() => {
    const onChange = () => setPath(currentPath());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const navigate = useCallback((to: string) => {
    if (window.location.hash !== `#${to}`) window.location.hash = to;
    else setPath(to);
  }, []);
  return [path, navigate];
}
