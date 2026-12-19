// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BrandLogo } from '../components/ui/controls';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { ThemeProvider, useTheme } from '../state/theme';

const themeKey = 'leetkob-theme';

function mockSystemTheme(matches: boolean) {
  const media = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media),
  );
  return (next: boolean) => {
    media.matches = next;
    act(() => media.dispatchEvent(Object.assign(new Event('change'), { matches: next })));
  };
}

function UseSystemButton() {
  const { setPreference } = useTheme();
  return <button onClick={() => setPreference('system')}>Hệ thống</button>;
}

function renderTheme() {
  return render(
    <ThemeProvider>
      <BrandLogo />
      <ThemeToggle />
      <UseSystemButton />
    </ThemeProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.removeProperty('color-scheme');
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('follows the system theme and live OS changes without writing to storage', () => {
  const changeSystem = mockSystemTheme(true);
  renderTheme();
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByRole('img', { name: 'LeeTKOB' }).getAttribute('src')).toMatch(
    /\/logo-light\.png$/,
  );

  changeSystem(false);
  expect(document.documentElement.dataset.theme).toBe('light');
  expect(screen.getByRole('img', { name: 'LeeTKOB' }).getAttribute('src')).toMatch(
    /\/logo-dark\.png$/,
  );
  expect(localStorage.length).toBe(0);
});

it('persists a manual switch across mounts and can return to system mode', () => {
  const changeSystem = mockSystemTheme(false);
  const first = renderTheme();
  fireEvent.click(screen.getByRole('button', { name: 'Chuyển sang giao diện tối' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(localStorage.getItem(themeKey)).toBe('dark');
  expect(localStorage.length).toBe(1);
  first.unmount();

  renderTheme();
  changeSystem(true);
  changeSystem(false);
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect(screen.getByRole('button', { name: 'Chuyển sang giao diện sáng' }).title).toBe(
    'Chuyển sang giao diện sáng',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Hệ thống' }));
  expect(localStorage.getItem(themeKey)).toBe('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  changeSystem(true);
  expect(document.documentElement.dataset.theme).toBe('dark');
});
