import { useEffect, useState } from 'react';
import { ApiError, isAbort } from '../api/client';
import type { PublishedResult, SubmissionListItem } from '../api/types';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { Banner, EmptyState, FieldError, PageHeader } from '../components/ui';
import { formatLocal, shortId } from '../lib/format';
import { normalizeUuid } from '../lib/validation';
import { useData } from '../state/data';
import { useClient } from '../state/session';

export function StudentSubmissionsPage({ navigate }: { navigate: (to: string) => void }) {
  const { student, setStudent } = useData();
  const client = useClient();
  const [lookup, setLookup] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [history, setHistory] = useState<(SubmissionListItem & { labId: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<PublishedResult | null>(null);
  const [resultPending, setResultPending] = useState(false);

  useEffect(() => {
    let active = true;
    void client
      .getLabs()
      .then(async ({ data }) =>
        Promise.all(
          data.items.map(async (lab) => {
            const { items } = (await client.getSubmissions(lab.labId)).data;
            return { labId: lab.labId, items };
          }),
        ),
      )
      .then((lists) => {
        if (active)
          setHistory(
            lists.flatMap((list) => list.items.map((item) => ({ ...item, labId: list.labId }))),
          );
      })
      .catch((error: unknown) => {
        if (active && !isAbort(error))
          setErr(error instanceof ApiError ? error.detail : 'Không tải được lịch sử bài nộp.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [client]);

  useEffect(() => {
    if (!student.selectedId) return;
    let active = true;
    setResult(null);
    setResultPending(true);
    void client
      .getPublishedResult(student.selectedId)
      .then(({ data }) => {
        if (active) setResult(data);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setResultPending(false);
      });
    return () => {
      active = false;
    };
  }, [client, student.selectedId]);

  const open = () => {
    const id = normalizeUuid(lookup);
    if (!id) {
      setErr('UUID không hợp lệ (36 ký tự dạng xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).');
      return;
    }
    setErr(null);
    setStudent((p) => ({ ...p, selectedId: id }));
    setLookup('');
  };

  return (
    <>
      <PageHeader
        crumb="Sinh viên / Bài nộp của tôi"
        title="Bài nộp của tôi"
        subtitle="Lịch sử từ server; kết quả chính thức chỉ hiển thị sau khi lab được công bố."
        actions={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/student/work')}
          >
            Làm bài
          </button>
        }
      />
      <Banner tone="info">
        Server chỉ trả bài của chính tài khoản đang đăng nhập. Trước công bố, không có điểm hay
        deduction tạm tính.
      </Banner>
      <div className="grid-2 top-gap">
        <section className="card" aria-labelledby="sub-list">
          <div className="card-head">
            <h2 id="sub-list">Lịch sử ({history.length})</h2>
          </div>
          {loading ? (
            <p className="muted">Đang tải lịch sử…</p>
          ) : history.length === 0 ? (
            <EmptyState title="Chưa có bài nộp" />
          ) : (
            <div className="receipt-list">
              {history.map((r) => (
                <button
                  key={r.submissionId}
                  type="button"
                  className={
                    r.submissionId === student.selectedId ? 'group-item selected' : 'group-item'
                  }
                  aria-pressed={r.submissionId === student.selectedId}
                  onClick={() => setStudent((p) => ({ ...p, selectedId: r.submissionId }))}
                >
                  <strong>Lab #{r.labId}</strong>
                  <div className="mono small muted">{shortId(r.submissionId)}</div>
                  <div className="small muted">{formatLocal(r.createdAt)}</div>
                  <div className="small muted">{r.status}</div>
                </button>
              ))}
            </div>
          )}
          <div className="divider" />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              open();
            }}
          >
            <label className="field">
              <span className="label">Mở bài nộp bằng UUID</span>
              <input
                type="text"
                value={lookup}
                spellCheck={false}
                onChange={(e) => setLookup(e.target.value)}
                placeholder="UUID của chính bạn"
              />
              <FieldError messages={err ? [err] : []} />
            </label>
            <button type="submit" className="btn btn-secondary">
              Tra cứu
            </button>
          </form>
        </section>
        <div>
          {student.selectedId ? (
            <SubmissionStatusPanel submissionId={student.selectedId} />
          ) : (
            <EmptyState title="Chưa chọn bài nộp">
              Chọn một bài ở bên trái hoặc nhập UUID.
            </EmptyState>
          )}
          {student.selectedId ? (
            result ? (
              <Banner tone="success" title="Kết quả chính thức đã công bố">
                Điểm: {result.markTenths / 10} · Judge: {result.judgeVerdict} · Deductions:{' '}
                {result.deductions.length}
              </Banner>
            ) : resultPending ? (
              <p className="muted">Đang kiểm tra kết quả công bố…</p>
            ) : (
              <Banner tone="info">Kết quả chính thức chưa được công bố.</Banner>
            )
          ) : null}
        </div>
      </div>
    </>
  );
}
