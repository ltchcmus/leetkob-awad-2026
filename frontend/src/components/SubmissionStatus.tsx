import { useEffect, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { StudentStatus } from '../api/types';
import { formatLocal } from '../lib/format';
import { sleep } from '../state/ta-actions';
import { useClient } from '../state/session';
import { Banner, CopyButton, ErrorBanner, JobBadge, JudgeBadge, Spinner } from './ui';

const POLL_MS = 1500;
const POLL_MAX_MS = 100_000;

type Phase = 'polling' | 'done' | 'timeout' | 'error';

export function SubmissionStatusPanel({ submissionId }: { submissionId: string }) {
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

  // One outstanding request at a time, bounded, abortable, honours Retry-After on 503.
  useEffect(() => {
    const ac = new AbortController();
    const end = Date.now() + POLL_MAX_MS;
    setPhase('polling');
    setError(null);
    void (async () => {
      let backoff = 0;
      while (!ac.signal.aborted && Date.now() < end) {
        try {
          const res = await client.getSubmission(submissionId, ac.signal);
          if (ac.signal.aborted) return;
          setData(res.data);
          setFetchedAt(Date.now());
          backoff = 0;
          if (res.data.status === 'completed' || res.data.status === 'failed') {
            setPhase('done');
            return;
          }
        } catch (e) {
          if (ac.signal.aborted || isAbort(e)) return;
          if (
            e instanceof ApiError &&
            (e.status === 503 || e.network || e.timeout) &&
            backoff < 4
          ) {
            backoff += 1;
            await sleep(e.retryAfterMs ?? 1500 * backoff, ac.signal);
            continue;
          }
          setError(e);
          setPhase('error');
          return;
        }
        await sleep(POLL_MS, ac.signal);
      }
      if (!ac.signal.aborted) setPhase('timeout');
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

  return (
    <section className="card" aria-labelledby={`st-${submissionId}`}>
      <div className="card-head">
        <h2 id={`st-${submissionId}`}>Kết quả judge</h2>
        <div className="row">
          {phase === 'polling' ? <Spinner label="Đang theo dõi…" /> : null}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setTick((t) => t + 1)}
            disabled={phase === 'polling' && data === null && !error}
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
        {error ? <ErrorBanner error={error} title="Không đọc được trạng thái" /> : null}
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

      {phase === 'timeout' ? (
        <Banner tone="warn" title="Đã dừng tự theo dõi sau ~100 giây">
          Chưa thấy trạng thái cuối. Bấm “Làm mới” để theo dõi tiếp — không cần nộp lại.
        </Banner>
      ) : null}
      <p className="hint top-gap-sm">
        Sinh viên chỉ thấy kết quả judge. API hiện tại không trả đánh giá AI, evidence, điểm trừ hay
        điểm đã công bố — kể cả sau khi TA công bố.
      </p>
    </section>
  );
}
