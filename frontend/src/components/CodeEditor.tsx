import { useMemo, useRef, type ReactNode } from 'react';
import { cppLanguage } from '@codemirror/lang-cpp';
import { classHighlighter, highlightTree } from '@lezer/highlight';
import { LIMITS } from '../lib/validation';

function highlightSource(source: string): ReactNode {
  if (source.length > LIMITS.sourceBytes) return source;
  const parts: ReactNode[] = [];
  let cursor = 0;
  highlightTree(cppLanguage.parser.parse(source), classHighlighter, (from, to, className) => {
    parts.push(
      source.slice(cursor, from),
      <span key={from} className={className}>
        {source.slice(from, to)}
      </span>,
    );
    cursor = to;
  });
  parts.push(source.slice(cursor));
  return parts;
}

export function CodeEditor({
  value,
  onChange,
  label,
  id,
}: {
  value: string;
  onChange: (next: string) => void;
  label: string;
  id: string;
}) {
  const gutter = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLPreElement>(null);
  const highlighted = useMemo(() => highlightSource(value), [value]);
  const count = Math.max(1, value.split('\n').length);
  const numbers: string[] = [];
  for (let i = 1; i <= count; i += 1) numbers.push(String(i));
  return (
    <div className="editor">
      <div className="editor-gutter" ref={gutter} aria-hidden="true">
        {numbers.join('\n')}
      </div>
      <div className="editor-input">
        <pre className="editor-highlight" ref={highlight} aria-hidden="true">
          {highlighted}
          {'\n'}
        </pre>
        <textarea
          id={id}
          className="editor-area"
          aria-label={label}
          value={value}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          onChange={(e) => onChange(e.target.value)}
          onScroll={(e) => {
            if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop;
            if (highlight.current) {
              highlight.current.scrollTop = e.currentTarget.scrollTop;
              highlight.current.scrollLeft = e.currentTarget.scrollLeft;
            }
          }}
        />
      </div>
    </div>
  );
}
