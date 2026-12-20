import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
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
  const statusLabel = status === 'failed' || phase === 'error' ? 'ERROR' : 'JUDGING';
  const pending = phase === 'polling';
  const verdictState = verdict ?? (statusLabel === 'ERROR' ? 'RE' : 'pending');

  return (
    <section
      className={compact ? 'card' : 'card judge-result-card'}
      aria-labelledby={`st-${submissionId}`}
      data-judging={compact && pending ? true : undefined}
    >
      {compact && (
        <>
          <div className="sw-judge-header">
            <h2 id={`st-${submissionId}`}>Judge results</h2>
            {data && <time dateTime={data.createdAt}>{formatLocal(data.createdAt, 'en-GB')}</time>}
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
                {passedTests}/{totalTests} tests passed
              </strong>
            )}
          </div>
          <div className="sw-judge-meta" key={verdictState}>
            <span>
              Language: <strong>C++17</strong>
            </span>
            {status && (
              <span>
                Status: <strong>{status}</strong>
              </span>
            )}
          </div>
        </>
      )}
      {compact && error ? (
        <ErrorBanner english error={error} title="Could not load submission status" />
      ) : null}
      {compact ? (
        <details className="sw-judge-detail" open={phase === 'error' || undefined}>
          <summary>Progress and test results</summary>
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
          {!compact && <h2 id={`st-${submissionId}`}>Judge results</h2>}
          <div className="row">
            {phase === 'polling' ? <Spinner label="Monitoring…" /> : null}
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              title="Refresh judge results"
              aria-label="Refresh judge results"
              onClick={() => setTick((t) => t + 1)}
              disabled={phase === 'polling'}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        {!compact && data && (
          <div className="row row-between judge-result-overview">
            <div className="row">
              <strong>{verdict ? verdictLabels[verdict] : statusLabel}</strong>
              {verdict && <JudgeBadge verdict={verdict} />}
              <JobBadge status={data.status} />
            </div>
            {totalTests > 0 && (
              <span>
                {passedTests}/{totalTests} tests passed
              </span>
            )}
          </div>
        )}
        {(compact || pending) && renderProgress()}
        <div aria-live="polite">
          {error && !compact ? (
            <ErrorBanner english error={error} title="Could not load submission status" />
          ) : null}
          {!data && !error ? (
            <div>
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : null}
          {data ? (
            <>
              {totalTests > 0 && (
                <>
                  <h3 className="top-gap-sm">Test results</h3>
                  <div className="test-chips" role="list" aria-label="Test results">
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
              )}
              {data.judgeVerdict && data.status !== 'completed' && data.status !== 'failed' ? (
                <Banner tone="info">Checking is still in progress.</Banner>
              ) : null}
            </>
          ) : null}
        </div>
        {compact ? (
          renderMetadata()
        ) : (
          <details className="judge-result-details">
            <summary>Submission details</summary>
            {renderMetadata()}
            {!pending && renderProgress()}
          </details>
        )}
      </>
    );
  }

  function renderMetadata() {
    return (
      <div className="stack top-gap-sm">
        <div className="row small muted judge-result-id">
          <span>Submission</span>
          <code className="mono">{submissionId}</code>
          <CopyButton english iconOnly={!compact} value={submissionId} label="Copy submission ID" />
        </div>

        {data && (
          <dl className="kv">
            {compact && (
              <>
                <dt>Job</dt>
                <dd>
                  <JobBadge status={data.status} />
                </dd>
                <dt>Judge verdict</dt>
                <dd>{verdict ? <JudgeBadge verdict={verdict} /> : 'Unavailable'}</dd>
              </>
            )}
            <dt>Submitted at</dt>
            <dd>
              <time dateTime={data.createdAt}>{formatLocal(data.createdAt, 'en-GB')}</time>
            </dd>
            {fetchedAt ? (
              <>
                <dt>Last checked</dt>
                <dd>{new Date(fetchedAt).toLocaleTimeString('en-GB')}</dd>
              </>
            ) : null}
          </dl>
        )}
      </div>
    );
  }

  function renderProgress() {
    return (
      <div className="timeline" aria-label="Submission progress" role="list">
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
    );
  }
}
