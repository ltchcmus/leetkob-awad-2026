import { useEffect, useState } from 'react';
import { CalendarClock, Eye, EyeOff, LoaderCircle, RefreshCw } from 'lucide-react';
import { ApiError, isAbort } from '../api/client';
import type { Appeal, AppealOutcome, PublishedGrade, TaAppeal } from '../api/types';
import { formatLocal, shortId } from '../lib/format';
import { useClient } from '../state/session';
import { Badge, CopyButton, EmptyState, ErrorBanner } from './ui';
import { CodeView, EvidenceList } from './CodeView';
import '../styles/ta-appeals.css';
import '../styles/published-grade.css';

const labels = { pending: 'Pending review', accepted: 'Accepted', rejected: 'Rejected' };

function AppealState({ appeal }: { appeal: Appeal }) {
  return (
    <div className="published-grade-details">
      <section>
        <h4>Your appeal</h4>
        <time className="muted small" dateTime={appeal.createdAt}>
          {formatLocal(appeal.createdAt, 'en-GB')}
        </time>
        <p>{appeal.reason}</p>
      </section>
      {appeal.decision && (
        <section>
          <h4>TA decision</h4>
          <div className="muted small">
            <time dateTime={appeal.decision.at}>{formatLocal(appeal.decision.at, 'en-GB')}</time> ·{' '}
            {appeal.decision.actorId}
          </div>
          <p>{appeal.decision.reason}</p>
        </section>
      )}
    </div>
  );
}

function ReasonForm({
  action,
  label,
  english = false,
}: {
  action: (reason: string) => Promise<void>;
  label: string;
  english?: boolean;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !reason.trim()) return;
        setBusy(true);
        setError(null);
        void action(reason.trim())
          .then(() => setReason(''))
          .catch(setError)
          .finally(() => setBusy(false));
      }}
    >
      <label className="field">
        <span className="label">{english ? 'Decision reason' : 'Lý do'}</span>
        <textarea
          required
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button type="submit" className="btn btn-secondary" disabled={busy || !reason.trim()}>
        {busy && english ? 'Saving…' : label}
      </button>
      {error != null && (
        <ErrorBanner
          english={english}
          error={error}
          title={english ? 'Could not save' : 'Không lưu được'}
        />
      )}
    </form>
  );
}

export function PublishedGradePanel({ submissionId }: { submissionId: string }) {
  const client = useClient();
  const [grade, setGrade] = useState<PublishedGrade | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, refresh] = useState(0);
  const [pending, setPending] = useState(true);
  const [source, setSource] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<unknown>(null);
  const [loadingSource, setLoadingSource] = useState(false);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void client
      .getPublishedGrade(submissionId, ac.signal)
      .then(({ data }) => {
        if (!ac.signal.aborted) {
          setGrade(data);
          setError(null);
        }
      })
      .catch((failure: unknown) => {
        if (!ac.signal.aborted && !isAbort(failure)) {
          setGrade(null);
          setError(failure);
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setPending(false);
      });
    return () => ac.abort();
  }, [client, submissionId, revision]);

  if (pending) return <p>Loading published grade…</p>;
  if (error instanceof ApiError && error.status === 404)
    return <p>Grades have not been published yet.</p>;
  if (error != null)
    return <ErrorBanner english error={error} title="Could not load the published grade" />;
  if (!grade) return null;

  const sourceLabel = loadingSource
    ? 'Loading source…'
    : showSource
      ? 'Hide source'
      : 'View source';
  const SourceIcon = loadingSource ? LoaderCircle : showSource ? EyeOff : Eye;

  return (
    <section className="card top-gap published-grade">
      <div className="card-head">
        <h2>Published grade</h2>
        <button
          type="button"
          className="btn btn-secondary btn-icon"
          title="Refresh grade"
          aria-label="Refresh grade"
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="published-grade-score row row-between">
        <div>
          <span className="label">Current grade</span>
          <strong>{grade.effectiveMarkTenths / 10}</strong>
        </div>
        {grade.originalMarkTenths !== grade.effectiveMarkTenths && (
          <div>
            <span className="label">Original grade</span>
            {grade.originalMarkTenths / 10}
          </div>
        )}
      </div>
      <div className="row row-between published-grade-actions">
        <div className="row muted small">
          <CalendarClock size={15} aria-hidden="true" /> Appeal deadline
          <time dateTime={grade.appealDeadline}>{formatLocal(grade.appealDeadline, 'en-GB')}</time>
        </div>
        {grade.deductions.some((item) => item.evidence?.length) && (
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            title={sourceLabel}
            aria-label={sourceLabel}
            aria-expanded={showSource}
            disabled={loadingSource}
            onClick={() => {
              if (source !== null) {
                setShowSource((visible) => !visible);
                return;
              }
              setLoadingSource(true);
              setSourceError(null);
              void client
                .getPublishedSource(submissionId)
                .then(({ data }) => {
                  setSource(data.source);
                  setShowSource(true);
                })
                .catch(setSourceError)
                .finally(() => setLoadingSource(false));
            }}
          >
            <SourceIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      {sourceError != null && (
        <ErrorBanner english error={sourceError} title="Could not load submission source" />
      )}
      {source !== null && showSource && (
        <CodeView
          english
          source={source}
          highlight={
            new Set(
              grade.deductions
                .filter((item) => item.appeal?.status !== 'accepted')
                .flatMap((item) => (item.evidence ?? []).map((line) => line.line)),
            )
          }
          label="Original submission and highlighted evidence"
        />
      )}
      {grade.deductions.length > 0 && <h3>Deduction breakdown</h3>}
      {grade.deductions.map((item) => (
        <article key={item.constraintId} className="published-grade-deduction">
          <header className="row row-between">
            <h4>Constraint {item.constraintId}</h4>
            <div className="row">
              <Badge tone={item.appeal?.status === 'accepted' ? 'green' : 'red'}>
                {item.appeal?.status === 'accepted'
                  ? 'Deduction removed'
                  : `−${item.deductionTenths / 10} points`}
              </Badge>
              {item.appeal && (
                <Badge
                  tone={
                    item.appeal.status === 'pending'
                      ? 'amber'
                      : item.appeal.status === 'accepted'
                        ? 'green'
                        : 'gray'
                  }
                >
                  {labels[item.appeal.status]}
                </Badge>
              )}
            </div>
          </header>
          {item.constraintText && <p>{item.constraintText}</p>}
          {item.reason && <p className="muted small">{item.reason}</p>}
          {!!item.evidence?.length && (
            <details>
              <summary>Evidence ({item.evidence.length})</summary>
              <EvidenceList evidence={item.evidence} />
            </details>
          )}
          {item.appeal ? (
            <AppealState appeal={item.appeal} />
          ) : Date.now() >= Date.parse(grade.appealDeadline) ? (
            <p>The appeal deadline has passed.</p>
          ) : (
            <ReasonForm
              english
              label="Submit appeal"
              action={async (reason) => {
                await client.openAppeal(submissionId, item.constraintId, reason);
                refresh((n) => n + 1);
              }}
            />
          )}
        </article>
      ))}
    </section>
  );
}

function DecisionForm({
  decide,
}: {
  decide: (outcome: AppealOutcome, reason: string) => Promise<void>;
}) {
  const [outcome, setOutcome] = useState<AppealOutcome>('accepted');
  return (
    <>
      <label className="field">
        <span className="label">Decision</span>
        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value === 'rejected' ? 'rejected' : 'accepted')}
        >
          <option value="accepted">Accept appeal</option>
          <option value="rejected">Reject appeal</option>
        </select>
      </label>
      <ReasonForm english label="Save decision" action={(reason) => decide(outcome, reason)} />
    </>
  );
}

export function TaAppealsPanel({ labId }: { labId: number }) {
  const client = useClient();
  const [items, setItems] = useState<TaAppeal[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    void client
      .getAppeals(labId, ac.signal)
      .then(({ data }) => {
        if (!ac.signal.aborted) {
          setItems(data.items);
          setError(null);
        }
      })
      .catch((failure: unknown) => {
        if (!ac.signal.aborted && !isAbort(failure)) {
          setItems(null);
          setError(failure);
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [client, labId, revision]);
  return (
    <section
      className="card top-gap ta-appeals"
      aria-labelledby="ta-appeals-heading"
      aria-busy={loading}
    >
      <div className="card-head">
        <div className="row">
          <h2 id="ta-appeals-heading">Lab appeals</h2>
          {items && (
            <Badge tone="gray">
              {items.filter((item) => item.status === 'pending').length} pending
            </Badge>
          )}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={loading}
          onClick={() => refresh((n) => n + 1)}
        >
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {error != null ? (
        <ErrorBanner english error={error} title="Could not load appeals" />
      ) : (
        <>
          {items?.length === 0 && <EmptyState title="No appeals yet" />}
          {items
            ?.slice()
            .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
            .map((item) => (
              <article key={item.id} className="ta-appeal">
                <header className="row row-between">
                  <div>
                    <h3>Constraint {item.constraintId}</h3>
                    <div className="row small muted">
                      <span>
                        Submission{' '}
                        <code title={item.submissionId}>{shortId(item.submissionId)}</code>
                      </span>
                      <CopyButton english value={item.submissionId} label="Copy ID" />
                    </div>
                  </div>
                  <Badge
                    tone={
                      item.status === 'pending'
                        ? 'amber'
                        : item.status === 'accepted'
                          ? 'green'
                          : 'red'
                    }
                  >
                    {
                      { pending: 'Pending review', accepted: 'Accepted', rejected: 'Rejected' }[
                        item.status
                      ]
                    }
                  </Badge>
                </header>
                <div className="ta-appeal-details">
                  <section>
                    <h4>Student appeal</h4>
                    <time className="muted small" dateTime={item.createdAt}>
                      {formatLocal(item.createdAt, 'en-GB')}
                    </time>
                    <p>{item.reason}</p>
                  </section>
                  {item.decision && (
                    <section>
                      <h4>TA decision</h4>
                      <div className="muted small">
                        <time dateTime={item.decision.at}>
                          {formatLocal(item.decision.at, 'en-GB')}
                        </time>{' '}
                        · {item.decision.actorId}
                      </div>
                      <p>{item.decision.reason}</p>
                    </section>
                  )}
                </div>
                {item.deduction && (
                  <details className="ta-appeal-evidence">
                    <summary>Original deduction and evidence</summary>
                    <p>{item.deduction.text}</p>
                    <p className="muted">{item.deduction.reason}</p>
                    <EvidenceList evidence={item.deduction.evidence} />
                  </details>
                )}
                {item.status === 'pending' && (
                  <DecisionForm
                    decide={async (outcome, reason) => {
                      const { data } = await client.decideAppeal(item.id, outcome, reason);
                      setItems(
                        (current) =>
                          current?.map((row) => (row.id === data.id ? { ...row, ...data } : row)) ??
                          null,
                      );
                      refresh((n) => n + 1);
                    }}
                  />
                )}
              </article>
            ))}
        </>
      )}
    </section>
  );
}
