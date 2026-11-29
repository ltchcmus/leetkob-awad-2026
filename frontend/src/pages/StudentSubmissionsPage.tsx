import { useState } from 'react';
import { SubmissionStatusPanel } from '../components/SubmissionStatus';
import { Banner, EmptyState, FieldError, PageHeader } from '../components/ui';
import { formatLocal, shortId } from '../lib/format';
import { normalizeUuid } from '../lib/validation';
import { useData } from '../state/data';

export function StudentSubmissionsPage({ navigate }: { navigate: (to: string) => void }) {
  const { student, setStudent } = useData();
  const [lookup, setLookup] = useState('');
  const [err, setErr] = useState<string | null>(null);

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
        subtitle="Chỉ gồm bài bạn đã nộp trong phiên này hoặc UUID của chính bạn nhập vào."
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
        API không có danh sách lịch sử nộp bài. Hãy lưu UUID bài nộp. Server chỉ trả bài của chính
        tài khoản đang đăng nhập; UUID của người khác sẽ cho 404.
      </Banner>
      <div className="grid-2 top-gap">
        <section className="card" aria-labelledby="sub-list">
          <div className="card-head">
            <h2 id="sub-list">Trong phiên ({student.receipts.length})</h2>
          </div>
          {student.receipts.length === 0 ? (
            <EmptyState title="Chưa có bài nộp trong phiên" />
          ) : (
            <div className="receipt-list">
              {student.receipts.map((r) => (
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
        </div>
      </div>
    </>
  );
}
