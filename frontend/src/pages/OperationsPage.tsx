import { useState } from 'react';
import { PageHeader } from '../components/ui';
import { normalizeUuid } from '../lib/validation';
import { useSession } from '../state/session';

const sections = {
  requests: 'HTTP traffic and errors',
  queue: 'Queue',
  judge: 'Judging time',
  model: 'Model requests',
  verdicts: 'Verdicts and unsure rate',
  spend: 'Spending and limits by lab',
  slo: 'Service objectives and alert history',
} as const;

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
      setError('Invalid submission UUID.');
      return;
    }
    setBusy(true);
    const signal = AbortSignal.timeout(12_000);
    const headers = token.trim() ? { Authorization: `Bearer ${token.trim()}` } : undefined;
    try {
      const result = await fetch('/v1/ops/metrics', { headers, signal, redirect: 'error' });
      if (!result.ok) {
        setError(`Could not load metrics (HTTP ${result.status}).`);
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
          setError(`Could not load the trace (HTTP ${result.status}).`);
          return;
        }
        setTrace((await result.json()) as unknown);
      }
    } catch {
      setError('Could not reach the monitoring service.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={'System monitoring'} />
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void load();
        }}
      >
        <label className="field">
          <span className="label">{'Monitoring access token'}</span>
          <input
            type="password"
            autoComplete="off"
            required={!useAdminSession}
            placeholder={useAdminSession ? 'Leave blank to use your admin session' : undefined}
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setMetrics(null);
              setTrace(null);
            }}
          />
        </label>
        <label className="field">
          <span className="label">{'Submission UUID (optional)'}</span>
          <input
            type="text"
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
            placeholder={'Enter a UUID to view the trace'}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <button className="btn btn-primary" disabled={busy} type="submit">
          {busy ? 'Loading…' : 'Load metrics'}
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {metrics && (
        <>
          <p>
            {'Timestamp'}: {String(metrics.at)} · Commit: {version ?? 'unverified'}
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
          <h2>{'Submission trace'}</h2>
          <pre>{JSON.stringify(trace, null, 2)}</pre>
        </section>
      )}
    </>
  );
}
