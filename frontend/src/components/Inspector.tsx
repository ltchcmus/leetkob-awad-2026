import { useId, useState } from 'react';
import { ChevronRight, Terminal } from 'lucide-react';
import { useSession } from '../state/session';

export function Inspector({ admin = false }: { admin?: boolean }) {
  const { inspector, conn } = useSession();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  const panelId = useId();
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
        aria-label={`Request inspector (chỉ đọc · ${inspector.length} yêu cầu)`}
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight size={15} className="inspector-chevron" aria-hidden="true" />
        {admin ? (
          <>
            <span className="admin-inspector-icon" aria-hidden="true">
              <Terminal size={14} strokeWidth={1.75} />
            </span>
            <span>Request inspector</span>
            <span className="admin-inspector-count">chỉ đọc · {inspector.length} yêu cầu</span>
          </>
        ) : (
          <> Request inspector (chỉ đọc · {inspector.length} yêu cầu)</>
        )}
      </button>
      <div className="inspector-collapse" data-open={open} aria-hidden={!open} id={panelId}>
        <div className="inspector-clip">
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
                      {e.body === '' ? '(không có nội dung)' : e.body}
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
