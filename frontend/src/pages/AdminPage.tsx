import { useCallback, useEffect, useState } from 'react';
import type { VersionInfo } from '../api/types';
import { isAbort } from '../api/client';
import { Banner, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { useSession } from '../state/session';

export function AdminPage() {
  const { publicClient, probeStatus } = useSession();
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await publicClient.getVersion();
      setInfo(res.data);
    } catch (e) {
      if (!isAbort(e)) setError(e);
    } finally {
      setLoading(false);
    }
  }, [publicClient]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <PageHeader
        crumb="Quản trị / Thông tin hệ thống"
        title="Thông tin hệ thống"
        subtitle="Workspace chỉ để tham khảo: không có API quản trị qua HTTP."
        actions={
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? <Spinner label="Đang tải…" /> : '↻ Tải lại /version'}
          </button>
        }
      />
      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h2>Phiên bản đã triển khai</h2>
          </div>
          {error ? <ErrorBanner error={error} title="Không đọc được /version" /> : null}
          {info ? (
            <dl className="kv">
              <dt>SHA</dt>
              <dd className="mono">
                {typeof info.sha === 'string' ? info.sha : 'Không có trong phản hồi'}
              </dd>
              <dt>Baseline</dt>
              <dd className="mono">
                {typeof info.baseline === 'string' ? info.baseline : 'Không có trong phản hồi'}
              </dd>
            </dl>
          ) : null}
          <p className="hint">
            <code>/version</code> là file tĩnh công khai. Trả 200 không chứng minh
            Worker/judge/model đang khoẻ và không phản ánh phiên bản frontend.
          </p>
        </section>
        <section className="card">
          <div className="card-head">
            <h2>Phạm vi quản trị</h2>
          </div>
          <Banner tone="info">
            Tài khoản admin được xác thực nhưng server trả 403 cho cả 7 thao tác nghiệp vụ. Việc cấp
            tài khoản, lớp và ghi danh do bên vận hành thực hiện ngoài HTTP API — chưa có endpoint,
            nên UI không có nút quản lý giả.
          </Banner>
          <p className="hint">
            Kiểm tra token lúc kết nối: {probeStatus === null ? '—' : `HTTP ${probeStatus}`} (không
            xác nhận role).
          </p>
        </section>
      </div>
    </>
  );
}
