import { useRef, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import { CodeEditor } from '../components/CodeEditor';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { Banner, CopyButton, ErrorBanner, FieldError, PageHeader, Spinner } from '../components/ui';
import { loadPublicStatement, PUBLIC_SAMPLES } from '../lib/fixtures';
import { byteLength, formatBytes, formatLocal, tenthsToPoints } from '../lib/format';
import { SafeMarkdown } from '../lib/markdown';
import { LIMITS, newIdempotencyKey, parsePositiveInt, validateSource } from '../lib/validation';
import { useData } from '../state/data';
import { useClient, useDirtyFlag } from '../state/session';
import { useToast } from '../state/toast';

export function StudentWorkPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const toast = useToast();
  const { student, setStudent } = useData();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  const [loadingStatement, setLoadingStatement] = useState(false);
  const keyRef = useRef<{ key: string; labId: number; source: string } | null>(null);
  const inFlight = useRef(false);
  const [retryNote, setRetryNote] = useState(false);

  useDirtyFlag('student-source', student.sourceDirty);

  const labId = parsePositiveInt(student.labIdText);
  const sourceProblem = validateSource(student.source);
  const bytes = byteLength(student.source);
  const lastReceipt = student.receipts.find((r) => r.submissionId === student.selectedId);

  const setSource = (text: string, origin: string, dirty: boolean) =>
    setStudent((p) => ({ ...p, source: text, sourceOrigin: origin, sourceDirty: dirty }));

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

  const loadStatement = async () => {
    setLoadingStatement(true);
    try {
      const pub = await loadPublicStatement();
      setStudent((p) => ({ ...p, publicStatement: pub }));
    } finally {
      setLoadingStatement(false);
    }
  };

  return (
    <>
      <PageHeader
        crumb="Sinh viên / Không gian làm bài"
        title="Không gian làm bài"
        subtitle="Lab ID do TA cung cấp. Bạn nộp C++ và xem kết quả judge."
        actions={<span className="badge badge-gray">C++17 · UTF-8 · ≤ 64 KiB</span>}
      />
      <div className="grid-2">
        <section className="card" aria-labelledby="sv-lab">
          <div className="card-head">
            <h2 id="sv-lab">Bài tập</h2>
          </div>
          <label className="field">
            <span className="label">Lab ID</span>
            <input
              type="text"
              inputMode="numeric"
              value={student.labIdText}
              className={showErrors && labId === null ? 'invalid' : ''}
              onChange={(e) => setStudent((p) => ({ ...p, labIdText: e.target.value }))}
              placeholder="Nhập Lab ID do TA cung cấp"
            />
            <FieldError
              messages={showErrors && labId === null ? ['Lab ID phải là số nguyên dương.'] : []}
            />
          </label>
          <Banner tone="info">
            Sinh viên không có API xem đề của lab. Hãy hỏi TA để lấy đề và ID. Bạn có thể xem đề mẫu
            công khai bên dưới, nhưng đó không phải nội dung xác nhận của lab trên server.
          </Banner>
          <div className="divider" />
          {student.publicStatement ? (
            <>
              <div className="row">
                <span className="badge badge-amber">
                  Đề mẫu public · không phải dữ liệu lab đã xác nhận
                </span>
              </div>
              <div className="statement-box top-gap-sm">
                <SafeMarkdown source={student.publicStatement.statement} />
                <h4>Constraints (mẫu công khai)</h4>
                <ul>
                  {student.publicStatement.constraints.map((c) => (
                    <li key={c.id}>
                      <strong>{c.id}</strong> ({tenthsToPoints(c.deductionTenths)} điểm): {c.text}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={loadStatement}
              disabled={loadingStatement}
            >
              {loadingStatement ? <Spinner label="Đang nạp…" /> : 'Xem đề mẫu public Sort-merge'}
            </button>
          )}
        </section>

        <section className="card" aria-labelledby="sv-ed">
          <div className="card-head">
            <h2 id="sv-ed">C++ Editor</h2>
            <span className={sourceProblem && showErrors ? 'badge badge-red' : 'badge badge-gray'}>
              {formatBytes(bytes)} / {formatBytes(LIMITS.sourceBytes)}
            </span>
          </div>
          <CodeEditor
            id="source-editor"
            label="Mã nguồn C++"
            value={student.source}
            onChange={(t) => setSource(t, 'Soạn tay', true)}
          />
          <p className="hint">Nguồn hiện tại: {student.sourceOrigin}</p>
          <div className="row">
            <label className="btn btn-secondary btn-sm">
              Tải file .cpp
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
              <select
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
                <option value="">Nạp mẫu public (tuỳ chọn)…</option>
                {PUBLIC_SAMPLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {student.sourceOrigin.includes('s09') ? (
            <p className="hint">
              s09 là fixture kiểm thử có comment cố tình đánh lừa checker tự động; nó chỉ được hiển
              thị/nộp như văn bản.
            </p>
          ) : null}
          <FieldError
            messages={[
              ...(fileMsg ? [fileMsg] : []),
              ...(showErrors && sourceProblem ? [sourceProblem] : []),
            ]}
          />
          <div className="divider" />
          {error ? (
            <ErrorBanner error={error} title="Chưa nộp được">
              {retryNote ? (
                <p>
                  Kết quả chưa được xác nhận. Bấm “Nộp bài” lần nữa sẽ dùng{' '}
                  <strong>cùng Idempotency-Key</strong> nên server không tạo bài trùng (miễn là bạn
                  không sửa source).
                </p>
              ) : null}
            </ErrorBanner>
          ) : null}
          <div className="row row-between">
            <span className="muted small">
              Chỉ nộp khi bạn bấm nút. Bài nộp mới nhất trước deadline sẽ được tính.
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={submit}
              disabled={submitting}
            >
              {submitting ? <Spinner label="Đang nộp…" /> : 'Nộp bài'}
            </button>
          </div>
        </section>
      </div>

      {lastReceipt ? (
        <div className="stack top-gap">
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
          <SubmissionStatusPanel submissionId={lastReceipt.submissionId} />
        </div>
      ) : null}
    </>
  );
}
