import { Button, Select } from '../components/ui/controls';
import { ArrowLeft, ArrowRight, CircleCheck, Clock, History, Upload } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { ListedLab } from '../api/types';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { Banner, CopyButton, ErrorBanner, FieldError } from '../components/ui';
import { PUBLIC_SAMPLES } from '../lib/fixtures';
import { byteLength, formatBytes, formatLocal, tenthsToPoints } from '../lib/format';
import { SafeMarkdown } from '../lib/markdown';
import { LIMITS, newIdempotencyKey, parsePositiveInt, validateSource } from '../lib/validation';
import { useData } from '../state/data';
import { useClient, useDirtyFlag, useSession } from '../state/session';
import { useToast } from '../state/toast';
import './StudentWorkPage.css';

const CodeEditor = lazy(async () => {
  const editor = await import('../components/CodeEditor');
  return { default: editor.CodeEditor };
});

function splitExamples(statement: string) {
  const blocks = [...statement.matchAll(/^(#{1,3})[ \t]+Ví dụ(?:[ \t]+\d+)?[ \t]*:?[ \t]*\r?$/gim)];
  const first = blocks[0];
  if (!first) return { prose: statement, examples: [] };

  const examples = [];
  for (const [index, block] of blocks.entries()) {
    const body = statement.slice(block.index + block[0].length, blocks[index + 1]?.index).trim();
    const pair = /^Input:[ \t]*`([^`\r\n]+)`\s*\r?\n+Output:[ \t]*`([^`\r\n]+)`$/i.exec(body);
    if (!pair) return { prose: statement, examples: [] };
    examples.push({ input: pair[1], output: pair[2], key: block.index });
  }
  return { prose: statement.slice(0, first.index), examples };
}

export function StudentWorkPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const { identity } = useSession();
  const toast = useToast();
  const { student, setStudent } = useData();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [labs, setLabs] = useState<ListedLab[]>([]);
  const [loadingLabs, setLoadingLabs] = useState(true);
  const keyRef = useRef<{ key: string; labId: number; source: string } | null>(null);
  const inFlight = useRef(false);
  const [retryNote, setRetryNote] = useState(false);

  useDirtyFlag('student-source', student.sourceDirty);

  const labId = parsePositiveInt(student.labIdText);
  const sourceProblem = validateSource(student.source);
  const bytes = byteLength(student.source);
  const lastReceipt = student.receipts.find(
    (receipt) => receipt.submissionId === student.selectedId && receipt.labId === labId,
  );
  const labIndex = labs.findIndex((lab) => lab.labId === labId);
  const selectedLab = labs[labIndex];
  const statement = student.publicStatement?.statement ?? '';
  const titleLine = /^#[ \t]+([^\r\n]+)(?:\r?\n|$)/.exec(statement);
  const labTitle = titleLine?.[1]?.trim();
  const { prose, examples } = splitExamples(statement.slice(titleLine?.[0].length ?? 0));

  const setSource = (text: string, origin: string, dirty: boolean) =>
    setStudent((p) => ({ ...p, source: text, sourceOrigin: origin, sourceDirty: dirty }));

  const loadLabs = useCallback(async () => {
    setLoadingLabs(true);
    try {
      const response = await client.getLabs();
      setLabs(response.data.items);
    } catch (nextError) {
      if (!isAbort(nextError)) setError(nextError);
    } finally {
      setLoadingLabs(false);
    }
  }, [client]);

  useEffect(() => {
    void loadLabs();
  }, [loadLabs]);

  const draftKey = identity && labId !== null ? `leetkob-draft:${identity.id}:${labId}` : null;
  useEffect(() => {
    if (!draftKey) return;
    const saved = window.localStorage.getItem(draftKey);
    if (saved !== null && !student.sourceDirty) {
      setStudent((previous) => ({
        ...previous,
        source: saved,
        sourceOrigin: 'Bản nháp đã lưu',
        sourceDirty: false,
      }));
    }
  }, [draftKey, setStudent, student.sourceDirty]);
  useEffect(() => {
    if (draftKey && student.sourceDirty) window.localStorage.setItem(draftKey, student.source);
  }, [draftKey, student.source, student.sourceDirty]);

  const guardOverwrite = () =>
    !student.sourceDirty || window.confirm('Thay thế source đang soạn bằng nội dung mới?');

  const submit = async () => {
    setShowErrors(true);
    if (labId === null || sourceProblem || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    // Same logical submission (same lab + same source) keeps the same key so a retry is safe.
    if (
      !keyRef.current ||
      keyRef.current.labId !== labId ||
      keyRef.current.source !== student.source
    ) {
      keyRef.current = { key: newIdempotencyKey(), labId, source: student.source };
    }
    const { key } = keyRef.current;
    try {
      const res = await client.submit(labId, student.source, key);
      keyRef.current = null;
      setRetryNote(false);
      setStudent((p) => ({
        ...p,
        sourceDirty: false,
        selectedId: res.data.submissionId,
        receipts: [
          {
            submissionId: res.data.submissionId,
            labId,
            createdAt: res.data.createdAt,
            initialStatus: res.data.status,
            replayed: res.replayed,
            idempotencyKey: key,
          },
          ...p.receipts.filter((r) => r.submissionId !== res.data.submissionId),
        ],
      }));
      if (draftKey) window.localStorage.removeItem(draftKey);
      toast(
        'success',
        res.replayed ? 'Server trả lại receipt cũ (replay).' : 'Server đã nhận bài nộp (202).',
      );
    } catch (e) {
      if (isAbort(e)) return;
      const unknown = e instanceof ApiError && (e.network || e.timeout || e.status >= 500);
      if (!unknown) keyRef.current = null;
      setRetryNote(unknown);
      setError(e);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const loadStatement = async (selectedLabId: number) => {
    setLoadingStatement(true);
    setError(null);
    try {
      const response = await client.getWorkspace(selectedLabId);
      setStudent((p) => ({
        ...p,
        labIdText: String(selectedLabId),
        publicStatement: {
          statement: response.data.statement,
          constraints: response.data.constraints,
        },
      }));
    } catch (nextError) {
      if (!isAbort(nextError)) setError(nextError);
    } finally {
      setLoadingStatement(false);
    }
  };

  const selectLab = (value: string) => {
    if (value === student.labIdText) {
      if (labId !== null) void loadStatement(labId);
      return;
    }
    if (student.labIdText && !guardOverwrite()) return;
    setStudent((previous) => ({
      ...previous,
      labIdText: value,
      publicStatement: null,
      ...(previous.labIdText && {
        source: '',
        sourceOrigin: 'Soạn tay',
        sourceDirty: false,
      }),
    }));
    const nextId = parsePositiveInt(value);
    if (nextId !== null) void loadStatement(nextId);
  };

  return (
    <div className="student-work">
      <header className="sw-toolbar">
        <div className="student-work-bar app-container">
          <h1>
            <span className={selectedLab ? 'sw-breadcrumb-parent' : undefined}>
              Không gian làm bài
            </span>{' '}
            {selectedLab && (
              <>
                <span className="sw-breadcrumb-divider" aria-hidden="true">
                  /
                </span>{' '}
                <strong>{labTitle ?? `Lab #${selectedLab.labId}`}</strong>
              </>
            )}
          </h1>
          <div className="student-work-navigation">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loadingStatement || submitting || labIndex < 1}
              onClick={() => selectLab(String(labs[labIndex - 1]?.labId))}
            >
              <ArrowLeft size={14} aria-hidden="true" /> Bài trước
            </button>
            <label className="field">
              <span className="sr-only">Lab được enroll</span>
              <Select
                value={student.labIdText}
                className={showErrors && labId === null ? 'invalid' : ''}
                onChange={(event) => selectLab(event.target.value)}
                disabled={loadingLabs || loadingStatement || submitting}
              >
                <option value="">{loadingLabs ? 'Đang tải lab…' : 'Chọn lab…'}</option>
                {labs.map((item, index) => (
                  <option key={item.labId} value={item.labId}>
                    [{index + 1}/{labs.length}]{' '}
                    {/^#[ \t]+([^\r\n]+)/.exec(item.statement)?.[1]?.trim() || `Lab #${item.labId}`}
                  </option>
                ))}
              </Select>
              <FieldError
                messages={showErrors && labId === null ? ['Lab ID phải là số nguyên dương.'] : []}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loadingStatement || submitting || !labs[labIndex + 1]}
              onClick={() => {
                const nextLab = labs[labIndex + 1];
                if (nextLab) selectLab(String(nextLab.labId));
              }}
            >
              Bài sau <ArrowRight size={14} aria-hidden="true" />
            </button>
          </div>
          {selectedLab && (
            <time dateTime={selectedLab.deadline}>
              <Clock size={14} aria-hidden="true" /> Hạn nộp: {formatLocal(selectedLab.deadline)}
            </time>
          )}
        </div>
      </header>
      <div className="sw-canvas">
        <div className="student-work-grid app-container">
          <div className="sw-problem-column">
            <section
              className="student-work-problem"
              aria-label="Đề bài"
              aria-busy={loadingStatement}
            >
              {student.publicStatement ? (
                <>
                  <div className="student-work-statement" key={labId}>
                    <div className="sw-problem-title">
                      <h2>{labTitle ?? `Lab #${labId}`}</h2>
                      <div className="row">
                        <span className="sw-pill">C++</span>
                        {lastReceipt && <span className="sw-pill">Đã nộp</span>}
                      </div>
                    </div>
                    <SafeMarkdown source={prose} />
                    <h2>Ràng buộc</h2>
                    <ul>
                      {student.publicStatement.constraints.map((c) => (
                        <li key={c.id}>
                          <strong>{c.id}</strong> ({tenthsToPoints(c.deductionTenths)} điểm):{' '}
                          {c.text}
                        </li>
                      ))}
                    </ul>
                    {examples.length > 0 && (
                      <div
                        className={
                          examples.length === 1 ? 'sw-examples sw-example-single' : 'sw-examples'
                        }
                      >
                        {examples.map((example, index) => (
                          <section key={example.key}>
                            <h3>{examples.length === 1 ? 'Ví dụ' : `Ví dụ ${index + 1}`}</h3>
                            <dl>
                              <div>
                                <dt>Input:</dt>
                                <dd>
                                  <pre>{example.input}</pre>
                                </dd>
                              </div>
                              <div>
                                <dt>Output:</dt>
                                <dd>
                                  <pre>{example.output}</pre>
                                </dd>
                              </div>
                            </dl>
                          </section>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="muted">
                  {loadingLabs || loadingStatement
                    ? 'Đang tải bài tập…'
                    : labs.length === 0
                      ? 'Bạn chưa có bài tập được giao.'
                      : 'Chọn một bài tập để xem đề.'}
                </p>
              )}
            </section>

            {lastReceipt ? (
              <div className="stack student-work-result">
                <SubmissionStatusPanel submissionId={lastReceipt.submissionId} compact />
                <details className="sw-receipt">
                  <summary>Biên nhận nộp bài</summary>
                  <Banner tone="success" title="Server đã nhận bài (HTTP 202)">
                    <dl className="kv">
                      <dt>Submission ID</dt>
                      <dd className="row">
                        <code className="mono">{lastReceipt.submissionId}</code>
                        <CopyButton value={lastReceipt.submissionId} label="Chép UUID" />
                      </dd>
                      <dt>Trạng thái ban đầu</dt>
                      <dd>{lastReceipt.initialStatus}</dd>
                      <dt>Tạo lúc</dt>
                      <dd>{formatLocal(lastReceipt.createdAt)}</dd>
                      <dt>Idempotency-Key</dt>
                      <dd className="mono small">{lastReceipt.idempotencyKey}</dd>
                      {lastReceipt.replayed ? (
                        <>
                          <dt>Replay</dt>
                          <dd>Server trả lại receipt đã lưu, không phải lần chạy mới.</dd>
                        </>
                      ) : null}
                    </dl>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate('/student/submissions')}
                    >
                      Mở “Bài nộp của tôi”
                    </button>
                  </Banner>
                </details>
              </div>
            ) : (
              <section className="sw-result-empty">
                <h2>Kết quả chấm bài</h2>
                <p>Chưa có kết quả chấm trong phiên này. Nộp bài để bắt đầu chấm.</p>
              </section>
            )}
          </div>
          <section className="student-work-editor" aria-labelledby="sv-ed">
            <div className="student-work-editor-bar">
              <h2 id="sv-ed">main.cpp</h2>
              <span className="badge badge-gray">C++17</span>
              <span className="student-work-source" key={student.sourceOrigin}>
                {student.sourceOrigin === 'Bản nháp đã lưu' && (
                  <CircleCheck size={12} aria-hidden="true" />
                )}
                {student.sourceOrigin}
              </span>
              <span
                className={
                  sourceProblem && showErrors
                    ? 'sw-source-size sw-source-invalid'
                    : 'sw-source-size'
                }
              >
                {formatBytes(bytes)} / {formatBytes(LIMITS.sourceBytes)}
              </span>
              <div className="row student-work-tools">
                <label className="btn btn-secondary btn-sm">
                  <Upload size={14} aria-hidden="true" /> Tải file .cpp
                  <input
                    type="file"
                    accept=".cpp,.cc,.cxx,text/plain"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      if (f.size > LIMITS.sourceBytes) {
                        setFileMsg('File vượt 64 KiB.');
                        return;
                      }
                      if (!guardOverwrite()) return;
                      f.arrayBuffer()
                        .then((buf) => {
                          const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
                          setSource(text, `File: ${f.name}`, false);
                          setFileMsg(null);
                        })
                        .catch(() => setFileMsg('File không phải UTF-8 hợp lệ.'));
                    }}
                  />
                </label>
                <label className="grow">
                  <span className="sr-only">Chọn mẫu public để nạp vào editor</span>
                  <Select
                    value={sample}
                    onChange={(e) => {
                      const s = PUBLIC_SAMPLES.find((x) => x.id === e.target.value);
                      setSample(e.target.value);
                      if (!s || !guardOverwrite()) {
                        setSample('');
                        return;
                      }
                      void s.load().then((t) => setSource(t, `Mẫu public ${s.id}`, false));
                    }}
                  >
                    <option value="">Nạp mẫu public…</option>
                    {PUBLIC_SAMPLES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </div>
            <Suspense
              fallback={
                <div className="editor" role="status">
                  Đang tải trình soạn thảo…
                </div>
              }
            >
              <CodeEditor
                id="source-editor"
                label="Mã nguồn C++"
                value={student.source}
                onChange={(t) => setSource(t, 'Soạn tay', true)}
              />
            </Suspense>
            {student.sourceOrigin.includes('s09') ? (
              <p className="hint">
                s09 là fixture kiểm thử có comment cố tình đánh lừa checker tự động; nó chỉ được
                hiển thị/nộp như văn bản.
              </p>
            ) : null}
            <FieldError
              messages={[
                ...(fileMsg ? [fileMsg] : []),
                ...(showErrors && sourceProblem ? [sourceProblem] : []),
              ]}
            />
            {error ? (
              <ErrorBanner error={error} title="Chưa nộp được">
                {retryNote ? (
                  <p>
                    Kết quả chưa được xác nhận. Bấm “Nộp bài” lần nữa sẽ dùng{' '}
                    <strong>cùng Idempotency-Key</strong> nên server không tạo bài trùng (miễn là
                    bạn không sửa source).
                  </p>
                ) : null}
              </ErrorBanner>
            ) : null}
            <div className="row row-between student-work-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('/student/submissions')}
              >
                <History size={15} aria-hidden="true" /> Lịch sử nộp bài
              </button>
              <Button variant="primary" onClick={submit} busy={submitting}>
                {!submitting && <CircleCheck size={15} aria-hidden="true" />}
                {submitting ? 'Đang nộp…' : 'Nộp bài'}
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
