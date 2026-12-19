import { Select } from '../components/ui/controls';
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
  queued: 'Trong hàng đợi',
  leased: 'Đang xử lý',
  running: 'Đang xử lý',
  retry_wait: 'Chờ chạy lại',
  retrying: 'Chờ chạy lại',
  completed: 'Đã có kết quả checker',
  failed: 'Lỗi hạ tầng',
};

const checkerReasons: Record<string, string> = {
  daily_requests: 'Đã hết lượt gọi model theo ngày.',
  daily_tokens: 'Đã hết hạn mức token của model theo ngày.',
  lab_budget: 'Đã chạm giới hạn ngân sách hoặc lượt gọi của lab.',
  quota_wait_exhausted: 'Đã hết thời gian hoặc số lần chờ quota. Cần TA đối chiếu source.',
  quota_deadline: 'Hết thời hạn chờ model. Cần TA đối chiếu source.',
  provider_retry_budget: 'Đã hết số lần gọi lại provider.',
  invalid_evidence: 'Model trả bằng chứng không khớp bản nộp.',
  timeout: 'Model không trả kết quả trong thời gian cho phép.',
};

function submissionStatus(row: SubmissionListItem): string {
  if (row.failureCode === 'model_quota_wait') return 'Chờ quota model';
  if (row.modelQuotaBlocked === 1) return 'Model bị giới hạn · Cần TA';
  if (row.checkerStatus === 'not_required') return 'Đã xong Judge · Không cần checker';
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

  const retry = async (id: string) => {
    setRetrying(true);
    setSaveError(null);
    try {
      await client.retrySubmission(id);
      refreshList((n) => n + 1);
      toast('success', 'Đã đưa bài về hàng đợi.');
    } catch (error) {
      if (!isAbort(error)) setSaveError(error);
    } finally {
      setRetrying(false);
    }
  };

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
                onClick={() => {
                  refreshList((n) => n + 1);
                  void fetcher.refresh(labId);
                }}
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
            <Metric label="Tổng bài nộp" value={totals?.total ?? submissions.length} />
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
          <section className="card top-gap" aria-label="Tiến độ bài nộp">
            <h2>Tiến độ bài nộp</h2>
            <label className="field">
              <span>Lọc trạng thái trên trang này</span>
              <Select value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">Tất cả</option>
                <option value="working">Đang chấm hoặc chờ</option>
                <option value="completed">Hoàn tất</option>
                <option value="failed">Lỗi hạ tầng</option>
              </Select>
            </label>
            {totals && (
              <p>
                {totals.completed} hoàn tất · {totals.failed} lỗi ·{' '}
                {totals.total - totals.completed - totals.failed} đang xử lý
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
                    {shortId(row.submissionId)} · Judge {row.judgeVerdict ?? 'đang chờ'} ·{' '}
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
                  Trang trước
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
              <p>Đến lượt dự kiến: {formatLocal(activeJob.waitingUntil)}</p>
            )}
            {activeJob?.status === 'failed' && !published && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={retrying}
                onClick={() => void retry(activeJob.submissionId)}
              >
                Thử chấm lại
              </button>
            )}
            {!activeItem && saveError != null && (
              <ErrorBanner error={saveError} title="Không thể chấm lại" />
            )}
            {sourceError != null && (
              <ErrorBanner error={sourceError} title="Không tải được source gốc" />
            )}
            {!activeItem && visibleSource !== undefined && (
              <CodeView source={visibleSource} label="Bản nộp gốc" />
            )}
          </section>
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
        <h3>Ràng buộc {item.constraintId}</h3>
        <CheckerBadge verdict={item.verdict} />
      </div>
      <p>{item.constraintText}</p>
      <p className="small muted">
        Mức trừ được cấu hình: {tenthsToPoints(item.deductionTenths)} điểm · review version{' '}
        {item.reviewVersion}
      </p>
      <h4 className="top-gap-sm">Lý do của checker</h4>
      <p>
        {item.reason ? (
          (checkerReasons[item.reason] ?? item.reason)
        ) : (
          <span className="muted">Checker không ghi lý do.</span>
        )}
      </p>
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
          <CodeView source={source} highlight={hits} label="Bản nộp gốc của sinh viên" />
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
      setLineErr('Chọn khoảng dòng hợp lệ trong bản nộp gốc.');
      return;
    }
    const evidence = new Map(d.evidence.map((line) => [line.line, line]));
    for (let line = from; line <= to; line++) evidence.set(line, { line, text: lines[line - 1]! });
    if (evidence.size > LIMITS.evidenceEntries) {
      setLineErr(`Evidence tối đa ${LIMITS.evidenceEntries} dòng.`);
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
              onClick={() => {
                const evidence = new Map(d.evidence.map((line) => [line.line, line]));
                for (const line of item.evidence) evidence.set(line.line, line);
                onChange({ evidence: [...evidence.values()].sort((a, b) => a.line - b.line) });
              }}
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
              placeholder="Từ dòng"
              value={lineNo}
              onChange={(e) => setLineNo(e.target.value)}
            />
          </label>
          <label>
            <span className="sr-only">Đến dòng</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="Đến dòng (tùy chọn)"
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
            Thêm khoảng dòng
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
