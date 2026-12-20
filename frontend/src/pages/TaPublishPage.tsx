import { useEffect, useMemo, useRef, useState } from 'react';
import { Lock, Send } from 'lucide-react';
import { ApiError, describeError, isAbort } from '../api/client';
import type { HumanGateSummary } from '../api/types';
import { TaAppealsPanel } from '../components/Appeals';
import {
  Badge,
  Banner,
  CopyButton,
  EmptyState,
  ErrorBanner,
  PageHeader,
  Spinner,
} from '../components/ui';
import { formatLocal, shortId, tenthsToPoints } from '../lib/format';
import { countReviews, groupBySubmission, provisionalDeduction } from '../lib/reviews';
import { parsePositiveInt } from '../lib/validation';
import { rememberLab, useData } from '../state/data';
import { useClient } from '../state/session';
import { useReviewFetcher } from '../state/ta-actions';
import { useToast } from '../state/toast';

export function TaPublishPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const toast = useToast();
  const { ta, setTa } = useData();
  const fetcher = useReviewFetcher();

  const [labInput, setLabInput] = useState(ta.activeLabId ? String(ta.activeLabId) : '');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [ack, setAck] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [humanGate, setHumanGate] = useState<HumanGateSummary | null>(null);
  const [summaryError, setSummaryError] = useState<unknown>(null);
  const [freezeError, setFreezeError] = useState<unknown>(null);
  const [listedLab, setListedLab] = useState<{ labId: number; deadline: string } | undefined>();
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);

  const labId = parsePositiveInt(labInput);
  const lab = labId !== null ? ta.labs[labId] : undefined;
  const snapshot = labId !== null ? ta.reviews[labId] : undefined;
  const items = useMemo(() => snapshot?.items ?? [], [snapshot]);
  const groups = useMemo(() => groupBySubmission(items), [items]);
  const counts = useMemo(() => countReviews(items), [items]);
  const receipt = labId !== null ? ta.publications[labId] : undefined;

  useEffect(() => {
    const controller = new AbortController();
    if (labId !== null) {
      void client
        .getLabs(controller.signal)
        .then(({ data }) => {
          if (!controller.signal.aborted) {
            setListedLab(data.items.find((item) => item.labId === labId));
          }
        })
        .catch(() => undefined);
    }
    return () => controller.abort();
  }, [client, labId]);

  useEffect(() => {
    if (labId === null) return;
    let active = true;
    setHumanGate(null);
    setSummaryError(null);
    setFreezeError(null);
    void client
      .getHumanGate(labId)
      .then((response) => {
        if (active) setHumanGate(response.data);
      })
      .catch((nextError: unknown) => {
        if (active && !isAbort(nextError)) setSummaryError(nextError);
      });
    return () => {
      active = false;
    };
  }, [client, labId]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const deadline =
    (listedLab?.labId === labId ? listedLab?.deadline : undefined) ?? lab?.deadlineIso;
  const deadlineMs = deadline ? Date.parse(deadline) : null;
  const beforeDeadline = deadlineMs !== null && now < deadlineMs;
  const emptyOrUnknown = !snapshot || items.length === 0;

  const doPublish = async () => {
    if (labId === null || inFlight.current || humanGate?.publicationReady === false) return;
    inFlight.current = true;
    setPublishing(true);
    setError(null);
    try {
      const res = await client.publish(labId);
      setTa((prev) => ({
        ...rememberLab(prev, {
          labId,
          classId: prev.labs[labId]?.classId ?? 0,
          origin: prev.labs[labId]?.origin ?? 'opened',
          deadlineIso: null,
          constraints: null,
          statement: null,
        }),
        publications: {
          ...prev.publications,
          [labId]: { publication: res.data, replayed: res.replayed },
        },
      }));
      toast(
        'success',
        res.replayed ? 'Retrieved the saved publication receipt.' : 'Lab published.',
      );
    } catch (e) {
      if (!isAbort(e)) setError(e);
    } finally {
      inFlight.current = false;
      setPublishing(false);
      setAck(false);
    }
  };

  const confirm = () => {
    dialog.current?.close();
    void doPublish();
  };

  const kind = error instanceof ApiError ? error.kind : '';
  const nextAction: Record<string, string> = {
    'deadline-not-reached': 'Wait until the deadline has passed, then try again.',
    'judging-pending': 'Wait for judging and checking to finish. Open Review to check progress.',
    'reviews-pending': 'Open Review and finish the outstanding decisions.',
    'publication-unavailable':
      'The service is busy. Retry the same request after the specified delay.',
    'workflow-conflict': 'The status changed. Refresh the queue to see the latest state.',
  };

  return (
    <>
      <PageHeader title="Publish results" icon={<Send size={20} />} />

      <div className="grid-2">
        <section className="card" aria-labelledby="pub-cond">
          <div className="card-head">
            <h2 id="pub-cond">Readiness and actions</h2>
          </div>
          <form
            className="row lab-lookup-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (labId !== null) {
                setTa((p) => ({ ...p, activeLabId: labId }));
                void fetcher.refresh(labId);
              }
            }}
          >
            <label className="grow">
              <span className="label">Lab ID</span>
              <input
                type="text"
                inputMode="numeric"
                value={labInput}
                onChange={(e) => setLabInput(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="btn btn-secondary"
              disabled={labId === null || fetcher.loading}
            >
              {fetcher.loading ? <Spinner label="Loading…" /> : '↻ Load reviews'}
            </button>
          </form>
          {fetcher.error ? (
            <ErrorBanner english error={fetcher.error} title="Could not load reviews" />
          ) : null}
          {summaryError ? (
            <ErrorBanner
              english
              error={summaryError}
              title="Could not load the Human Gate summary"
            />
          ) : null}
          {freezeError != null && (
            <ErrorBanner english error={freezeError} title="Could not freeze the review sample" />
          )}

          {humanGate && !humanGate.frozen ? (
            <button
              type="button"
              className="btn btn-secondary top-gap-sm"
              disabled={labId === null || beforeDeadline || publishing}
              onClick={() => {
                if (labId === null) return;
                setFreezeError(null);
                setPublishing(true);
                void client
                  .freezeHumanGate(labId)
                  .then(async (response) => {
                    setHumanGate(response.data);
                    await fetcher.refresh(labId);
                  })
                  .catch(setFreezeError)
                  .finally(() => setPublishing(false));
              }}
            >
              <Lock size={15} aria-hidden="true" />
              Freeze review sample
            </button>
          ) : null}
          {humanGate ? (
            <div className="metrics top-gap" aria-label="Human Gate summary">
              <Metric label="Original verdicts" value={humanGate.originalVerdictCount} />
              <Metric
                label="Pass / violation / unsure"
                value={`${humanGate.passCount} / ${humanGate.violationCount} / ${humanGate.unsureCount}`}
              />
              <Metric
                label="Sampled / non-sampled"
                value={`${humanGate.sampledPassCount} / ${humanGate.nonSampledPassCount}`}
              />
              <Metric
                label="Review required / done / pending"
                value={`${humanGate.requiredReviewCount} / ${humanGate.completedReviewCount} / ${humanGate.pendingReviewCount}`}
              />
            </div>
          ) : null}
          {humanGate && !humanGate.publicationReady ? (
            <Banner tone="warn" title="Not ready to publish">
              {beforeDeadline ? 'Wait until the submission deadline.' : null}
              {humanGate.blockingReasons.includes('processing-pending') && (
                <div>Wait for judging and checking to finish.</div>
              )}
              {humanGate.blockingReasons.includes('reviews-pending') && (
                <div>Complete the pending reviews in Review Submissions.</div>
              )}
              {!beforeDeadline &&
                !humanGate.frozen &&
                !humanGate.blockingReasons.includes('processing-pending') && (
                  <div>Freeze the review sample before publishing.</div>
                )}
            </Banner>
          ) : null}

          <div className="divider" />
          <ul className="help-list">
            <li>
              <strong>Deadline:</strong>{' '}
              {deadlineMs !== null && deadline ? (
                <>
                  {formatLocal(deadline, 'en-GB')} — local time{' '}
                  {now >= deadlineMs ? (
                    <Badge tone="blue">passed</Badge>
                  ) : (
                    <Badge tone="amber">upcoming</Badge>
                  )}{' '}
                  <span className="muted small">(server time is authoritative)</span>
                </>
              ) : (
                'Unavailable'
              )}
            </li>
            <li>
              <strong>Current reviews:</strong>{' '}
              {snapshot ? `${counts.total} items, ${counts.pending} pending` : 'not loaded'}{' '}
              <span className="muted small">— informational only.</span>
            </li>
          </ul>

          {receipt ? null : emptyOrUnknown ? (
            <Banner tone="warn" title="Review queue is empty or not loaded">
              An empty queue does not confirm readiness. Publishing an empty lab needs extra
              confirmation.
            </Banner>
          ) : null}

          {error ? (
            <ErrorBanner english error={error} title="Could not publish">
              {nextAction[kind] ? <p>{nextAction[kind]}</p> : null}
              {kind === 'reviews-pending' || kind === 'judging-pending' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate('/ta/reviews')}
                >
                  Open review
                </button>
              ) : null}
              {kind === 'publication-unavailable' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void doPublish()}
                  disabled={publishing}
                >
                  Retry the same request
                </button>
              ) : null}
              <span className="sr-only">{describeError(error, true)}</span>
            </ErrorBanner>
          ) : null}

          <div className="divider" />
          <div className="row row-between">
            <span className="muted small">Confirmation required.</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={labId === null || publishing || humanGate?.publicationReady === false}
              onClick={() => {
                setAck(false);
                dialog.current?.showModal();
              }}
            >
              {publishing ? <Spinner label="Publishing…" /> : 'Publish results'}
            </button>
          </div>
        </section>

        <section className="card" aria-labelledby="pub-receipt">
          <div className="card-head">
            <h2 id="pub-receipt">Publication receipt</h2>
          </div>
          {receipt ? (
            <>
              <Banner tone="success">
                {receipt.replayed
                  ? 'Retrieved the saved publication receipt.'
                  : 'Results published.'}
              </Banner>
              <dl className="kv">
                <dt>Lab ID</dt>
                <dd className="mono">{receipt.publication.labId}</dd>
                <dt>Status</dt>
                <dd>{receipt.publication.status}</dd>
                <dt>publishedAt</dt>
                <dd title={receipt.publication.publishedAt}>
                  {formatLocal(receipt.publication.publishedAt, 'en-GB')}{' '}
                  <span className="mono muted small">{receipt.publication.publishedAt}</span>
                </dd>
                <dt>publishedBy</dt>
                <dd className="mono">{receipt.publication.publishedBy}</dd>
                <dt>submissionCount</dt>
                <dd>{receipt.publication.submissionCount}</dd>
              </dl>
              <div className="row top-gap-sm">
                <CopyButton
                  english
                  value={JSON.stringify(receipt.publication, null, 2)}
                  label="Copy receipt JSON"
                />
              </div>
            </>
          ) : (
            <EmptyState title="No publication receipt yet" />
          )}
        </section>

        <section className="card" aria-labelledby="pub-prov">
          <div className="card-head">
            <h2 id="pub-prov">Provisional deductions (TA only)</h2>
          </div>
          {groups.length === 0 ? (
            <p className="muted">Load the review queue to see deductions.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Submission</th>
                    <th>Decisions made</th>
                    <th>Total confirmed deductions</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => {
                    const p = provisionalDeduction(g);
                    return (
                      <tr key={g.submissionId}>
                        <td className="mono" title={g.submissionId}>
                          {shortId(g.submissionId)}
                        </td>
                        <td>
                          {g.items.length - g.pending}/{g.items.length}
                        </td>
                        <td>
                          {p.complete
                            ? `${tenthsToPoints(p.deductionTenths)} points`
                            : 'Decisions pending'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <dialog ref={dialog} aria-labelledby="confirm-title">
        <h2 id="confirm-title">Confirm publication for lab {labId ?? '?'}</h2>
        <p className="top-gap-sm">Publishing cannot be undone from this workspace.</p>
        {receipt ? null : emptyOrUnknown ? (
          <label className="row top-gap-sm">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I understand the review queue is empty or not loaded and want to continue.</span>
          </label>
        ) : null}
        <div className="row row-between top-gap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!receipt && (emptyOrUnknown || humanGate?.publicationReady === false) && !ack}
            onClick={confirm}
          >
            Confirm publication
          </button>
        </div>
      </dialog>
      {labId !== null && <TaAppealsPanel key={labId} labId={labId} />}
    </>
  );
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="metric">
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}
