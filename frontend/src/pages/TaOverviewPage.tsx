import { Banner, EmptyState, PageHeader } from '../components/ui';
import { formatLocal } from '../lib/format';
import { useData } from '../state/data';

export function TaOverviewPage({ navigate }: { navigate: (to: string) => void }) {
  const { ta, setTa } = useData();
  const labs = ta.labOrder.map((id) => ta.labs[id]).filter((l) => l !== undefined);
  const open = (labId: number, to: string) => {
    setTa((p) => ({ ...p, activeLabId: labId }));
    navigate(to);
  };
  return (
    <>
      <PageHeader
        crumb="Trợ giảng / Tổng quan phiên"
        title="Tổng quan phiên"
        subtitle="Chỉ gồm lab bạn vừa tạo hoặc mở bằng ID trong phiên này — API không có danh sách lab."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => navigate('/ta/create')}>
            ＋ Tạo lab
          </button>
        }
      />
      <Banner tone="info" title="Dữ liệu cục bộ của phiên">
        Danh sách dưới đây nằm trong bộ nhớ tab này và mất khi reload, đổi tài khoản hoặc ngắt kết
        nối. Hãy ghi lại Lab ID khi tạo.
      </Banner>
      <section className="card">
        <div className="card-head">
          <h2>Lab trong phiên ({labs.length})</h2>
        </div>
        {labs.length === 0 ? (
          <EmptyState title="Chưa có lab nào trong phiên">
            Tạo lab mới hoặc mở lab hiện có bằng ID ở tab “Lab &amp; kiểm duyệt”.
          </EmptyState>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Lab ID</th>
                  <th>Class ID</th>
                  <th>Nguồn</th>
                  <th>Deadline (biết cục bộ)</th>
                  <th>Công bố</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {labs.map((l) => (
                  <tr key={l.labId}>
                    <td className="mono">{l.labId}</td>
                    <td className="mono">{l.classId}</td>
                    <td>{l.origin === 'created' ? 'Tạo trong phiên' : 'Mở bằng ID'}</td>
                    <td>
                      {l.deadlineIso ? formatLocal(l.deadlineIso) : 'Không có dữ liệu từ API'}
                    </td>
                    <td>{ta.publications[l.labId] ? 'Đã nhận receipt' : 'Chưa biết'}</td>
                    <td>
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(l.labId, '/ta/reviews')}
                        >
                          Kiểm duyệt
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => open(l.labId, '/ta/publish')}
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
    </>
  );
}
