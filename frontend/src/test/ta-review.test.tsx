// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { TaReviewPage } from '../pages/TaReviewPage';
import { DataProvider } from '../state/data';
import { ToastProvider } from '../state/toast';

const client = vi.hoisted(() => ({
  getLab: vi.fn(),
  getReviews: vi.fn(),
  getSubmissions: vi.fn(),
  getSubmissionDetail: vi.fn(),
  decide: vi.fn(),
}));
vi.mock('../state/session', () => ({ useClient: () => client, useDirtyFlag: () => {} }));
afterEach(cleanup);

it('loads assigned source and saves selected adjacent evidence as exact original lines', async () => {
  client.getLab.mockResolvedValue({ data: { labId: 1, classId: 3, statement: 'Test' } });
  client.getReviews.mockResolvedValue({
    data: {
      items: [
        {
          reviewId: 'review',
          submissionId: 'submission',
          constraintId: 'C1',
          constraintText: 'No goto',
          deductionTenths: 20,
          verdict: 'unsure',
          evidence: [],
          reason: 'quota',
          decision: null,
          reviewVersion: 1,
        },
      ],
    },
  });
  client.getSubmissions.mockResolvedValue({
    data: {
      items: [{ submissionId: 'submission', status: 'completed', judgeVerdict: 'AC' }],
      totals: { total: 1, completed: 1, failed: 0 },
    },
  });
  client.getSubmissionDetail.mockResolvedValue({
    data: { source: 'int main() {\r\n  goto finish;\r\nfinish:\r\n  return 0;\r\n}' },
  });
  client.decide.mockResolvedValue(undefined);
  render(
    <ToastProvider>
      <DataProvider>
        <TaReviewPage navigate={() => {}} />
      </DataProvider>
    </ToastProvider>,
  );
  fireEvent.change(screen.getByLabelText('Lab ID'), { target: { value: '1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mở lab' }));
  expect(await screen.findByRole('region', { name: 'Bản nộp gốc của sinh viên' })).toBeTruthy();
  expect(client.getSubmissionDetail).toHaveBeenCalledWith('submission', expect.any(AbortSignal));
  fireEvent.change(screen.getByPlaceholderText('Từ dòng'), { target: { value: '2' } });
  fireEvent.change(screen.getByPlaceholderText('Đến dòng (tùy chọn)'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Thêm khoảng dòng' }));
  fireEvent.click(screen.getByRole('radio', { name: /Violation/ }));
  fireEvent.change(screen.getByPlaceholderText('Nhập lý do sau khi kiểm tra source.'), {
    target: { value: 'Đã đối chiếu.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Lưu quyết định' }));
  expect(client.decide).toHaveBeenCalledWith('review', {
    decision: 'violation',
    reason: 'Đã đối chiếu.',
    expectedVersion: 1,
    evidence: [
      { line: 2, text: '  goto finish;' },
      { line: 3, text: 'finish:' },
    ],
  });
});
