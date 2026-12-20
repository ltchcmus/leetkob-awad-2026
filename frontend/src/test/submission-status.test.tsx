// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { ToastProvider } from '../state/toast';

const client = vi.hoisted(() => ({ getSubmission: vi.fn() }));
vi.mock('../state/session', () => ({ useClient: () => client }));

const submissionId = '12345678-1234-1234-1234-123456789012';
function renderStatus() {
  return render(<SubmissionStatusPanel submissionId={submissionId} />, { wrapper: ToastProvider });
}
function response(status: 'queued' | 'completed') {
  return {
    data: {
      status,
      judgeVerdict: status === 'completed' ? 'AC' : null,
      testVerdicts: [],
      createdAt: '2026-12-16T12:00:00Z',
    },
  };
}

function advance(ms: number) {
  return act(() => vi.advanceTimersByTimeAsync(ms).then(() => undefined));
}

beforeEach(() => {
  vi.useFakeTimers();
  client.getSubmission.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('follows a job past 100 seconds and stops automatically at its final result', async () => {
  client.getSubmission.mockResolvedValue(response('queued'));
  renderStatus();
  await advance(120_000);
  const ongoing = client.getSubmission.mock.calls.length;
  expect(ongoing).toBeGreaterThan(1);
  client.getSubmission.mockResolvedValue(response('completed'));
  await advance(20_000);
  expect(screen.getByText('AC')).toBeTruthy();
  expect(client.getSubmission).toHaveBeenCalledTimes(ongoing + 1);
});

it('honors Retry-After and aborts its polling wait when the view unmounts', async () => {
  client.getSubmission.mockRejectedValueOnce(
    new ApiError({ status: 429, retryAfterMs: 20_000, kind: 'busy', title: 'Busy', detail: '' }),
  );
  client.getSubmission.mockResolvedValue(response('queued'));
  const view = renderStatus();
  await advance(19_999);
  expect(client.getSubmission).toHaveBeenCalledTimes(1);
  await advance(5_000);
  expect(client.getSubmission.mock.calls.length).toBeGreaterThan(1);
  const calls = client.getSubmission.mock.calls.length;
  const signal = client.getSubmission.mock.calls.at(-1)?.[1] as AbortSignal;
  view.unmount();
  expect(signal.aborted).toBe(true);
  await advance(60_000);
  expect(client.getSubmission).toHaveBeenCalledTimes(calls);
});

it('stops polling after an authentication error', async () => {
  client.getSubmission.mockRejectedValue(
    new ApiError({
      status: 401,
      kind: 'authentication-required',
      title: 'Session expired',
      detail: '',
    }),
  );
  renderStatus();
  await advance(30_000);
  expect(screen.getByText('Could not load submission status')).toBeTruthy();
  expect(client.getSubmission).toHaveBeenCalledTimes(1);
});
