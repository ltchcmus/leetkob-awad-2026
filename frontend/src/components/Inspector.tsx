import { useState } from 'react';
import { useSession } from '../state/session';

export function Inspector() {
  const { inspector, conn } = useSession();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  if (conn !== 'accepted' && inspector.length === 0) return null;
  return (
    <section className="inspector" aria-label="Request inspector">
      <button
        type="button"
        className="inspector-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> Request inspector (chỉ đọc ·{' '}
        {inspector.length} yêu cầu)
      </button>
      {open ? (
        <div className="inspector-body">
          <p className="muted small">
            Chỉ hiển thị method, route cùng origin, HTTP status, thời gian và phản hồi của phiên
            hiện tại. Không có Authorization header/token. Xoá khi đổi tài khoản.
          </p>
          {inspector.length === 0 ? <p className="muted small">Chưa có yêu cầu.</p> : null}
          <ul className="inspector-list">
            {inspector.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="inspector-row"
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
                    {e.body === '' ? '(không có nội dung)' : e.body}
                  </pre>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
