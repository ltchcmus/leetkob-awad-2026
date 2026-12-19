import { Select } from '../components/ui/controls';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { EvidenceLine, ReviewItem, SubmissionListItem } from '../api/types';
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
import { PUBLIC_SAMPLES } from '../lib/fixtures';
import { formatLocal, shortId, tenthsToPoints } from '../lib/format';
import { SafeMarkdown } from '../lib/markdown';
import { countReviews, groupBySubmission, matchEvidence, validateDecision } from '../lib/reviews';
import { LIMITS, parsePositiveInt } from '../lib/validation';
import { rememberLab, useData, type DecisionDraft } from '../state/data';
import { useClient, useDirtyFlag } from '../state/session';
import { sleep, useReviewFetcher } from '../state/ta-actions';
import { useToast } from '../state/toast';

const POLL_MS = 4000;
const POLL_MAX_MS = 120_000;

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
  const activeGroup = groups.find((g) => g.submissionId === selectedSub) ?? groups[0];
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
      .getSubmissions(labId)
      .then(({ data }) => {
        if (active) setSubmissions(data.items);
      })
      .catch((error: unknown) => {
        if (active && !isAbort(error)) setLabError(error);
      });
    return () => {
      active = false;
    };
  }, [client, labId]);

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
          title: 'ID không hợp lệ',
          detail: 'Lab ID phải là số nguyên dương, không có số 0 đứng đầu.',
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
      toast('success', `Server nhận quyết định cho ${item.constraintId} (204).`);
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

  const setSource = (submissionId: string, text: string | null, provenance = '') =>
    setTa((prev) => {
      const sources = { ...prev.sources };
      if (text === null) delete sources[submissionId];
      else sources[submissionId] = { text, provenance };
      return { ...prev, sources };
    });

  return (
    <>
      <PageHeader
        crumb="Trợ giảng / Lab & kiểm duyệt"
        title="Kiểm duyệt bài nộp"
        subtitle="Xem verdict của checker, bằng chứng và tự quyết định từng constraint."
        actions={
          labId !== null ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void fetcher.refresh(labId)}
                disabled={fetcher.loading}
              >
                {fetcher.loading ? <Spinner label="Đang tải…" /> : '↻ Làm mới'}
              </button>
              <button
                type="button"
                className={polling ? 'btn btn-primary' : 'btn btn-secondary'}
                aria-pressed={polling}
                onClick={() => setPolling((v) => !v)}
                title="Tự làm mới mỗi 4 giây, tối đa 2 phút"
              >
                {polling ? '■ Dừng theo dõi' : '⏱ Theo dõi (2 phút)'}
              </button>
            </>
          ) : null
        }
      />

      <section className="card" aria-labelledby="open-lab">
        <div className="card-head">
          <h2 id="open-lab">Mở lab</h2>
        </div>
        <form
          className="row"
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
              placeholder="Ví dụ: 2"
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={opening}>
            {opening ? <Spinner label="Đang mở…" /> : 'Mở lab'}
          </button>
        </form>
        {ta.labOrder.length > 0 ? (
          <div className="row" role="group" aria-label="Lab trong phiên">
            <span className="muted small">Trong phiên:</span>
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
        {labError ? <ErrorBanner error={labError} title="Không mở được lab" /> : null}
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
                  ? `${formatLocal(lab.deadlineIso)} (ghi nhận cục bộ khi tạo lab)`
                  : 'Không có dữ liệu từ API'}
              </dd>
              <dt>Constraints / tests</dt>
              <dd>
                {lab.constraints
                  ? `${lab.constraints.length} constraint (ghi nhận cục bộ)`
                  : 'Không có dữ liệu từ API'}
              </dd>
            </dl>
            {lab.statement ? (
              <details>
                <summary>Statement (từ server)</summary>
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
          <EmptyState title="Chưa chọn lab">
            Nhập Lab ID TA được phân công, hoặc{' '}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/ta/create')}
            >
              tạo lab mới
            </button>
            .
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="metrics top-gap" aria-label="Tổng hợp từ các review item vừa tải">
            <Metric label="Bài nộp hiện tại" value={submissions.length} />
            <Metric label="Review items hiện tại" value={counts.total} />
            <Metric label="Chờ quyết định" value={counts.pending} />
            <Metric label="TA: pass" value={counts.decidedPass} />
            <Metric label="TA: violation" value={counts.decidedViolation} />
            <Metric label="Checker: unsure" value={counts.checkerUnsure} />
          </div>
          <p className="hint">
            Số liệu tính từ các dòng review vừa tải (mỗi dòng = 1 constraint của 1 bài nộp đang được
            tính), không phải tổng số bài nộp.
            {snapshot
              ? ` Cập nhật lúc ${new Date(snapshot.fetchedAt).toLocaleTimeString('vi-VN')}.`
              : ''}
          </p>
          {published ? (
            <Banner tone="warn" title="Lab đã công bố trong phiên này">
              Chỉnh sửa quyết định bị khoá ở phía UI; server vẫn là nơi quyết định cuối cùng.
            </Banner>
          ) : null}
          {fetcher.error ? (
            <ErrorBanner error={fetcher.error} title="Không tải được hàng đợi review" />
          ) : null}

          {!snapshot && fetcher.loading ? (
            <div className="card">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : groups.length === 0 ? (
            <EmptyState title="Chưa có review hoặc checker đang xử lý">
              Hàng đợi trống không có nghĩa là đã xong: bài nộp có thể còn đang chấm hoặc chờ
              checker. Bấm “Theo dõi” hoặc làm mới sau ít phút.
            </EmptyState>
          ) : (
            <div className="review-grid">
              <section className="card" aria-labelledby="groups-h">
                <h2 id="groups-h">Bài nộp</h2>
                <p className="hint">
                  Chỉ các bài nộp hiện đang được tính. Server không trả tên sinh viên.
                </p>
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
                      <strong>Bài nộp #{idx + 1}</strong>
                      <div className="mono small muted">{shortId(g.submissionId)}</div>
                      <div className="item-badges">
                        <Badge tone="gray">{g.items.length} constraint</Badge>
                        {g.pending > 0 ? (
                          <Badge tone="amber" icon="…">
                            {g.pending} chờ
                          </Badge>
                        ) : (
                          <Badge tone="green" icon="✓">
                            đã quyết định hết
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
                        <CopyButton value={activeGroup.submissionId} label="Chép UUID" />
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
                              Trừ {tenthsToPoints(it.deductionTenths)} điểm
                            </span>
                          </div>
                          <div className="item-badges">
                            <CheckerBadge verdict={it.verdict} />
                            <DecisionBadge decision={it.decision} />
                            {ta.drafts[it.reviewId] ? <Badge tone="blue">có bản nháp</Badge> : null}
                          </div>
                        </button>
                      ))}
                    </div>
                    <div className="divider" />
                    <ConstraintDetail
                      item={activeItem}
                      source={ta.sources[activeGroup.submissionId]?.text}
                      draftEvidence={ta.drafts[activeItem.reviewId]?.evidence ?? []}
                    />
                    <div className="divider" />
                    <SourcePanel
                      submissionId={activeGroup.submissionId}
                      entry={ta.sources[activeGroup.submissionId]}
                      items={activeGroup.items}
                      onSet={(t, p) => setSource(activeGroup.submissionId, t, p)}
                    />
                  </section>

                  <DecisionEditor
                    key={activeItem.reviewId}
                    item={activeItem}
                    draft={ta.drafts[activeItem.reviewId]}
                    source={ta.sources[activeGroup.submissionId]?.text}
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
        <h3>Ràng buộc {item.constraintId}</h3>
        <CheckerBadge verdict={item.verdict} />
      </div>
      <p>{item.constraintText}</p>
      <p className="small muted">
        Mức trừ được cấu hình: {tenthsToPoints(item.deductionTenths)} điểm · review version{' '}
        {item.reviewVersion}
      </p>
      <h4 className="top-gap-sm">Lý do của checker</h4>
      <p>{item.reason ?? <span className="muted">Checker không ghi lý do.</span>}</p>
      <h4 className="top-gap-sm">Evidence từ checker</h4>
      <EvidenceList
        evidence={item.evidence}
        mark={(line, text) => matchEvidence(source, { line, text })}
      />
      <p className="hint">
        Evidence và lý do ở đây là kết quả của checker, không phải quyết định của TA. API không cho
        biết rule/model nào tạo ra dòng này.
      </p>
      {source !== undefined ? (
        <>
          {mismatched ? (
            <Banner tone="warn" title="Source đã nạp không khớp evidence">
              Có dòng evidence không trùng nội dung source bạn nạp — có thể đây không phải bài nộp
              này.
            </Banner>
          ) : null}
          <CodeView
            source={source}
            highlight={hits}
            label="Source TA đã nạp (không do API cung cấp)"
          />
        </>
      ) : null}
    </div>
  );
}

function SourcePanel({
  submissionId,
  entry,
  onSet,
}: {
  submissionId: string;
  entry: { text: string; provenance: string } | undefined;
  items: ReviewItem[];
  onSet: (text: string | null, provenance?: string) => void;
}) {
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [sample, setSample] = useState('');
  useEffect(() => {
    setPaste('');
    setMsg(null);
    setSample('');
  }, [submissionId]);

  return (
    <div>
      <h3>Source gốc (tùy chọn, do TA tự nạp)</h3>
      <p className="hint">
        API không trả toàn bộ source. Bạn có thể dán/nạp file gốc để đối chiếu và tô sáng dòng
        evidence; ứng dụng không suy luận source từ verdict.
      </p>
      {entry ? (
        <div className="row">
          <Badge tone="blue">Nguồn: {entry.provenance}</Badge>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSet(null)}>
            Gỡ source
          </button>
        </div>
      ) : null}
      <label className="field">
        <span className="label">Dán source gốc</span>
        <textarea
          rows={4}
          value={paste}
          spellCheck={false}
          onChange={(e) => setPaste(e.target.value)}
        />
      </label>
      <div className="row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={paste === ''}
          onClick={() => {
            onSet(paste, 'TA dán thủ công');
            setPaste('');
          }}
        >
          Dùng source đã dán
        </button>
        <label className="btn btn-secondary btn-sm">
          Tải file .cpp
          <input
            type="file"
            accept=".cpp,.cc,.cxx,.txt,text/plain"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > LIMITS.sourceBytes) {
                setMsg('File vượt 64 KiB.');
                return;
              }
              f.text()
                .then((t) => {
                  onSet(t, `File: ${f.name}`);
                  setMsg(null);
                })
                .catch(() => setMsg('Không đọc được file.'));
            }}
          />
        </label>
        <label className="grow">
          <span className="sr-only">Chọn mẫu public</span>
          <Select
            value={sample}
            onChange={(e) => {
              const id = e.target.value;
              setSample(id);
              const s = PUBLIC_SAMPLES.find((x) => x.id === id);
              if (s)
                void s.load().then((t) => onSet(t, `Mẫu public ${s.id} (không phải bài nộp thật)`));
            }}
          >
            <option value="">Hoặc chọn mẫu public…</option>
            {PUBLIC_SAMPLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <FieldError messages={msg ? [msg] : []} />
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
  const [lineText, setLineText] = useState('');
  const [lineNo, setLineNo] = useState('');
  const [lineErr, setLineErr] = useState<string | null>(null);

  const addEvidence = (e: EvidenceLine) => {
    if (d.evidence.some((x) => x.line === e.line && x.text === e.text)) return;
    onChange({ evidence: [...d.evidence, e] });
  };

  const addManual = () => {
    const n = parsePositiveInt(lineNo);
    if (n === null) {
      setLineErr('Số dòng phải là số nguyên dương.');
      return;
    }
    let text = lineText;
    if (text === '' && source !== undefined) text = source.split(/\r?\n/)[n - 1] ?? '';
    if (text === '') {
      setLineErr('Nhập nội dung dòng (hoặc nạp source gốc để tự lấy).');
      return;
    }
    if (source !== undefined && matchEvidence(source, { line: n, text }) === 'mismatch') {
      setLineErr('Nội dung không khớp dòng đó trong source đã nạp.');
      return;
    }
    setLineErr(null);
    addEvidence({ line: n, text });
    setLineNo('');
    setLineText('');
  };

  const canSave =
    !locked && !conflict && !saving && check.errors.length === 0 && d.decision !== null;

  return (
    <section className="card" aria-labelledby="dec-h">
      <h2 id="dec-h">Quyết định của TA</h2>
      <p className="small muted">
        {item.constraintId} · server hiện ghi:{' '}
        <strong>{item.decision ?? 'chưa có quyết định'}</strong> (version {item.reviewVersion})
      </p>

      {conflict ? (
        <Banner
          tone="warn"
          title={`Review đã đổi (v${draft?.baseVersion} → v${item.reviewVersion})`}
        >
          Bản nháp của bạn dựa trên version cũ. Xem lại dòng đã tải rồi chọn áp dụng bản nháp lên
          version mới (không tự ghi đè).
          <div className="row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRebase}>
              Áp dụng nháp lên v{item.reviewVersion}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onDiscard}>
              Bỏ nháp
            </button>
          </div>
        </Banner>
      ) : null}

      <fieldset className="plain" disabled={locked}>
        <legend>Quyết định (bắt buộc chọn)</legend>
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

        <div className="label">Evidence (dòng nguyên văn từ source gốc)</div>
        {item.evidence.length > 0 ? (
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => item.evidence.forEach(addEvidence)}
            >
              ＋ Thêm toàn bộ evidence của checker
            </button>
          </div>
        ) : null}
        <div className="evidence-edit">
          {d.evidence.length === 0 ? (
            <span className="muted small">Chưa chọn dòng nào.</span>
          ) : null}
          {d.evidence.map((e, i) => (
            <div className="evidence-entry" key={`${e.line}-${i}`}>
              <span className="mono muted">{e.line}</span>
              <code>{e.text}</code>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Bỏ dòng ${e.line}`}
                onClick={() => onChange({ evidence: d.evidence.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <div className="add-line">
          <label>
            <span className="sr-only">Số dòng</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Dòng #"
              value={lineNo}
              onChange={(e) => setLineNo(e.target.value)}
            />
          </label>
          <label>
            <span className="sr-only">Nội dung dòng</span>
            <input
              type="text"
              placeholder={
                source !== undefined
                  ? 'Để trống để lấy từ source'
                  : 'Nội dung nguyên văn (cả thụt lề)'
              }
              value={lineText}
              spellCheck={false}
              onChange={(e) => setLineText(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn-secondary" onClick={addManual}>
            Thêm
          </button>
        </div>
        <FieldError messages={lineErr ? [lineErr] : []} />

        <label className="field top-gap-sm">
          <span className="label">
            Lý do ({d.reason.length}/{LIMITS.reasonChars})
          </span>
          <textarea
            rows={4}
            value={d.reason}
            onChange={(e) => onChange({ reason: e.target.value })}
            placeholder="Nhập lý do sau khi kiểm tra source."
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
      {error ? <ErrorBanner error={error} title="Chưa lưu được quyết định" /> : null}
      <p className="hint">
        Body ≈ {check.bodyBytes} / {LIMITS.decisionBodyBytes} B · Không có “duyệt tất cả” và không
        tự áp dụng đề xuất của checker. Điểm trừ cố định theo lab.
      </p>
      <div className="divider" />
      <div className="row row-between">
        {draft ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDiscard}>
            Bỏ nháp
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
          {saving ? <Spinner label="Đang lưu…" /> : 'Lưu quyết định'}
        </button>
      </div>
      {locked ? <p className="hint">Lab đã công bố trong phiên — không chỉnh sửa.</p> : null}
    </section>
  );
}
