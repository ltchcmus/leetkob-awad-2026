// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

const TOKEN = 'S'.repeat(48);

function mockFetch(status: number) {
  const fn = vi.fn(async () =>
    status === 401
      ? new Response(
          JSON.stringify({
            type: 'https://leetkob.example/problems/authentication-required',
            title: 'a',
            status: 401,
          }),
          { status: 401 },
        )
      : new Response(
          JSON.stringify({
            type: 'https://leetkob.example/problems/not-found',
            title: 'n',
            status: 404,
          }),
          {
            status,
          },
        ),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('connect screen', () => {
  beforeEach(() => {
    window.location.hash = '';
  });
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it('preserves the requested student page while restoring a valid cookie session', async () => {
    window.sessionStorage.setItem('leetkob-cookie-session', '1');
    window.location.hash = '#/student/submissions';
    let finishIdentity: (result: Response) => void = () => {};
    const identity = new Promise<Response>((resolve) => {
      finishIdentity = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn((route: string) => {
        if (route === '/v1/auth/me') return identity;
        if (route === '/v1/auth/csrf')
          return Promise.resolve(Response.json({ csrfToken: 'fixture' }));
        return Promise.resolve(Response.json({ items: [] }));
      }),
    );
    render(<App />);
    expect(window.location.hash).toBe('#/student/submissions');
    expect(screen.queryByRole('heading', { name: 'My submissions' })).toBeNull();
    finishIdentity(
      Response.json({
        id: 'synthetic-student',
        username: 'synthetic',
        displayName: 'Synthetic Student',
        role: 'student',
        demo: true,
      }),
    );
    await screen.findByRole('heading', { name: 'My submissions' });
    expect(window.location.hash).toBe('#/student/submissions');
  });

  it('shows the real 401 and drops the token', async () => {
    const fetchFn = mockFetch(401);
    render(<App />);
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }));
    await screen.findByText(/The server rejected the token \(401/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Đăng xuất')).toBeNull();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.body.innerHTML).not.toContain(TOKEN);
  });

  it('opens the verified TA workspace and stores no bearer token', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (route: string) =>
        Response.json(route === '/v1/auth/bearer-role' ? { role: 'ta' } : { items: [] }),
      ),
    );
    render(<App />);
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }));
    await screen.findByRole('heading', { name: 'Assigned labs' });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(window.location.hash).not.toContain(TOKEN);
    expect(document.body.innerHTML).not.toContain(TOKEN);
    expect(screen.queryByText(/Workspace: Trợ giảng/)).toBeNull();
    const drawer = document.querySelector<HTMLDialogElement>('#sidebar-drawer')!;
    drawer.showModal = () => {
      drawer.open = true;
    };
    drawer.close = () => {
      drawer.open = false;
    };
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBe(drawer);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await screen.findByRole('heading', { name: 'Connect account' });
    expect(screen.queryByText('Đăng xuất')).toBeNull();
  });

  it.each([
    ['ta', 'student'],
    ['ta', 'admin'],
    ['student', 'ta'],
    ['student', 'admin'],
    ['admin', 'ta'],
    ['admin', 'student'],
  ])('rejects a %s token when the selected role is %s', async (role, selected) => {
    const fetchFn = vi.fn(async () => Response.json({ role }));
    vi.stubGlobal('fetch', fetchFn);
    render(<App />);
    fireEvent.click(
      screen.getByRole('radio', {
        name: { ta: 'Teaching assistant (TA)', student: 'Student', admin: 'Admin' }[selected],
      }),
    );
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }));
    await screen.findByText(/The token does not match the selected role/);
    expect(window.location.hash).toBe('#/connect');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText<HTMLInputElement>('Bearer token').value).toBe('');
    const drawer = document.querySelector<HTMLDialogElement>('#sidebar-drawer')!;
    drawer.showModal = () => {
      drawer.open = true;
    };
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    expect(
      drawer.querySelector('a[href^="#/ta/"], a[href^="#/student/"], a[href^="#/admin/"]'),
    ).toBeNull();
  });

  it('fails closed when the server cannot confirm the bearer role', async () => {
    mockFetch(404);
    render(<App />);
    fireEvent.change(screen.getByLabelText('Bearer token'), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Open workspace' }));
    await screen.findByRole('alert');
    expect(window.location.hash).toBe('#/connect');
  });

  it('submits only student registration fields and reports a disabled registration response', async () => {
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify({ status: 403 }), { status: 403 }),
    );
    vi.stubGlobal('fetch', fetchFn);
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: 'Password' }));
    fireEvent.click(screen.getByRole('button', { name: 'Register as a student' }));
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'student-new' } });
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Student New' } });
    fireEvent.change(screen.getByLabelText('Password', { selector: 'input[type="password"]' }), {
      target: { value: 'A'.repeat(12) },
    });
    fireEvent.change(screen.getByLabelText('Confirm password'), {
      target: { value: 'A'.repeat(12) },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Register as a student' }));
    await screen.findByText(/Registration was denied/);
    expect(fetchFn).toHaveBeenCalledWith(
      '/v1/auth/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          username: 'student-new',
          password: 'A'.repeat(12),
          displayName: 'Student New',
        }),
      }),
    );
  });
});
