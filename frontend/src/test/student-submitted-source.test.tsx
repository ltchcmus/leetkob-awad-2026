// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { StudentSubmissionsPage } from '../pages/StudentSubmissionsPage';
import { DataProvider } from '../state/data';
import { ToastProvider } from '../state/toast';

const client = vi.hoisted(() => ({
  getLabs: vi.fn(),
  getSubmissions: vi.fn(),
  getPublishedSource: vi.fn(),
}));

vi.mock('../state/session', () => ({ useClient: () => client }));
vi.mock('../components/SubmissionStatus', () => ({
  SubmissionStatusPanel: () => <section>Judge results</section>,
}));
vi.mock('../components/Appeals', () => ({
  PublishedGradePanel: () => <section>Published grade</section>,
}));

const first = '11111111-1111-1111-1111-111111111111';
const second = '22222222-2222-2222-2222-222222222222';
const oldSource = 'int main() { return 0; }\n';
const newSource = 'int main() {\n  return 2;\n}\n';
const response = (source: string) => ({ data: { source } });

async function openSourceCard() {
  render(
    <ToastProvider>
      <DataProvider>
        <StudentSubmissionsPage />
      </DataProvider>
    </ToastProvider>,
  );
  await screen.findByRole('button', { name: /#1 First lab/ });
  const summary = screen.getByText('Submitted source code');
  const details = summary.closest('details')!;
  expect(details.open).toBe(true);
  expect(details.previousElementSibling?.textContent).toContain('History (2)');
  expect(details.parentElement?.previousElementSibling).toBe(screen.getByRole('search'));
  const results = details.parentElement?.nextElementSibling;
  expect(results?.firstElementChild?.textContent).toBe('Judge results');
  expect(results?.lastElementChild?.textContent).toBe('Published grade');
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  client.getLabs.mockResolvedValue({
    data: {
      items: [
        { labId: 1, statement: '# First lab' },
        { labId: 2, statement: '# Second lab' },
      ],
    },
  });
  client.getSubmissions.mockImplementation(async (labId: number) => ({
    data: {
      items: [
        {
          submissionId: labId === 1 ? first : second,
          createdAt: labId === 1 ? '2026-12-02T00:00:00Z' : '2026-12-01T00:00:00Z',
          status: 'completed',
          judgeVerdict: 'AC',
        },
      ],
    },
  }));
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
});

it('shows highlighted, numbered, read-only source and copies the original text', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  client.getPublishedSource.mockResolvedValue(response(newSource));
  await openSourceCard();

  const viewer = (await screen.findByRole('textbox', {
    name: 'Submitted C++ source',
  })) as HTMLTextAreaElement;
  expect(client.getPublishedSource).toHaveBeenCalledWith(first, expect.any(AbortSignal));
  expect(viewer.value).toBe(newSource);
  expect(viewer.readOnly).toBe(true);
  expect(viewer.closest('.editor')?.querySelectorAll('.editor-gutter span')).toHaveLength(4);
  expect(viewer.parentElement?.querySelector('.editor-highlight span[class]')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
  await screen.findByRole('button', { name: 'Copied' });
  expect(writeText).toHaveBeenCalledWith(newSource);
});

it('aborts the old request and ignores its late response after switching History entries', async () => {
  let finishFirst!: (result: ReturnType<typeof response>) => void;
  client.getPublishedSource
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirst = resolve;
        }),
    )
    .mockResolvedValueOnce(response(newSource));
  await openSourceCard();
  expect(screen.getByText('Loading submitted code…')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /#2 Second lab/ }));
  await waitFor(() =>
    expect(client.getPublishedSource).toHaveBeenLastCalledWith(second, expect.any(AbortSignal)),
  );
  expect(client.getPublishedSource.mock.calls[0]?.[1].aborted).toBe(true);
  await act(async () => finishFirst(response(oldSource)));
  expect(
    (await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Submitted C++ source' }))
      .value,
  ).toBe(newSource);
});

it('clears displayed source on selection changes and shows error and empty states', async () => {
  client.getPublishedSource
    .mockResolvedValueOnce(response(oldSource))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(response(''));
  await openSourceCard();
  await screen.findByRole('textbox', { name: 'Submitted C++ source' });

  fireEvent.click(screen.getByRole('button', { name: /#2 Second lab/ }));
  expect(screen.queryByRole('textbox', { name: 'Submitted C++ source' })).toBeNull();
  await screen.findByText('Could not load submitted code');
  expect(screen.queryByRole('button', { name: 'Copy code' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: /#1 First lab/ }));
  await screen.findByText('No source code available.');
});

it('shows the publication requirement when the existing source endpoint returns 404', async () => {
  client.getPublishedSource.mockRejectedValue(
    new ApiError({ status: 404, kind: 'not-found', title: 'Not found', detail: '' }),
  );
  await openSourceCard();
  await screen.findByText('Source code is available for published results.');
  expect(screen.queryByRole('textbox', { name: 'Submitted C++ source' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Copy code' })).toBeNull();
});

it('opens a submission using the search button in the top field', async () => {
  client.getPublishedSource.mockResolvedValue(response(newSource));
  await openSourceCard();
  const input = screen.getByRole('textbox', { name: 'Submission UUID' });
  const search = screen.getByRole('button', { name: 'Find submission' });
  expect(search.parentElement).toBe(input.parentElement);

  fireEvent.click(search);
  expect(screen.getByRole('alert').textContent).toBe('Enter a valid submission UUID.');
  fireEvent.change(input, { target: { value: second } });
  fireEvent.click(search);

  await waitFor(() =>
    expect(client.getPublishedSource).toHaveBeenLastCalledWith(second, expect.any(AbortSignal)),
  );
  expect(screen.queryByRole('alert')).toBeNull();
});
