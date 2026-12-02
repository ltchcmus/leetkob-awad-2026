import { useCallback, useEffect, useMemo, useState } from 'react';
import { describeError, isAbort } from '../api/client';
import type { ClassSummary, ListedLab } from '../api/types';
import { Banner, EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { formatLocal } from '../lib/format';
import { rememberLab, useData } from '../state/data';
import { useClient } from '../state/session';

export function TaOverviewPage({ navigate }: { navigate: (to: string) => void }) {
  const client = useClient();
  const { setTa } = useData();
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [labs, setLabs] = useState<ListedLab[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [classResponse, labResponse] = await Promise.all([
        client.getClasses(),
        client.getLabs(),
      ]);
      setClasses(classResponse.data.items);
      setLabs(labResponse.data.items);
    } catch (nextError) {
      if (!isAbort(nextError)) setError(nextError);
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const classNames = useMemo(() => new Map(classes.map((item) => [item.id, item.name])), [classes]);
  const open = (lab: ListedLab, to: string) => {
    setTa((previous) => ({
      ...rememberLab(previous, {
        labId: lab.labId,
        classId: lab.classId,
        origin: 'opened',
        deadlineIso: lab.deadline,
        constraints: [],
        statement: lab.statement,
      }),
      activeLabId: lab.labId,
    }));
    navigate(to);
  };
  return (
    <>
      <PageHeader
        crumb="Trợ giảng / Tổng quan"
        title="Lab được phân công"
        subtitle="Danh sách lớp và lab được tải theo quyền TA hiện tại từ máy chủ."
        actions={
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void reload()}
              disabled={loading}
            >
              {loading ? <Spinner label="Đang tải…" /> : 'Tải lại'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/ta/create')}
            >
              ＋ Tạo lab
            </button>
          </div>
        }
      />
      {error ? <ErrorBanner error={error} title="Không tải được danh sách lab" /> : null}
      <section className="card" aria-busy={loading}>
        <div className="card-head">
          <h2>Lớp được phân công ({classes.length})</h2>
        </div>
        {classes.length === 0 && !loading ? (
          <EmptyState title="Chưa có lớp được phân công">
            Liên hệ quản trị viên để được gán lớp.
          </EmptyState>
        ) : (
          <div className="row">
            {classes.map((item) => (
              <span className="badge badge-gray" key={item.id}>
                #{item.id} · {item.name}
              </span>
            ))}
          </div>
        )}
      </section>
      <section className="card top-gap" aria-busy={loading}>
        <div className="card-head">
          <h2>Lab ({labs.length})</h2>
        </div>
        {loading ? (
          <Spinner label="Đang tải lab…" />
        ) : labs.length === 0 ? (
          <EmptyState title="Chưa có lab nào">
            Tạo lab cho một lớp đã được phân công để bắt đầu.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Lab</th>
                  <th>Lớp</th>
                  <th>Deadline</th>
                  <th>Trạng thái</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {labs.map((lab) => (
                  <tr key={lab.labId}>
                    <td>
                      <strong>#{lab.labId}</strong>
                      <p className="muted small">
                        {lab.statement.slice(0, 90) || 'Không có mô tả'}
                      </p>
                    </td>
                    <td>{classNames.get(lab.classId) ?? `Lớp #${lab.classId}`}</td>
                    <td>{formatLocal(lab.deadline)}</td>
                    <td>{lab.published ? 'Đã công bố' : 'Chưa công bố'}</td>
                    <td>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(lab, '/ta/reviews')}
                        >
                          Kiểm duyệt
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(lab, '/ta/publish')}
                        >
                          Công bố
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Banner tone="info" title="Nguồn dữ liệu">
        Trạng thái công bố và deadline là dữ liệu trả về từ server; quyền truy cập vẫn được kiểm tra
        lại cho từng thao tác.
      </Banner>
      {error ? <p className="sr-only">{describeError(error)}</p> : null}
    </>
  );
}
