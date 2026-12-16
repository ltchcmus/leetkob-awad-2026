import { useEffect, useMemo, useRef, useState } from 'react';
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
    if (labId === null) return;
    let active = true;
    setHumanGate(null);
    setSummaryError(null);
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

  const deadlineMs = lab?.deadlineIso ? new Date(lab.deadlineIso).getTime() : null;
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
        res.replayed ? 'Server trả lại receipt đã lưu (replay).' : 'Server đã công bố lab.',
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
    'deadline-not-reached': 'Chờ tới deadline theo đồng hồ server rồi thử lại.',
    'judging-pending':
      'Chờ judge/checker hoàn tất rồi thử lại. Có thể mở tab Kiểm duyệt để xem tiến độ.',
    'reviews-pending': 'Quay lại tab Kiểm duyệt và quyết định các review còn thiếu.',
    'publication-unavailable': 'Dịch vụ tạm bận. Thử lại cùng yêu cầu sau Retry-After.',
    'workflow-conflict': 'Trạng thái đã đổi. Làm mới hàng đợi để xem tình trạng hiện tại.',
  };

  return (
    <>
      <PageHeader
        crumb="Trợ giảng / Công bố"
        title="Công bố kết quả"
        subtitle="Server quyết định điều kiện công bố. Số liệu cục bộ chỉ mang tính tham khảo."
      />

      <div className="grid-2">
        <section className="card" aria-labelledby="pub-cond">
          <div className="card-head">
            <h2 id="pub-cond">Điều kiện & hành động</h2>
          </div>
          <form
            className="row"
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
              {fetcher.loading ? <Spinner label="Đang tải…" /> : '↻ Tải review để tham khảo'}
            </button>
          </form>
          {fetcher.error ? (
            <ErrorBanner error={fetcher.error} title="Không tải được review" />
          ) : null}
          {summaryError ? (
            <ErrorBanner error={summaryError} title="Không tải được Human Gate summary" />
          ) : null}

          {humanGate ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={labId === null || humanGate.frozen || publishing}
              onClick={() => {
                if (labId === null) return;
                setPublishing(true);
                void client
                  .freezeHumanGate(labId)
                  .then(async (response) => {
                    setHumanGate(response.data);
                    await fetcher.refresh(labId);
                  })
                  .catch(setSummaryError)
                  .finally(() => setPublishing(false));
              }}
            >
              Chốt mẫu review sau deadline
            </button>
          ) : null}
          {humanGate ? (
            <div className="metrics top-gap" aria-label="Human Gate summary từ server">
              <Metric label="Verdict gốc" value={humanGate.originalVerdictCount} />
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
            <Banner tone="warn" title="Chưa sẵn sàng công bố">
              {humanGate.blockingReasons.join('; ') || 'Server chưa xác nhận điều kiện công bố.'}
            </Banner>
          ) : null}

          <div className="divider" />
          <ul className="help-list">
            <li>
              <strong>Deadline:</strong>{' '}
              {deadlineMs !== null && lab?.deadlineIso ? (
                <>
                  {formatLocal(lab.deadlineIso)} — theo đồng hồ trình duyệt{' '}
                  {now >= deadlineMs ? (
                    <Badge tone="blue">đã qua</Badge>
                  ) : (
                    <Badge tone="amber">chưa tới</Badge>
                  )}{' '}
                  <span className="muted small">(server mới là nơi quyết định)</span>
                </>
              ) : (
                'Không có dữ liệu từ API (chỉ biết khi lab được tạo trong phiên này).'
              )}
            </li>
            <li>
              <strong>Review hiện tại:</strong>{' '}
              {snapshot ? `${counts.total} dòng, ${counts.pending} chờ quyết định` : 'chưa tải'}{' '}
              <span className="muted small">
                — số liệu tham khảo, không phải điều kiện của server.
              </span>
            </li>
            <li>
              <strong>Judge/checker:</strong> server kiểm tra; UI không có API để biết.
            </li>
          </ul>

          {receipt ? null : emptyOrUnknown ? (
            <Banner tone="warn" title="Hàng đợi trống hoặc chưa tải">
              Hàng đợi trống không đồng nghĩa lab sẵn sàng. Công bố lab rỗng cần xác nhận thêm.
            </Banner>
          ) : null}

          {error ? (
            <ErrorBanner error={error} title="Chưa công bố được">
              {nextAction[kind] ? <p>{nextAction[kind]}</p> : null}
              {kind === 'reviews-pending' || kind === 'judging-pending' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate('/ta/reviews')}
                >
                  Mở kiểm duyệt
                </button>
              ) : null}
              {kind === 'publication-unavailable' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void doPublish()}
                  disabled={publishing}
                >
                  Thử lại cùng yêu cầu
                </button>
              ) : null}
              <span className="sr-only">{describeError(error)}</span>
            </ErrorBanner>
          ) : null}

          <div className="divider" />
          <div className="row row-between">
            <span className="muted small">Cần xác nhận rõ ràng. Không tự công bố.</span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={labId === null || publishing || humanGate?.publicationReady === false}
              onClick={() => {
                setAck(false);
                dialog.current?.showModal();
              }}
            >
              {publishing ? <Spinner label="Đang công bố…" /> : 'Công bố kết quả'}
            </button>
          </div>
        </section>

        <section className="card" aria-labelledby="pub-receipt">
          <div className="card-head">
            <h2 id="pub-receipt">Publication receipt</h2>
          </div>
          {receipt ? (
            <>
              <Banner tone="success" title="Server đã trả receipt (HTTP 200)">
                {receipt.replayed ? (
                  <Badge tone="blue" icon="↻">
                    Idempotent-Replayed: true — receipt đã lưu từ lần công bố trước
                  </Badge>
                ) : (
                  'Không có header Idempotent-Replayed.'
                )}
              </Banner>
              <dl className="kv">
                <dt>Lab ID</dt>
                <dd className="mono">{receipt.publication.labId}</dd>
                <dt>Trạng thái</dt>
                <dd>{receipt.publication.status}</dd>
                <dt>publishedAt</dt>
                <dd title={receipt.publication.publishedAt}>
                  {formatLocal(receipt.publication.publishedAt)}{' '}
                  <span className="mono muted small">{receipt.publication.publishedAt}</span>
                </dd>
                <dt>publishedBy</dt>
                <dd className="mono">{receipt.publication.publishedBy}</dd>
                <dt>submissionCount</dt>
                <dd>{receipt.publication.submissionCount}</dd>
              </dl>
              <div className="row top-gap-sm">
                <CopyButton
                  value={JSON.stringify(receipt.publication, null, 2)}
                  label="Chép receipt JSON"
                />
              </div>
            </>
          ) : (
            <EmptyState title="Chưa có receipt">
              Receipt chỉ hiển thị sau khi server trả HTTP 200. API không có điểm số sinh viên và
              không đọc lại trạng thái công bố bằng GET; nếu đã reload, hãy bấm công bố lại (server
              trả lại receipt đã lưu).
            </EmptyState>
          )}
          <p className="hint top-gap-sm">
            Sinh viên chỉ thấy kết quả judge; API hiện tại chưa trả điểm đã công bố cho sinh viên.
          </p>
        </section>

        <section className="card" aria-labelledby="pub-prov">
          <div className="card-head">
            <h2 id="pub-prov">Điểm trừ tạm tính (client, chỉ TA)</h2>
          </div>
          {groups.length === 0 ? (
            <p className="muted">Cần tải hàng đợi review để tính.</p>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Bài nộp</th>
                    <th>Đã quyết định</th>
                    <th>Tổng điểm trừ đã xác nhận</th>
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
                            ? `${tenthsToPoints(p.deductionTenths)} điểm`
                            : 'Chưa đủ quyết định'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="hint">
            Tính tại trình duyệt từ quyết định TA đã tải; không phải điểm từ server, chưa xét kết
            quả judge và không được gửi đi đâu.
          </p>
        </section>
      </div>

      <dialog ref={dialog} aria-labelledby="confirm-title">
        <h2 id="confirm-title">Xác nhận công bố lab {labId ?? '?'}</h2>
        <p className="top-gap-sm">
          Gửi <code>POST /v1/labs/{labId ?? '?'}/publish</code> với body <code>{'{}'}</code>. Việc
          công bố không thể hoàn tác từ giao diện này; server sẽ từ chối nếu chưa đủ điều kiện.
        </p>
        {receipt ? null : emptyOrUnknown ? (
          <label className="row top-gap-sm">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>Tôi hiểu hàng đợi review đang trống/chưa tải và vẫn muốn gửi yêu cầu.</span>
          </label>
        ) : null}
        <div className="row row-between top-gap">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => dialog.current?.close()}
          >
            Huỷ
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!receipt && (emptyOrUnknown || humanGate?.publicationReady === false) && !ack}
            onClick={confirm}
          >
            Xác nhận công bố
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
