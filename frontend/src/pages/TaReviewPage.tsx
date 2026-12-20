import { Select } from '../components/ui/controls';
import { ClipboardCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { EvidenceLine, ReviewItem, SubmissionListItem, SubmissionTotals } from '../api/types';
import { CodeView, EvidenceList } from '../components/CodeView';
import {
  Badge,
  Banner,
  CheckerBadge,
  CopyButton,
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  FieldError,
  PageHeader,
  Spinner,
} from '../components/ui';
import { formatLocal, shortId, tenthsToPoints } from '../lib/format';
import { SafeMarkdown } from '../lib/markdown';
import {
  countReviews,
  groupBySubmission,
  matchEvidence,
  splitSourceLines,
  validateDecision,
} from '../lib/reviews';
import { LIMITS, parsePositiveInt } from '../lib/validation';
import { rememberLab, useData, type DecisionDraft } from '../state/data';
import { useClient, useDirtyFlag } from '../state/session';
import { sleep, useReviewFetcher } from '../state/ta-actions';
import { useToast } from '../state/toast';

const POLL_MS = 4000;
const POLL_MAX_MS = 120_000;

const jobLabels: Record<SubmissionListItem['status'], string> = {
  queued: 'Queued',
  leased: 'In progress',
  running: 'In progress',
  retry_wait: 'Waiting to retry',
  retrying: 'Waiting to retry',
  completed: 'Checker results available',
  failed: 'Infrastructure error',
};

const checkerReasons: Record<string, string> = {
  daily_requests: 'The daily model request limit was reached.',
  daily_tokens: 'The daily model token limit was reached.',
  lab_budget: 'The lab budget or request limit was reached.',
  quota_wait_exhausted: 'The quota wait limit was reached. A TA must check the source.',
  quota_deadline: 'The model deadline passed. A TA must check the source.',
  provider_retry_budget: 'The provider retry limit was reached.',
  invalid_evidence: 'Model evidence did not match the submission.',
  timeout: 'The model did not respond in time.',
};

function submissionStatus(row: SubmissionListItem): string {
  if (row.failureCode === 'model_quota_wait') return 'Waiting for model quota';
  if (row.modelQuotaBlocked === 1) return 'Model quota reached · TA review needed';
  if (row.checkerStatus === 'not_required') return 'Judging complete · Checker not required';
  return jobLabels[row.status];
}

export function TaReviewPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const toast = useToast();
  const { ta, setTa } = useData();
  const fetcher = useReviewFetcher();

  const [labInput, setLabInput] = useState(ta.activeLabId ? String(ta.activeLabId) : '');
  const [opening, setOpening] = useState(false);
  const [labError, setLabError] = useState<unknown>(null);
  const [selectedSub, setSelectedSub] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);
  const [submissions, setSubmissions] = useState<SubmissionListItem[]>([]);
  const [totals, setTotals] = useState<SubmissionTotals | null>(null);
  const [offset, setOffset] = useState(0);
  const [source, setSource] = useState<{ id: string; text: string } | null>(null);
  const [sourceError, setSourceError] = useState<unknown>(null);
  const [retrying, setRetrying] = useState(false);
  const [filter, setFilter] = useState('all');
  const [listRevision, refreshList] = useState(0);
  const savingRef = useRef(false);

  const labId = ta.activeLabId;
  const lab = labId !== null ? ta.labs[labId] : undefined;
  const snapshot = labId !== null ? ta.reviews[labId] : undefined;
  const items = useMemo(() => snapshot?.items ?? [], [snapshot]);
  const groups = useMemo(() => groupBySubmission(items), [items]);
  const counts = useMemo(() => countReviews(items), [items]);
  const published = labId !== null && ta.publications[labId] !== undefined;

  const anyDraft = Object.values(ta.drafts).some(
    (d) => d.decision !== null || d.reason !== '' || d.evidence.length > 0,
  );
  useDirtyFlag('ta-drafts', anyDraft);

  // Keep selection valid as the queue changes.
  const activeSub = selectedSub ?? groups[0]?.submissionId ?? submissions[0]?.submissionId;
  const activeGroup = groups.find((g) => g.submissionId === activeSub);
  const activeJob = submissions.find((row) => row.submissionId === activeSub);
  const visibleSource = source?.id === activeSub ? source?.text : undefined;
  const activeItem =
    activeGroup?.items.find((i) => i.reviewId === selectedRow) ?? activeGroup?.items[0];

  // Auto-load the queue when arriving with a known lab and no snapshot yet.
  const loadedFor = useRef<number | null>(null);
  useEffect(() => {
    if (labId !== null && !ta.reviews[labId] && loadedFor.current !== labId) {
      loadedFor.current = labId;
      void fetcher.refresh(labId);
    }
  }, [labId, ta.reviews, fetcher]);

  useEffect(() => {
    if (labId === null) return;
    let active = true;
    void client
      .getSubmissions(labId, undefined, offset)
      .then(({ data }) => {
        if (active) {
          setSubmissions(data.items);
          setTotals(data.totals ?? null);
        }
      })
      .catch((error: unknown) => {
        if (active && !isAbort(error)) setLabError(error);
      });
    return () => {
      active = false;
    };
  }, [client, labId, listRevision, offset]);

  useEffect(() => {
    setSource(null);
    setSourceError(null);
    if (!activeSub) return;
    const controller = new AbortController();
    void client
      .getSubmissionDetail(activeSub, controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setSource({ id: activeSub, text: data.source });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSourceError(error);
      });
    return () => controller.abort();
  }, [activeSub, client]);

  // Bounded polling: one outstanding request, 4s apart, max 2 minutes, abortable.
  const refreshRef = useRef(fetcher.refresh);
  refreshRef.current = fetcher.refresh;
  useEffect(() => {
    if (!polling || labId === null) return;
    const ac = new AbortController();
    const end = Date.now() + POLL_MAX_MS;
    void (async () => {
      while (!ac.signal.aborted && Date.now() < end) {
        await sleep(POLL_MS, ac.signal);
        if (ac.signal.aborted) return;
        await refreshRef.current(labId);
        refreshList((n) => n + 1);
      }
      if (!ac.signal.aborted) setPolling(false);
    })();
    return () => ac.abort();
  }, [polling, labId]);

  const openLab = async (id: number) => {
    setOpening(true);
    setLabError(null);
    setSaveError(null);
    setPolling(false);
    try {
      const res = await client.getLab(id);
      if (id !== labId) {
        setSubmissions([]);
        setTotals(null);
        setOffset(0);
      }
      setTa((prev) =>
        rememberLab(prev, {
          labId: res.data.labId,
          classId: res.data.classId,
          origin: 'opened',
          deadlineIso: null,
          constraints: null,
          statement: res.data.statement,
        }),
      );
      setSelectedSub(null);
      setSelectedRow(null);
      loadedFor.current = id;
      await fetcher.refresh(id);
    } catch (e) {
      if (!isAbort(e)) setLabError(e);
    } finally {
      setOpening(false);
    }
  };

  const onOpen = () => {
    const id = parsePositiveInt(labInput);
    if (id === null) {
      setLabError(
        new ApiError({
          status: 0,
          kind: 'validation',
          title: 'Invalid ID',
          detail: 'Lab ID must be a positive integer without leading zeros.',
        }),
      );
      return;
    }
    void openLab(id);
  };

  const setDraft = (reviewId: string, base: number, patch: Partial<DecisionDraft>) =>
    setTa((prev) => {
      const current = prev.drafts[reviewId] ?? {
        decision: null,
        reason: '',
        evidence: [],
        baseVersion: base,
      };
      return { ...prev, drafts: { ...prev.drafts, [reviewId]: { ...current, ...patch } } };
    });

  const save = async (item: ReviewItem, draft: DecisionDraft) => {
    if (savingRef.current || draft.decision === null || labId === null) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      await client.decide(item.reviewId, {
        decision: draft.decision,
        evidence: draft.evidence,
        reason: draft.reason,
        expectedVersion: item.reviewVersion,
      });
      setTa((prev) => {
        const next = { ...prev.drafts };
        delete next[item.reviewId];
        return { ...prev, drafts: next };
      });
      toast('success', `Saved the decision for ${item.constraintId} (204).`);
      await fetcher.refresh(labId);
    } catch (e) {
      if (isAbort(e)) return;
      setSaveError(e);
      if (e instanceof ApiError && e.status === 409) await fetcher.refresh(labId);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const retry = async (id: string) => {
    setRetrying(true);
    setSaveError(null);
    try {
      await client.retrySubmission(id);
      refreshList((n) => n + 1);
      toast('success', 'Submission queued for retry.');
    } catch (error) {
      if (!isAbort(error)) setSaveError(error);
    } finally {
      setRetrying(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Review submissions"
        icon={<ClipboardCheck size={20} />}
        actions={
          labId !== null ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  refreshList((n) => n + 1);
                  void fetcher.refresh(labId);
                }}
                disabled={fetcher.loading}
              >
                {fetcher.loading ? <Spinner label="Loading…" /> : '↻ Refresh'}
              </button>
              <button
                type="button"
                className={polling ? 'btn btn-primary' : 'btn btn-secondary'}
                aria-pressed={polling}
                onClick={() => setPolling((v) => !v)}
                title="Refreshes every 4 seconds for up to 2 minutes"
              >
                {polling ? '■ Stop monitoring' : '⏱ Monitor (2 minutes)'}
              </button>
            </>
          ) : null
        }
      />

      <section className="card" aria-labelledby="open-lab">
        <div className="card-head">
          <h2 id="open-lab">Open lab</h2>
        </div>
        <form
          className="row lab-lookup-form"
          onSubmit={(e) => {
            e.preventDefault();
            onOpen();
          }}
        >
          <label className="grow">
            <span className="label">Lab ID</span>
            <input
              type="text"
              inputMode="numeric"
              value={labInput}
              onChange={(e) => setLabInput(e.target.value)}
              placeholder="e.g. 2"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={opening}>
            {opening ? <Spinner label="Opening…" /> : 'Open lab'}
          </button>
        </form>
        {ta.labOrder.length > 0 ? (
          <div className="row top-gap-sm" role="group" aria-label="Labs in this session">
            <span className="muted small">In this session:</span>
            {ta.labOrder.map((id) => (
              <button
                key={id}
                type="button"
                className={id === labId ? 'lab-chip selected' : 'lab-chip'}
                onClick={() => {
                  setLabInput(String(id));
                  void openLab(id);
                }}
              >
                Lab #{id}
              </button>
            ))}
          </div>
        ) : null}
        {labError ? <ErrorBanner english error={labError} title="Could not open lab" /> : null}
        {lab ? (
          <>
            <div className="divider" />
            <dl className="kv">
              <dt>Lab ID</dt>
              <dd className="mono">{lab.labId}</dd>
              <dt>Class ID</dt>
              <dd className="mono">{lab.classId}</dd>
              <dt>Deadline</dt>
              <dd>
                {lab.deadlineIso
                  ? `${formatLocal(lab.deadlineIso, 'en-GB')} (recorded when the lab was created)`
                  : 'Unavailable'}
              </dd>
              <dt>Constraints / tests</dt>
              <dd>
                {lab.constraints
                  ? `${lab.constraints.length} constraint (recorded locally)`
                  : 'Unavailable'}
              </dd>
            </dl>
            {lab.statement ? (
              <details>
                <summary>Problem statement</summary>
                <div className="statement-box">
                  <SafeMarkdown source={lab.statement} />
                </div>
              </details>
            ) : null}
          </>
        ) : null}
      </section>

      {labId === null ? (
        <div className="stack top-gap">
          <EmptyState title="No lab selected">
            Enter an assigned lab ID or{' '}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/ta/create')}
            >
              create a lab
            </button>
            .
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="metrics top-gap" aria-label="Review summary">
            <Metric label="Total submissions" value={totals?.total ?? submissions.length} />
            <Metric label="Current review items" value={counts.total} />
            <Metric label="Pending decisions" value={counts.pending} />
            <Metric label="TA: pass" value={counts.decidedPass} />
            <Metric label="TA: violation" value={counts.decidedViolation} />
            <Metric label="Checker: unsure" value={counts.checkerUnsure} />
          </div>
          <section className="card top-gap" aria-label="Submission progress">
            <h2>Submission progress</h2>
            <label className="field">
              <span>Filter by status</span>
              <Select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">All</option>
                <option value="working">Judging or queued</option>
                <option value="completed">Completed</option>
                <option value="failed">Infrastructure error</option>
              </Select>
            </label>
            {totals && (
              <p>
                {totals.completed} completed · {totals.failed} failed ·{' '}
                {totals.total - totals.completed - totals.failed} in progress
              </p>
            )}
            <div className="group-list">
              {submissions
                .filter(
                  (row) =>
                    filter === 'all' ||
                    (filter === 'working'
                      ? !['completed', 'failed'].includes(row.status)
                      : row.status === filter),
                )
                .map((row) => (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    key={row.submissionId}
                    aria-pressed={activeSub === row.submissionId}
                    onClick={() => {
                      setSelectedSub(row.submissionId);
                      setSelectedRow(null);
                      setSaveError(null);
                    }}
                  >
                    {shortId(row.submissionId)} · Judge {row.judgeVerdict ?? 'pending'} ·{' '}
                    {submissionStatus(row)}
                  </button>
                ))}
            </div>
            {totals && totals.total > 100 && (
              <div className="row top-gap-sm">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={offset === 0}
                  onClick={() => setOffset(offset - 100)}
                >
                  Previous page
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={offset + 100 >= totals.total}
                  onClick={() => setOffset(offset + 100)}
                >
                  Trang sau
                </button>
              </div>
            )}
            {activeJob?.waitingUntil && (
              <p>Estimated start: {formatLocal(activeJob.waitingUntil, 'en-GB')}</p>
            )}
            {activeJob?.status === 'failed' && !published && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={retrying}
                onClick={() => void retry(activeJob.submissionId)}
              >
                Retry judging
              </button>
            )}
            {!activeItem && saveError != null && (
              <ErrorBanner english error={saveError} title="Could not retry judging" />
            )}
            {sourceError != null && (
              <ErrorBanner english error={sourceError} title="Could not load the original source" />
            )}
            {!activeItem && visibleSource !== undefined && (
              <CodeView english source={visibleSource} label="Original submission" />
            )}
          </section>
          {published ? (
            <Banner tone="warn" title="Lab published in this session">
              Decisions are locked.
            </Banner>
          ) : null}
          {fetcher.error ? (
            <ErrorBanner english error={fetcher.error} title="Could not load the review queue" />
          ) : null}

          {!snapshot && fetcher.loading ? (
            <div className="card">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : groups.length === 0 ? (
            <EmptyState title="No review items available yet">
              Monitor or refresh to check progress.
            </EmptyState>
          ) : (
            <div className="review-grid">
              <section className="card" aria-labelledby="groups-h">
                <h2 id="groups-h">Submissions</h2>
                <div className="group-list">
                  {groups.map((g, idx) => (
                    <button
                      key={g.submissionId}
                      type="button"
                      className={
                        g.submissionId === activeGroup?.submissionId
                          ? 'group-item selected'
                          : 'group-item'
                      }
                      aria-pressed={g.submissionId === activeGroup?.submissionId}
                      onClick={() => {
                        setSelectedSub(g.submissionId);
                        setSelectedRow(null);
                      }}
                    >
                      <strong>Submission #{idx + 1}</strong>
                      <div className="mono small muted">{shortId(g.submissionId)}</div>
                      <div className="item-badges">
                        <Badge tone="gray">{g.items.length} constraint</Badge>
                        {g.pending > 0 ? (
                          <Badge tone="amber" icon="…">
                            {g.pending} pending
                          </Badge>
                        ) : (
                          <Badge tone="green" icon="✓">
                            all decided
                          </Badge>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {activeGroup && activeItem ? (
                <>
                  <section className="card" aria-labelledby="cons-h">
                    <div className="card-head">
                      <h2 id="cons-h">Constraints</h2>
                      <span className="row">
                        <span className="mono small">{activeGroup.submissionId}</span>
                        <CopyButton english value={activeGroup.submissionId} label="Copy UUID" />
                      </span>
                    </div>
                    <div className="group-list">
                      {activeGroup.items.map((it) => (
                        <button
                          key={it.reviewId}
                          type="button"
                          className={
                            it.reviewId === activeItem.reviewId
                              ? 'constraint-item selected'
                              : 'constraint-item'
                          }
                          aria-pressed={it.reviewId === activeItem.reviewId}
                          onClick={() => setSelectedRow(it.reviewId)}
                        >
                          <div className="row row-between">
                            <strong>{it.constraintId}</strong>
                            <span className="small muted">
                              Deduct {tenthsToPoints(it.deductionTenths)} points
                            </span>
                          </div>
                          <div className="item-badges">
                            <CheckerBadge verdict={it.verdict} />
                            <DecisionBadge decision={it.decision} />
                            {ta.drafts[it.reviewId] ? (
                              <Badge tone="blue">draft available</Badge>
                            ) : null}
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="divider" />
                    <ConstraintDetail
                      item={activeItem}
                      source={visibleSource}
                      draftEvidence={ta.drafts[activeItem.reviewId]?.evidence ?? []}
                    />
                    <div className="divider" />
                  </section>

                  <DecisionEditor
                    key={activeItem.reviewId}
                    item={activeItem}
                    draft={ta.drafts[activeItem.reviewId]}
                    source={visibleSource}
                    locked={published}
                    saving={saving}
                    error={saveError}
                    onChange={(patch) =>
                      setDraft(activeItem.reviewId, activeItem.reviewVersion, patch)
                    }
                    onRebase={() =>
                      setDraft(activeItem.reviewId, activeItem.reviewVersion, {
                        baseVersion: activeItem.reviewVersion,
                      })
                    }
                    onDiscard={() =>
                      setTa((prev) => {
                        const next = { ...prev.drafts };
                        delete next[activeItem.reviewId];
                        return { ...prev, drafts: next };
                      })
                    }
                    onSave={(d) => void save(activeItem, d)}
                  />
                </>
              ) : null}
            </div>
          )}
        </>
      )}
    </>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="metric">
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function ConstraintDetail({
  item,
  source,
  draftEvidence,
}: {
  item: ReviewItem;
  source: string | undefined;
  draftEvidence: EvidenceLine[];
}) {
  const hits = new Set<number>([
    ...item.evidence.map((e) => e.line),
    ...draftEvidence.map((e) => e.line),
  ]);
  const mismatched =
    source !== undefined && item.evidence.some((e) => matchEvidence(source, e) === 'mismatch');
  return (
    <div>
      <div className="row row-between">
        <h3>Constraint {item.constraintId}</h3>
        <CheckerBadge verdict={item.verdict} />
      </div>
      <p>{item.constraintText}</p>
      <p className="small muted">
        Configured deduction: {tenthsToPoints(item.deductionTenths)} points · review version{' '}
        {item.reviewVersion}
      </p>
      <h4 className="top-gap-sm">Checker reason</h4>
      <p>
        {item.reason ? (
          (checkerReasons[item.reason] ?? item.reason)
        ) : (
          <span className="muted">No reason provided.</span>
        )}
      </p>
      <h4 className="top-gap-sm">Checker evidence</h4>
      <EvidenceList
        evidence={item.evidence}
        mark={(line, text) => matchEvidence(source, { line, text })}
      />
      {source !== undefined ? (
        <>
          {mismatched ? (
            <Banner tone="warn" title="Source does not match the evidence">
              Some evidence does not match the source. Verify that it belongs to this submission.
            </Banner>
          ) : null}
          <CodeView english source={source} highlight={hits} label="Original student submission" />
        </>
      ) : null}
    </div>
  );
}

function DecisionEditor({
  item,
  draft,
  source,
  locked,
  saving,
  error,
  onChange,
  onRebase,
  onDiscard,
  onSave,
}: {
  item: ReviewItem;
  draft: DecisionDraft | undefined;
  source: string | undefined;
  locked: boolean;
  saving: boolean;
  error: unknown;
  onChange: (patch: Partial<DecisionDraft>) => void;
  onRebase: () => void;
  onDiscard: () => void;
  onSave: (draft: DecisionDraft) => void;
}) {
  const d: DecisionDraft = draft ?? {
    decision: null,
    reason: '',
    evidence: [],
    baseVersion: item.reviewVersion,
  };
  const conflict = draft !== undefined && draft.baseVersion !== item.reviewVersion;
  const check = validateDecision({
    decision: d.decision,
    reason: d.reason,
    evidence: d.evidence,
    expectedVersion: item.reviewVersion,
  });
  const [endLine, setEndLine] = useState('');
  const [lineNo, setLineNo] = useState('');
  const [lineErr, setLineErr] = useState<string | null>(null);

  const addRange = () => {
    const from = parsePositiveInt(lineNo);
    const to = endLine ? parsePositiveInt(endLine) : from;
    const lines = source === undefined ? [] : splitSourceLines(source);
    if (
      from === null ||
      to === null ||
      from > to ||
      to > lines.length ||
      to - from >= LIMITS.evidenceEntries
    ) {
      setLineErr('Select a valid range in the original submission.');
      return;
    }
    const evidence = new Map(d.evidence.map((line) => [line.line, line]));
    for (let line = from; line <= to; line++) evidence.set(line, { line, text: lines[line - 1]! });
    if (evidence.size > LIMITS.evidenceEntries) {
      setLineErr(`Evidence is limited to ${LIMITS.evidenceEntries} lines.`);
      return;
    }
    onChange({ evidence: [...evidence.values()].sort((a, b) => a.line - b.line) });
    setLineErr(null);
    setLineNo('');
    setEndLine('');
  };
  const canSave =
    !locked && !conflict && !saving && check.errors.length === 0 && d.decision !== null;

  return (
    <section className="card" aria-labelledby="dec-h">
      <h2 id="dec-h">TA decision</h2>
      <p className="small muted">
        {item.constraintId} · saved decision: <strong>{item.decision ?? 'undecided'}</strong>{' '}
        (version {item.reviewVersion})
      </p>

      {conflict ? (
        <Banner
          tone="warn"
          title={`Review changed (v${draft?.baseVersion} → v${item.reviewVersion})`}
        >
          Your draft is based on an older review. Check the latest version before applying your
          draft.
          <div className="row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRebase}>
              Apply draft to v{item.reviewVersion}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onDiscard}>
              Discard draft
            </button>
          </div>
        </Banner>
      ) : null}

      <fieldset className="plain" disabled={locked}>
        <legend>Decision (required)</legend>
        <div className="decision-choice">
          {(['pass', 'violation'] as const).map((v) => (
            <label key={v} className={d.decision === v ? `sel-${v}` : ''}>
              <input
                type="radio"
                name={`dec-${item.reviewId}`}
                checked={d.decision === v}
                onChange={() => onChange({ decision: v })}
              />
              {v === 'pass' ? '✓ Pass' : '✕ Violation'}
            </label>
          ))}
        </div>

        <div className="label">Evidence (exact lines from the original source)</div>
        {item.evidence.length > 0 ? (
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                const evidence = new Map(d.evidence.map((line) => [line.line, line]));
                for (const line of item.evidence) evidence.set(line.line, line);
                onChange({ evidence: [...evidence.values()].sort((a, b) => a.line - b.line) });
              }}
            >
              ＋ Add all checker evidence
            </button>
          </div>
        ) : null}
        <div className="evidence-edit">
          {d.evidence.length === 0 ? <span className="muted small">No lines selected.</span> : null}
          {d.evidence.map((e, i) => (
            <div className="evidence-entry" key={`${e.line}-${i}`}>
              <span className="mono muted">{e.line}</span>
              <code>{e.text}</code>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Remove line ${e.line}`}
                onClick={() => onChange({ evidence: d.evidence.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="add-line">
          <label>
            <span className="sr-only">Line number</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Start line"
              value={lineNo}
              onChange={(e) => setLineNo(e.target.value)}
            />
          </label>
          <label>
            <span className="sr-only">End line</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="End line (optional)"
              value={endLine}
              onChange={(e) => setEndLine(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={addRange}
            disabled={source === undefined}
          >
            Add line range
          </button>
        </div>
        <FieldError messages={lineErr ? [lineErr] : []} />

        <label className="field top-gap-sm">
          <span className="label">
            Reason ({d.reason.length}/{LIMITS.reasonChars})
          </span>
          <textarea
            rows={4}
            value={d.reason}
            onChange={(e) => onChange({ reason: e.target.value })}
            placeholder="Enter your reason after checking the source."
          />
        </label>
      </fieldset>

      {d.decision !== null && check.errors.length > 0 ? (
        <ul className="field-errors small" role="status">
          {check.errors.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : null}
      {error ? <ErrorBanner english error={error} title="Could not save the decision" /> : null}
      <div className="divider" />
      <div className="row row-between">
        {draft ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDiscard}>
            Discard draft
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!canSave}
          onClick={() => onSave(d)}
        >
          {saving ? <Spinner label="Saving…" /> : 'Save decision'}
        </button>
      </div>
      {locked ? <p className="hint">This lab is published. Decisions are locked.</p> : null}
    </section>
  );
}
