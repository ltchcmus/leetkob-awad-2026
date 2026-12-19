import { useState } from 'react';
import { PageHeader } from '../components/ui';
import { normalizeUuid } from '../lib/validation';
import { useSession } from '../state/session';

const sections = {
  requests: 'Lưu lượng và lỗi HTTP',
  queue: 'Hàng đợi',
  judge: 'Thời gian chấm',
  model: 'Lượt gọi mô hình',
  verdicts: 'Verdict và tỷ lệ unsure',
  spend: 'Chi phí và hạn mức theo lab',
  slo: 'Mục tiêu và lịch sử cảnh báo',
};

export function OperationsPage() {
  const { identity } = useSession();
  const useAdminSession = identity?.role === 'admin' && !identity.demo;
  const [token, setToken] = useState('');
  const [lookup, setLookup] = useState('');
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [trace, setTrace] = useState<unknown>(null);
  const [version, setVersion] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    setMetrics(null);
    setTrace(null);
    const id = lookup.trim() ? normalizeUuid(lookup) : null;
    if (lookup.trim() && !id) {
      setError('UUID bài nộp không hợp lệ.');
      return;
    }
    setBusy(true);
    const signal = AbortSignal.timeout(12_000);
    const headers = token.trim() ? { Authorization: `Bearer ${token.trim()}` } : undefined;
    try {
      const result = await fetch('/v1/ops/metrics', { headers, signal, redirect: 'error' });
      if (!result.ok) {
        setError(`Không đọc được số liệu (HTTP ${result.status}).`);
        return;
      }
      setMetrics((await result.json()) as Record<string, unknown>);
      const deployment = await fetch('/version', { signal, redirect: 'error' });
      if (deployment.ok) {
        const data = (await deployment.json()) as { sha?: string };
        setVersion(data.sha ?? null);
      }
      if (id) {
        const result = await fetch(`/v1/ops/traces/${id}`, { headers, signal, redirect: 'error' });
        if (!result.ok) {
          setError(`Không đọc được trace (HTTP ${result.status}).`);
          return;
        }
        setTrace((await result.json()) as unknown);
      }
    } catch {
      setError('Không kết nối được dịch vụ quan sát.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        crumb="Vận hành"
        title="Quan sát hệ thống"
        subtitle={
          useAdminSession
            ? 'Chỉ đọc. Bạn đang dùng quyền Admin.'
            : 'Chỉ đọc. Dùng mã truy cập riêng dành cho quan sát.'
        }
      />
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void load();
        }}
      >
        <label className="field">
          <span>Mã truy cập</span>
          <input
            type="password"
            autoComplete="off"
            required={!useAdminSession}
            placeholder={useAdminSession ? 'Để trống để dùng phiên Admin' : undefined}
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setMetrics(null);
              setTrace(null);
            }}
          />
        </label>
        <label className="field">
          <span>Trace theo UUID bài nộp</span>
          <input value={lookup} onChange={(e) => setLookup(e.target.value)} />
        </label>
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy ? 'Đang tải…' : 'Tải số liệu'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {metrics && (
        <>
          <p>
            Thời điểm: {String(metrics.at)} · Commit: {version ?? 'chưa xác minh'}
          </p>
          <div className="grid-2">
            {Object.entries(sections).map(([key, title]) => (
              <section className="card" key={key}>
                <h2>{title}</h2>
                <pre>{JSON.stringify(metrics[key], null, 2)}</pre>
              </section>
            ))}
          </div>
        </>
      )}
      {trace != null && (
        <section className="card top-gap">
          <h2>Trace bài nộp</h2>
          <pre>{JSON.stringify(trace, null, 2)}</pre>
        </section>
      )}
    </>
  );
}
