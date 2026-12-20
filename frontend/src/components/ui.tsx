import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { ApiError, describeError } from '../api/client';
import type { CheckerVerdict, JobStatus, TaDecision, Verdict } from '../api/types';
import { useToast } from '../state/toast';

export function Badge({
  tone,
  icon,
  children,
  title,
}: {
  tone: 'green' | 'red' | 'amber' | 'blue' | 'gray';
  icon?: string;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {children}
    </span>
  );
}

export function JudgeBadge({ verdict }: { verdict: Verdict }) {
  const tone =
    verdict === 'AC' ? 'green' : verdict === 'TLE' || verdict === 'MLE' ? 'amber' : 'red';
  const icon = verdict === 'AC' ? '✓' : '✕';
  return (
    <Badge tone={tone} icon={icon}>
      {verdict}
    </Badge>
  );
}

export function CheckerBadge({ verdict }: { verdict: CheckerVerdict }) {
  if (verdict === 'pass')
    return (
      <Badge tone="green" icon="✓">
        Checker: pass
      </Badge>
    );
  if (verdict === 'violation')
    return (
      <Badge tone="red" icon="✕">
        Checker: violation
      </Badge>
    );
  return (
    <Badge tone="amber" icon="?">
      Checker: unsure
    </Badge>
  );
}

export function DecisionBadge({ decision }: { decision: TaDecision | null }) {
  if (decision === null)
    return (
      <Badge tone="gray" icon="…">
        TA: undecided
      </Badge>
    );
  if (decision === 'pass')
    return (
      <Badge tone="green" icon="✓">
        TA: pass
      </Badge>
    );
  return (
    <Badge tone="red" icon="✕">
      TA: violation
    </Badge>
  );
}

export function JobBadge({ status }: { status: JobStatus }) {
  switch (status) {
    case 'queued':
      return (
        <Badge tone="gray" icon="…">
          queued
        </Badge>
      );
    case 'running':
      return (
        <Badge tone="blue" icon="▶">
          running
        </Badge>
      );
    case 'retrying':
      return (
        <Badge tone="amber" icon="↻">
          retrying
        </Badge>
      );
    case 'completed':
      return (
        <Badge tone="green" icon="✓">
          completed
        </Badge>
      );
    case 'failed':
      return (
        <Badge tone="red" icon="✕">
          failed
        </Badge>
      );
  }
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="spinner-wrap" role="status">
      <span className="spinner" aria-hidden="true" />
      {label ? <span>{label}</span> : <span className="sr-only">Đang tải</span>}
    </span>
  );
}

export function CopyButton({
  value,
  label,
  english = false,
  iconOnly = false,
}: {
  value: string;
  label?: string;
  english?: boolean;
  iconOnly?: boolean;
}) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const buttonLabel = done
    ? english
      ? 'Copied'
      : 'Đã chép'
    : (label ?? (english ? 'Copy' : 'Sao chép'));
  return (
    <button
      type="button"
      className={`btn btn-ghost copy-button ${iconOnly ? 'btn-icon' : 'btn-sm'}`}
      title={iconOnly ? buttonLabel : undefined}
      aria-label={iconOnly ? buttonLabel : undefined}
      data-copied={done}
      onClick={() => {
        navigator.clipboard
          .writeText(value)
          .then(() => {
            setDone(true);
            toast('success', english ? 'Copied to clipboard.' : 'Đã sao chép vào clipboard.');
            window.setTimeout(() => setDone(false), 1500);
          })
          .catch(() =>
            toast(
              'error',
              english
                ? 'Clipboard access was blocked. Select and copy the text manually.'
                : 'Trình duyệt chặn clipboard. Hãy chọn và sao chép thủ công.',
            ),
          );
      }}
    >
      {done ? (
        <Check size={14} aria-hidden="true" className="copy-check" />
      ) : (
        <Copy size={14} aria-hidden="true" />
      )}
      {!iconOnly && buttonLabel}
    </button>
  );
}

export function ErrorBanner({
  error,
  title,
  children,
  english = false,
}: {
  error: unknown;
  english?: boolean;
  title?: string;
  children?: ReactNode;
}) {
  const api = error instanceof ApiError ? error : null;
  return (
    <div className="banner banner-error" role="alert">
      <strong>{title ?? (english ? 'Request failed' : 'Yêu cầu thất bại')}</strong>
      <p>{describeError(error, english)}</p>
      {api && api.detail && api.kind !== 'timeout' && !api.network && api.status > 0 ? (
        <p className="muted small">Server: {api.detail}</p>
      ) : null}
      {api && api.retryAfterMs !== null ? (
        <p className="muted small">Retry-After: {Math.round(api.retryAfterMs / 1000)}s</p>
      ) : null}
      {api && api.fieldErrors.length > 0 ? (
        <ul className="field-errors">
          {api.fieldErrors.map((f, i) => (
            <li key={i}>
              <code>{f.pointer || (english ? '(general)' : '(chung)')}</code> — {f.detail}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </div>
  );
}

export function Banner({
  tone,
  title,
  children,
}: {
  tone: 'info' | 'success' | 'warn';
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`banner banner-${tone}`} role={tone === 'success' ? 'status' : undefined}>
      {title ? <strong>{title}</strong> : null}
      <div>{children}</div>
    </div>
  );
}

export function PageHeader({
  crumb,
  title,
  subtitle,
  actions,
  icon,
}: {
  crumb?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        {crumb === undefined ? null : <p className="crumb">{crumb}</p>}
        {icon ? (
          <div className="page-heading-with-icon">
            <span className="page-heading-icon" aria-hidden="true">
              {icon}
            </span>
            <h1>{title}</h1>
          </div>
        ) : (
          <h1>{title}</h1>
        )}
        {subtitle ? <p className="muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children ? <p className="muted">{children}</p> : null}
    </div>
  );
}

export function FieldError({ messages }: { messages?: string[] }) {
  if (!messages || messages.length === 0) return null;
  return (
    <p className="field-error" role="alert">
      {messages.join(' ')}
    </p>
  );
}
