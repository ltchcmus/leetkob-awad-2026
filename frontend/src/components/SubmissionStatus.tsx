import { useEffect, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { StudentStatus } from '../api/types';
import { formatLocal } from '../lib/format';
import { sleep } from '../state/ta-actions';
import { useClient } from '../state/session';
import { Banner, CopyButton, ErrorBanner, JobBadge, JudgeBadge, Spinner } from './ui';

const POLL_MS = 1500;
const MAX_BACKOFF_MS = 12_000;
const HIDDEN_POLL_MS = 15_000;

type Phase = 'polling' | 'done' | 'error';

function pollDelay(attempt: number, retryAfterMs = 0): number {
  const base = Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(attempt, 3));
  const visibleDelay = Math.min(MAX_BACKOFF_MS, base + Math.random() * 500);
  return Math.max(visibleDelay, retryAfterMs, document.hidden ? HIDDEN_POLL_MS : 0);
}

const verdictLabels = {
  AC: 'ACCEPTED',
  WA: 'WRONG ANSWER',
  RE: 'RUNTIME ERROR',
  TLE: 'TIME LIMIT EXCEEDED',
  MLE: 'MEMORY LIMIT EXCEEDED',
  CE: 'COMPILE ERROR',
};

export function SubmissionStatusPanel({
  submissionId,
  compact = false,
}: {
  submissionId: string;
  compact?: boolean;
}) {
  const client = useClient();
  const [data, setData] = useState<StudentStatus | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [phase, setPhase] = useState<Phase>('polling');
  const [tick, setTick] = useState(0);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);

  // Reset when switching submission.
  useEffect(() => {
    setData(null);
    setError(null);
    setPhase('polling');
    setFetchedAt(null);
  }, [submissionId]);

  // Keep one request active and continue until the server returns a terminal state.
  useEffect(() => {
    const ac = new AbortController();
    setPhase('polling');
    setError(null);
    void (async () => {
      let pendingCount = 0;
      let failures = 0;
      while (!ac.signal.aborted) {
        try {
          const res = await client.getSubmission(submissionId, ac.signal);
          if (ac.signal.aborted) return;
          setData(res.data);
          setFetchedAt(Date.now());
          failures = 0;
          if (res.data.status === 'completed' || res.data.status === 'failed') {
            setPhase('done');
            return;
          }
          await sleep(pollDelay(Math.floor(pendingCount++ / 4)), ac.signal);
        } catch (e) {
          if (ac.signal.aborted || isAbort(e)) return;
          if (
            e instanceof ApiError &&
            (e.status === 429 || e.status === 503 || e.network || e.timeout)
          ) {
            await sleep(pollDelay(failures++, e.retryAfterMs ?? 0), ac.signal);
            continue;
          }
          setError(e);
          setPhase('error');
          return;
        }
      }
    })();
    return () => ac.abort();
  }, [client, submissionId, tick]);

  const status = data?.status;
  const steps: { key: string; label: string; state: 'done' | 'current' | 'todo' | 'fail' }[] = [
    {
      key: 'queued',
      label: 'queued',
      state: !status ? 'todo' : status === 'queued' ? 'current' : 'done',
    },
    {
      key: 'run',
      label: status === 'retrying' ? 'retrying' : 'running',
      state:
        status === 'running' || status === 'retrying'
          ? 'current'
          : status === 'completed' || status === 'failed'
            ? 'done'
            : 'todo',
    },
    {
      key: 'end',
      label: status === 'failed' ? 'failed' : 'completed',
      state: status === 'completed' ? 'done' : status === 'failed' ? 'fail' : 'todo',
    },
  ];

  const verdict = data?.judgeVerdict;
  const totalTests = data?.testVerdicts.length ?? 0;
  const passedTests = data?.testVerdicts.filter((testVerdict) => testVerdict === 'AC').length ?? 0;
  const statusLabel = status === 'failed' || phase === 'error' ? 'LỖI' : 'ĐANG CHẤM';
  const pending = phase === 'polling';
  const verdictState = verdict ?? (statusLabel === 'LỖI' ? 'RE' : 'pending');

  return (
    <section
      className="card"
      aria-labelledby={`st-${submissionId}`}
      data-judging={compact && pending ? true : undefined}
    >
      {compact && (
        <>
          <div className="sw-judge-header">
            <h2 id={`st-${submissionId}`}>Kết quả chấm bài</h2>
            {data && <time dateTime={data.createdAt}>{formatLocal(data.createdAt)}</time>}
          </div>
          <div className="sw-judge-summary" aria-live="polite">
            <span key={verdictState} className="sw-verdict" data-verdict={verdictState}>
              {pending && !verdict && <span className="spinner" aria-hidden="true" />}
              {verdict === 'AC' && (
                <span className="verdict-check" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 16 16">
                    <path d="m3 8 3 3 7-7" pathLength="1" />
                  </svg>
                </span>
              )}
              {verdict ? verdictLabels[verdict] : statusLabel}
            </span>
            {totalTests > 0 && (
              <strong>
                {passedTests}/{totalTests} test đã thông qua
              </strong>
            )}
          </div>
          <div className="sw-judge-meta" key={verdictState}>
            <span>
              Ngôn ngữ: <strong>C++17</strong>
            </span>
            {status && (
              <span>
                Trạng thái: <strong>{status}</strong>
              </span>
            )}
          </div>
        </>
      )}
      {compact && error ? <ErrorBanner error={error} title="Không đọc được trạng thái" /> : null}
      {compact ? (
        <details className="sw-judge-detail" open={phase === 'error' || undefined}>
          <summary>Chi tiết tiến trình và từng test</summary>
          {renderDetails()}
        </details>
      ) : (
        renderDetails()
      )}
    </section>
  );

  function renderDetails() {
    return (
      <>
        <div className="card-head">
          {!compact && <h2 id={`st-${submissionId}`}>Kết quả judge</h2>}
          <div className="row">
            {phase === 'polling' ? <Spinner label="Đang theo dõi…" /> : null}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setTick((t) => t + 1)}
              disabled={phase === 'polling'}
            >
              ↻ Làm mới
            </button>
          </div>
        </div>
        <div className="row small muted">
          <span>Bài nộp</span>
          <code className="mono">{submissionId}</code>
          <CopyButton value={submissionId} label="Chép UUID" />
        </div>

        <div className="timeline" aria-label="Tiến trình xử lý thật từ server" role="list">
          {steps.map((s) => (
            <div
              role="listitem"
              key={s.key}
              className={`tl-step ${s.state === 'todo' ? '' : s.state}`}
              aria-current={s.state === 'current' ? 'step' : undefined}
            >
              <span aria-hidden="true">
                {s.state === 'done'
                  ? '✓'
                  : s.state === 'fail'
                    ? '✕'
                    : s.state === 'current'
                      ? '●'
                      : '○'}
              </span>
              {s.label}
            </div>
          ))}
        </div>

        <div aria-live="polite">
          {error && !compact ? (
            <ErrorBanner error={error} title="Không đọc được trạng thái" />
          ) : null}
          {!data && !error ? (
            <div>
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : null}
          {data ? (
            <>
              <dl className="kv">
                <dt>Job</dt>
                <dd>
                  <JobBadge status={data.status} />
                </dd>
                <dt>Judge verdict</dt>
                <dd>
                  {data.judgeVerdict ? (
                    <JudgeBadge verdict={data.judgeVerdict} />
                  ) : (
                    <span className="muted">Chưa có</span>
                  )}
                </dd>
                <dt>Tạo lúc</dt>
                <dd>{formatLocal(data.createdAt)}</dd>
                {fetchedAt ? (
                  <>
                    <dt>Cập nhật</dt>
                    <dd>{new Date(fetchedAt).toLocaleTimeString('vi-VN')}</dd>
                  </>
                ) : null}
              </dl>
              {data.testVerdicts.length > 0 ? (
                <>
                  <h3 className="top-gap-sm">Kết quả từng test</h3>
                  <div className="test-chips" role="list">
                    {data.testVerdicts.map((v, i) => (
                      <span
                        role="listitem"
                        key={i}
                        className={`chip-test ${v === 'AC' ? 'chip-ok' : v === 'TLE' || v === 'MLE' ? 'chip-warn' : 'chip-bad'}`}
                      >
                        <span aria-hidden="true">{v === 'AC' ? '✓' : '✕'}</span>
                        {String(i + 1).padStart(2, '0')} {v}
                      </span>
                    ))}
                  </div>
                </>
              ) : null}
              {data.judgeVerdict && data.status !== 'completed' && data.status !== 'failed' ? (
                <Banner tone="info" title="Verdict đã có nhưng job chưa hoàn tất">
                  Judge có thể báo {data.judgeVerdict} trước khi toàn bộ pipeline (kể cả checker)
                  xong. “AC” không đồng nghĩa “completed”.
                </Banner>
              ) : null}
            </>
          ) : null}
        </div>

        <p className="hint top-gap-sm">
          Kết quả chấm test được cập nhật tự động. Xem điểm ở mục kết quả đã công bố.
        </p>
      </>
    );
  }
}
