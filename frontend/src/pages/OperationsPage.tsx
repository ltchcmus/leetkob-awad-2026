import { useState } from 'react';
import { PageHeader } from '../components/ui';
import { normalizeUuid } from '../lib/validation';
import { useSession, useWorkspaceCopy } from '../state/session';

const sections = {
  requests: ['Lưu lượng và lỗi HTTP', 'HTTP traffic and errors'],
  queue: ['Hàng đợi', 'Queue'],
  judge: ['Thời gian chấm', 'Judging time'],
  model: ['Lượt gọi mô hình', 'Model requests'],
  verdicts: ['Verdict và tỷ lệ unsure', 'Verdicts and unsure rate'],
  spend: ['Chi phí và hạn mức theo lab', 'Spending and limits by lab'],
  slo: ['Mục tiêu và lịch sử cảnh báo', 'Service objectives and alert history'],
} as const;

export function OperationsPage() {
  const { identity } = useSession();
  const copy = useWorkspaceCopy();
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
      setError(copy('UUID bài nộp không hợp lệ.', 'Invalid submission UUID.'));
      return;
    }
    setBusy(true);
    const signal = AbortSignal.timeout(12_000);
    const headers = token.trim() ? { Authorization: `Bearer ${token.trim()}` } : undefined;
    try {
      const result = await fetch('/v1/ops/metrics', { headers, signal, redirect: 'error' });
      if (!result.ok) {
        setError(
          copy(
            `Không đọc được số liệu (HTTP ${result.status}).`,
            `Could not load metrics (HTTP ${result.status}).`,
          ),
        );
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
          setError(
            copy(
              `Không đọc được trace (HTTP ${result.status}).`,
              `Could not load the trace (HTTP ${result.status}).`,
            ),
          );
          return;
        }
        setTrace((await result.json()) as unknown);
      }
    } catch {
      setError(
        copy('Không kết nối được dịch vụ quan sát.', 'Could not reach the monitoring service.'),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={copy('Quan sát hệ thống', 'System monitoring')} />
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void load();
        }}
      >
        <label className="field">
          <span className="label">{copy('Mã truy cập quan sát', 'Monitoring access token')}</span>
          <input
            type="password"
            autoComplete="off"
            required={!useAdminSession}
            placeholder={
              useAdminSession
                ? copy('Để trống để dùng phiên Admin', 'Leave blank to use your admin session')
                : undefined
            }
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setMetrics(null);
              setTrace(null);
            }}
          />
        </label>
        <label className="field">
          <span className="label">
            {copy('UUID bài nộp (tùy chọn)', 'Submission UUID (optional)')}
          </span>
          <input
            type="text"
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
            placeholder={copy('Nhập UUID để xem trace', 'Enter a UUID to view the trace')}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy ? copy('Đang tải…', 'Loading…') : copy('Tải số liệu', 'Load metrics')}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {metrics && (
        <>
          <p>
            {copy('Thời điểm', 'Timestamp')}: {String(metrics.at)} · Commit:{' '}
            {version ?? copy('chưa xác minh', 'unverified')}
          </p>
          <div className="grid-2">
            {Object.entries(sections).map(([key, [vi, en]]) => (
              <section className="card" key={key}>
                <h2>{copy(vi, en)}</h2>
                <pre>{JSON.stringify(metrics[key], null, 2)}</pre>
              </section>
            ))}
          </div>
        </>
      )}
      {trace != null && (
        <section className="card top-gap">
          <h2>{copy('Trace bài nộp', 'Submission trace')}</h2>
          <pre>{JSON.stringify(trace, null, 2)}</pre>
        </section>
      )}
    </>
  );
}
