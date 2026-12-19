export interface CodeViewProps {
  source: string;
  highlight?: Set<number>;
  /** Restrict to a window of lines (1-indexed, inclusive). */
  from?: number;
  to?: number;
  label: string;
  english?: boolean;
}

/** Read-only monospace view with exact line numbers; text only, never HTML. */
export function CodeView({ source, highlight, from, to, label, english = false }: CodeViewProps) {
  const lines = source.split(/\r?\n/);
  const start = Math.max(1, from ?? 1);
  const end = Math.min(lines.length, to ?? lines.length);
  const rows = [];
  for (let n = start; n <= end; n += 1) {
    const hit = highlight?.has(n) ?? false;
    rows.push(
      <div key={n} className={hit ? 'code-row code-hit' : 'code-row'}>
        <span className="code-no" aria-hidden="true">
          {n}
        </span>
        <span className="code-text">{lines[n - 1]}</span>
        {hit ? (
          <span className="sr-only"> ({english ? 'evidence line' : 'dòng evidence'})</span>
        ) : null}
      </div>,
    );
  }
  return (
    <div className="code-view" role="region" aria-label={label} tabIndex={0}>
      {rows}
    </div>
  );
}

export function EvidenceList({
  evidence,
  mark,
}: {
  evidence: { line: number; text: string }[];
  mark?: (line: number, text: string) => 'match' | 'mismatch' | 'no-source';
}) {
  if (evidence.length === 0) return <p className="muted small">No evidence lines.</p>;
  return (
    <div className="code-view" role="list" aria-label="Evidence">
      {evidence.map((e, i) => {
        const m = mark ? mark(e.line, e.text) : 'no-source';
        return (
          <div role="listitem" key={`${e.line}-${i}`} className="code-row code-hit">
            <span className="code-no">{e.line}</span>
            <span className="code-text">{e.text}</span>
            {m === 'match' ? <span className="match-tag ok">✓ Matches source</span> : null}
            {m === 'mismatch' ? (
              <span className="match-tag bad">✕ Does not match source</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
