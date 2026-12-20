import { useId, useState } from 'react';
import { ChevronRight, Terminal } from 'lucide-react';
import { useSession } from '../state/session';

export function Inspector({ admin = false }: { admin?: boolean }) {
  const { inspector, conn } = useSession();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const panelId = useId();
  const requestCount = `${inspector.length} ${inspector.length === 1 ? 'request' : 'requests'}`;
  if (conn !== 'accepted' && inspector.length === 0) return null;
  return (
    <section
      className={admin ? 'inspector admin-inspector' : 'inspector'}
      aria-label="Request inspector"
    >
      <button
        type="button"
        className="inspector-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Request inspector (read-only · ${requestCount})`}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight size={15} className="inspector-chevron" aria-hidden="true" />
        {admin ? (
          <>
            <span className="admin-inspector-icon" aria-hidden="true">
              <Terminal size={14} strokeWidth={1.75} />
            </span>
            <span>Request inspector</span>
            <span className="admin-inspector-count">Read-only · {requestCount}</span>
          </>
        ) : (
          <> Request inspector (read-only · {requestCount})</>
        )}
      </button>
      <div className="inspector-collapse" data-open={open} aria-hidden={!open} id={panelId}>
        <div className="inspector-clip">
          <div className="inspector-body">
            <p className="muted small">
              Shows requests from this session. Authorization headers and tokens are excluded.
            </p>
            {inspector.length === 0 ? <p className="muted small">No requests yet.</p> : null}
            <ul className="inspector-list">
              {inspector.map((e) => (
                <li key={e.id}>
                  <button
                    type="button"
                    className="inspector-row"
                    tabIndex={open ? undefined : -1}
                    aria-expanded={expanded === e.id}
                    onClick={() => setExpanded(expanded === e.id ? null : e.id)}
                  >
                    <span className="mono">{e.method}</span>
                    <span className="mono grow">{e.path}</span>
                    <span
                      className={`mono status-${typeof e.status === 'number' && e.status < 400 ? 'ok' : 'bad'}`}
                    >
                      {e.status}
                    </span>
                    <span className="muted">{e.durationMs} ms</span>
                  </button>
                  {expanded === e.id ? (
                    <pre className="inspector-pre">
                      {e.body === '' ? '(empty response)' : e.body}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
