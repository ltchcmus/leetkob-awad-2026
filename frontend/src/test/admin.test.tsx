// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountSummary } from '../api/types';
import { AdminPage } from '../pages/AdminPage';

const client = vi.hoisted(() => ({
  getAccounts: vi.fn(),
  getClasses: vi.fn(),
  updateAccount: vi.fn(),
  getGroqCredentialSettings: vi.fn(),
  replaceGroqCredential: vi.fn(),
}));

vi.mock('../state/session', () => ({
  useClient: () => client,
  useSession: () => ({ identity: { role: 'admin', demo: false } }),
}));

const student: AccountSummary = {
  id: 'student-test',
  role: 'student',
  displayName: 'Sinh viên thử',
  username: 'student.test',
  status: 'active',
  demo: false,
};

describe('admin account table', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    client.getClasses.mockResolvedValue({ data: { items: [] } });
    client.getGroqCredentialSettings.mockRejectedValue(new Error('Operator is disabled'));
  });

  it('submits the selected quota account and clears the masked key after sending', async () => {
    client.getAccounts.mockResolvedValue({ data: { items: [] } });
    client.getGroqCredentialSettings.mockResolvedValue({
      data: { accounts: ['default', 'independent'], currentAccount: 'default' },
    });
    client.replaceGroqCredential.mockResolvedValue(undefined);
    render(<AdminPage />);
    const field = (await screen.findByLabelText('API key mới')) as HTMLInputElement;
    expect(field.type).toBe('password');
    const syntheticKey = 'gsk_' + 'Y9'.repeat(24);
    fireEvent.change(field, { target: { value: syntheticKey } });
    fireEvent.change(screen.getByLabelText('Tài khoản quota đã xác minh'), {
      target: { value: 'independent' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu key Groq' }));
    expect(client.replaceGroqCredential).toHaveBeenCalledWith(syntheticKey, 'independent');
    expect(field.value).toBe('');
    expect(await screen.findByText(/Đã lưu cấu hình/)).toBeTruthy();
  });
  afterEach(cleanup);

  it('shows the account ID and unavailable lock for an unprovisioned identity', async () => {
    client.getAccounts.mockResolvedValue({
      data: { items: [{ ...student, displayName: null, username: null, status: null }] },
    });
    const view = render(<AdminPage />);
    const row = within(await view.findByRole('row', { name: /student-test/ }));
    expect(row.getByText('Chưa có credential')).toBeTruthy();
    expect((row.getByRole('button', { name: 'Khoá' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('1 Student')).toBeTruthy();
  });

  it('sends disabled on lock and renders the status returned by the refreshed inventory', async () => {
    client.getAccounts
      .mockResolvedValueOnce({ data: { items: [student] } })
      .mockResolvedValue({ data: { items: [{ ...student, status: 'disabled' }] } });
    client.updateAccount.mockResolvedValue(undefined);
    const view = render(<AdminPage />);
    fireEvent.click(await view.findByRole('button', { name: 'Khoá' }));
    expect(client.updateAccount).toHaveBeenCalledWith(student.id, { disabled: true });
    expect(await screen.findByText('Đã khoá')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Mở khoá' })).toBeTruthy();
    expect(client.getAccounts).toHaveBeenCalledTimes(2);
  });
});
