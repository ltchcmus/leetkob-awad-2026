import { Select } from '../components/ui/controls';
import { FilePlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, describeError, isAbort } from '../api/client';
import type { ClassSummary } from '../api/types';
import { SafeMarkdown } from '../lib/markdown';
import { loadSortMergeTemplate } from '../lib/fixtures';
import {
  byteLength,
  formatBytes,
  formatLocal,
  localTimeZoneLabel,
  tenthsToPoints,
  toLocalInputValue,
} from '../lib/format';
import {
  LIMITS,
  localInputToIso,
  validateLabDraft,
  type ConstraintDraft,
  type LabDraft,
  type TestDraft,
} from '../lib/validation';
import {
  Badge,
  Banner,
  CopyButton,
  ErrorBanner,
  FieldError,
  PageHeader,
  Spinner,
} from '../components/ui';
import { rememberLab, useData } from '../state/data';
import { useClient, useDirtyFlag } from '../state/session';
import { useToast } from '../state/toast';

const key = () => crypto.randomUUID();

function freshDeadline(minutes: number): string {
  const d = new Date(Date.now() + minutes * 60_000);
  d.setSeconds(0, 0);
  return toLocalInputValue(d);
}

export function TaCreatePage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const toast = useToast();
  const { ta, setTa } = useData();
  const draft = ta.createDraft;
  useDirtyFlag('ta-create', ta.createDraftDirty);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<number | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [openTest, setOpenTest] = useState<string | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const inFlight = useRef(false);

  useEffect(() => {
    let alive = true;
    void client
      .getClasses()
      .then((response) => {
        if (alive) setClasses(response.data.items);
      })
      .catch((nextError: unknown) => {
        if (alive && !isAbort(nextError)) setError(nextError);
      });
    return () => {
      alive = false;
    };
  }, [client]);

  const validation = useMemo(() => validateLabDraft(draft), [draft]);
  const serverErrors = useMemo(() => {
    const map: Record<string, string[]> = {};
    if (error instanceof ApiError) {
      for (const f of error.fieldErrors) (map[f.pointer] ??= []).push(f.detail);
    }
    return map;
  }, [error]);
  const errFor = (pointer: string): string[] => [
    ...(showErrors ? (validation.errors[pointer] ?? []) : []),
    ...(serverErrors[pointer] ?? []),
  ];

  const update = (fn: (d: LabDraft) => LabDraft) =>
    setTa((prev) => ({ ...prev, createDraft: fn(prev.createDraft), createDraftDirty: true }));

  const importTemplate = async () => {
    if (
      ta.createDraftDirty &&
      !window.confirm('Loading the template will replace your draft. Continue?')
    )
      return;
    setLoadingTemplate(true);
    try {
      const t = await loadSortMergeTemplate();
      setTa((prev) => ({
        ...prev,
        createDraft: {
          classId: String(t.classId),
          deadlineLocal: freshDeadline(30),
          statement: t.statement,
          constraints: t.constraints.map((c) => ({
            key: key(),
            id: c.id,
            text: c.text,
            points: tenthsToPoints(c.deductionTenths),
          })),
          tests: t.tests.map((x) => ({
            key: key(),
            input: x.input,
            expectedOutput: x.expectedOutput,
          })),
        },
        createDraftDirty: true,
      }));
      setCreated(null);
      setError(null);
      setShowErrors(false);
      toast('info', 'Loaded the merge sort template (7 tests, 2 constraints).');
    } finally {
      setLoadingTemplate(false);
    }
  };

  const submit = async () => {
    setShowErrors(true);
    if (!validation.request || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    setCreated(null);
    const request = validation.request;
    try {
      const res = await client.createLab(request);
      const labId = res.data.labId;
      setTa((prev) => ({
        ...rememberLab(prev, {
          labId,
          classId: request.classId,
          origin: 'created',
          deadlineIso: request.deadline,
          constraints: request.constraints,
          statement: request.statement,
        }),
        createDraftDirty: false,
      }));
      setCreated(labId);
      toast('success', `Created lab #${labId}.`);
    } catch (e) {
      if (!isAbort(e)) setError(e);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const setConstraint = (k: string, patch: Partial<ConstraintDraft>) =>
    update((d) => ({
      ...d,
      constraints: d.constraints.map((c) => (c.key === k ? { ...c, ...patch } : c)),
    }));
  const setTest = (k: string, patch: Partial<TestDraft>) =>
    update((d) => ({ ...d, tests: d.tests.map((t) => (t.key === k ? { ...t, ...patch } : t)) }));

  const isoPreview = localInputToIso(draft.deadlineLocal);
  const past = isoPreview !== null && new Date(isoPreview).getTime() <= Date.now();
  const unknownOutcome = error instanceof ApiError && (error.timeout || error.network);

  return (
    <>
      <PageHeader
        title="Create a lab"
        icon={<FilePlus size={20} />}
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={importTemplate}
            disabled={loadingTemplate}
          >
            {loadingTemplate ? <Spinner label="Loading…" /> : 'Use merge sort template'}
          </button>
        }
      />

      {created !== null ? (
        <Banner tone="success" title="Lab created">
          <div className="row">
            <span>Lab ID:</span>
            <code className="mono">{created}</code>
            <CopyButton english value={String(created)} label="Copy ID" />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/ta/reviews')}
            >
              Open review
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/ta/publish')}
            >
              Publish
            </button>
          </div>
        </Banner>
      ) : null}
      {error ? (
        <ErrorBanner english error={error} title="Could not create lab">
          {unknownOutcome ? (
            <p>
              <strong>It is unclear whether the lab was created.</strong> The request was not
              retried. Ask an operator to check before trying again to avoid creating a duplicate.
            </p>
          ) : (
            <p className="small">Your draft is still available.</p>
          )}
        </ErrorBanner>
      ) : null}

      <div className="grid-2">
        <div className="stack">
          <section className="card" aria-labelledby="sec-info">
            <div className="card-head">
              <h2 id="sec-info">1 · Lab details</h2>
            </div>
            <label className="field">
              <span className="label">Assigned class</span>
              <Select
                value={draft.classId}
                className={errFor('/classId').length ? 'invalid' : ''}
                onChange={(e) => update((d) => ({ ...d, classId: e.target.value }))}
              >
                <option value="">Select a class…</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} (#{item.id})
                  </option>
                ))}
              </Select>
              <FieldError messages={errFor('/classId')} />
            </label>
            <label className="field">
              <span className="label">Deadline ({localTimeZoneLabel()})</span>
              <input
                type="datetime-local"
                value={draft.deadlineLocal}
                className={errFor('/deadline').length ? 'invalid' : ''}
                onChange={(e) => update((d) => ({ ...d, deadlineLocal: e.target.value }))}
              />
              <div className="deadline-presets" role="group" aria-label="Deadline shortcuts">
                {[15, 30, 60, 1440].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => update((d) => ({ ...d, deadlineLocal: freshDeadline(m) }))}
                  >
                    {m < 60 ? `+${m} min` : m === 60 ? '+1 hour' : '+1 day'}
                  </button>
                ))}
              </div>
              <FieldError messages={errFor('/deadline')} />
              {past && (
                <span className="hint">The deadline has passed. Students cannot submit.</span>
              )}
            </label>
            <label className="field">
              <span className="label">Problem statement (Markdown)</span>
              <textarea
                rows={9}
                value={draft.statement}
                className={errFor('/statement').length ? 'invalid' : ''}
                onChange={(e) => update((d) => ({ ...d, statement: e.target.value }))}
              />
              <FieldError messages={errFor('/statement')} />
            </label>
            {draft.statement.trim() ? (
              <details>
                <summary>Preview statement</summary>
                <div className="statement-box">
                  <SafeMarkdown source={draft.statement} />
                </div>
              </details>
            ) : null}
          </section>

          <section className="card" aria-labelledby="sec-cons">
            <div className="card-head">
              <h2 id="sec-cons">2 · Constraints ({draft.constraints.length})</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  update((d) => ({
                    ...d,
                    constraints: [
                      ...d.constraints,
                      { key: key(), id: `C${d.constraints.length + 1}`, text: '', points: '1.0' },
                    ],
                  }))
                }
                disabled={draft.constraints.length >= LIMITS.maxConstraints}
              >
                ＋ Add constraint
              </button>
            </div>
            <FieldError messages={errFor('/constraints')} />
            {draft.constraints.length === 0 ? (
              <p className="muted">Add a constraint or use the template.</p>
            ) : null}
            {draft.constraints.map((c, i) => (
              <div className="row-card" key={c.key}>
                <div className="constraint-row">
                  <label>
                    <span className="label">ID</span>
                    <input
                      type="text"
                      value={c.id}
                      className={errFor(`/constraints/${i}/id`).length ? 'invalid' : ''}
                      onChange={(e) => setConstraint(c.key, { id: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="label">Description</span>
                    <textarea
                      rows={3}
                      value={c.text}
                      className={errFor(`/constraints/${i}/text`).length ? 'invalid' : ''}
                      onChange={(e) => setConstraint(c.key, { text: e.target.value })}
                    />
                  </label>
                  <label>
                    <span className="label">Deduction (0–10)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={c.points}
                      className={
                        errFor(`/constraints/${i}/deductionTenths`).length ? 'invalid' : ''
                      }
                      onChange={(e) => setConstraint(c.key, { points: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    aria-label={`Remove constraint ${c.id || i + 1}`}
                    onClick={() =>
                      update((d) => ({
                        ...d,
                        constraints: d.constraints.filter((x) => x.key !== c.key),
                      }))
                    }
                  >
                    Remove
                  </button>
                </div>
                <FieldError
                  messages={[
                    ...errFor(`/constraints/${i}/id`),
                    ...errFor(`/constraints/${i}/text`),
                    ...errFor(`/constraints/${i}/deductionTenths`),
                  ]}
                />
              </div>
            ))}
            <p className="hint">Deductions are fixed when you create the lab.</p>
          </section>
        </div>

        <div className="stack">
          <section className="card" aria-labelledby="sec-tests">
            <div className="card-head">
              <h2 id="sec-tests">3 · Test cases ({draft.tests.length})</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const t = { key: key(), input: '', expectedOutput: '' };
                  update((d) => ({ ...d, tests: [...d.tests, t] }));
                  setOpenTest(t.key);
                }}
                disabled={draft.tests.length >= LIMITS.maxTests}
              >
                ＋ Add test
              </button>
            </div>
            <FieldError messages={errFor('/tests')} />
            {draft.tests.length === 0 ? (
              <p className="muted">Add a test case or use the template.</p>
            ) : null}
            {draft.tests.map((t, i) => {
              const open = openTest === t.key;
              return (
                <div className="row-card" key={t.key}>
                  <div className="test-summary">
                    <strong>Test {String(i + 1).padStart(2, '0')}</strong>
                    <Badge tone="gray">in {formatBytes(byteLength(t.input))}</Badge>
                    <Badge tone="gray">out {formatBytes(byteLength(t.expectedOutput))}</Badge>
                    <span className="grow" />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-expanded={open}
                      onClick={() => setOpenTest(open ? null : t.key)}
                    >
                      {open ? 'Collapse' : 'View or edit'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      aria-label={`Remove test ${i + 1}`}
                      onClick={() =>
                        update((d) => ({ ...d, tests: d.tests.filter((x) => x.key !== t.key) }))
                      }
                    >
                      Remove
                    </button>
                  </div>
                  {open ? (
                    <div className="test-edit">
                      <label>
                        <span className="label">Input</span>
                        <textarea
                          value={t.input}
                          spellCheck={false}
                          onChange={(e) => setTest(t.key, { input: e.target.value })}
                        />
                      </label>
                      <label>
                        <span className="label">Expected output</span>
                        <textarea
                          value={t.expectedOutput}
                          spellCheck={false}
                          onChange={(e) => setTest(t.key, { expectedOutput: e.target.value })}
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}
            <p className="hint">Input and output may be empty.</p>
          </section>

          <section className="card" aria-labelledby="sec-send">
            <h2 id="sec-send">Submit lab</h2>
            <dl className="kv">
              <dt>Request size</dt>
              <dd>
                {formatBytes(validation.bodyBytes)} / {formatBytes(LIMITS.createBodyBytes)}
              </dd>
              <dt>Deadline UTC</dt>
              <dd>
                {isoPreview
                  ? `${isoPreview} (${formatLocal(isoPreview, 'en-GB')} local time)`
                  : '—'}
              </dd>
              <dt>Sandbox limits</dt>
              <dd>CPU 1 s · Wall time 3 s · Memory 256 MB</dd>
            </dl>
            {showErrors && !validation.request ? (
              <Banner tone="warn" title="Cannot submit yet">
                Check the highlighted fields above.
              </Banner>
            ) : null}
            <div className="divider" />
            <div className="row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={submit}
                disabled={submitting}
              >
                {submitting ? <Spinner label="Creating lab…" /> : 'Create lab'}
              </button>
            </div>
            {error && !unknownOutcome ? (
              <p className="sr-only">{describeError(error, true)}</p>
            ) : null}
          </section>
        </div>
      </div>
    </>
  );
}
