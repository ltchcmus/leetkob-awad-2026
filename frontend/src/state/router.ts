import { useCallback, useEffect, useState } from 'react';
import type { Workspace } from './session';

export interface RouteDef {
  path: string;
  label: string;
  workspace: Workspace | 'any';
  icon: string;
}

export const ROUTES: RouteDef[] = [
  { path: '/connect', label: 'Kết nối tài khoản', workspace: 'any', icon: '◉' },
  { path: '/settings', label: 'Cài đặt tài khoản', workspace: 'any', icon: '⚙' },
  { path: '/ta/overview', label: 'Tổng quan phiên', workspace: 'ta', icon: '▦' },
  { path: '/ta/create', label: 'Tạo lab', workspace: 'ta', icon: '＋' },
  { path: '/ta/reviews', label: 'Lab & kiểm duyệt', workspace: 'ta', icon: '☷' },
  { path: '/ta/publish', label: 'Công bố', workspace: 'ta', icon: '✓' },
  { path: '/student/work', label: 'Không gian làm bài', workspace: 'student', icon: '▣' },
  { path: '/student/submissions', label: 'Bài nộp của tôi', workspace: 'student', icon: '☰' },
  { path: '/admin/info', label: 'Thông tin hệ thống', workspace: 'admin', icon: 'ⓘ' },
  { path: '/operations', label: 'Quan sát hệ thống', workspace: 'any', icon: '▦' },
  { path: '/help', label: 'Trợ giúp', workspace: 'any', icon: '?' },
];

export function defaultRoute(workspace: Workspace | null): string {
  switch (workspace) {
    case 'ta':
      return '/ta/create';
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
