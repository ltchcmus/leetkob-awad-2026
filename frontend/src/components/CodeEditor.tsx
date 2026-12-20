import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cppLanguage } from '@codemirror/lang-cpp';
import { classHighlighter, highlightTree } from '@lezer/highlight';
import { LIMITS } from '../lib/validation';

type CppTree = ReturnType<typeof cppLanguage.parser.parse>;
const brackets: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  ')': '(',
  ']': '[',
  '}': '{',
};

function matchingBracketPositions(tree: CppTree | null, caret: number): number[] {
  if (!tree) return [];
  for (const direction of [-1, 1] as const) {
    const node = tree.resolveInner(caret, direction);
    const target = brackets[node.name];
    if (!target) continue;
    const match = node.parent?.getChild(target);
    if (match) return [node.from, match.from].sort((left, right) => left - right);
  }
  return [];
}

function highlightSource(source: string, tree: CppTree | null) {
  const parts: { from: number; to: number; className?: string }[] = [];
  let cursor = 0;
  if (tree) {
    highlightTree(tree, classHighlighter, (from, to, className) => {
      if (cursor < from) parts.push({ from: cursor, to: from });
      parts.push({ from, to, className });
      cursor = to;
    });
  }
  parts.push({ from: cursor, to: source.length });
  return parts;
}

export function CodeEditor({
  value,
  onChange,
  label,
  id,
  readOnly = false,
}: {
  value: string;
  onChange?: (next: string) => void;
  readOnly?: boolean;
  label: string;
  id: string;
}) {
  const gutter = useRef<HTMLDivElement>(null);
  const highlight = useRef<HTMLPreElement>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [scrollTop, setScrollTop] = useState(0);
  const tree = useMemo(
    () => (value.length <= LIMITS.sourceBytes ? cppLanguage.parser.parse(value) : null),
    [value],
  );
  const parts = useMemo(() => highlightSource(value, tree), [value, tree]);
  const lines = useMemo(() => value.split('\n'), [value]);
  const activeLine = value.slice(0, selection.end).split('\n').length - 1;
  const matches =
    selection.start === selection.end ? matchingBracketPositions(tree, selection.start) : [];

  function trackSelection(input: HTMLTextAreaElement) {
    setSelection({ start: input.selectionStart, end: input.selectionEnd });
  }

  return (
    <div
      className="editor"
      style={{ '--editor-line': activeLine, '--editor-scroll': `${scrollTop}px` } as CSSProperties}
    >
      <div className="editor-gutter" ref={gutter} aria-hidden="true">
        {lines.map((_, index) => (
          <span key={index} data-active-line={index === activeLine}>
            {index > 0 && '\n'}
            {index + 1}
          </span>
        ))}
      </div>
      <div className="editor-input">
        <pre className="editor-highlight" ref={highlight} aria-hidden="true">
          {parts.map(({ from, to, className }) => {
            const content: ReactNode[] = [];
            let cursor = from;
            for (const match of matches) {
              if (match < from || match >= to) continue;
              content.push(
                value.slice(cursor, match),
                <span key={match} className="editor-bracket-match">
                  {value[match]}
                </span>,
              );
              cursor = match + 1;
            }
            content.push(value.slice(cursor, to));
            return (
              <span key={from} className={className}>
                {content}
              </span>
            );
          })}
          {'\n'}
        </pre>
        <textarea
          id={id}
          className="editor-area"
          aria-label={label}
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          onChange={
            readOnly
              ? undefined
              : (e) => {
                  trackSelection(e.currentTarget);
                  onChange?.(e.target.value);
                }
          }
          onSelect={(e) => trackSelection(e.currentTarget)}
          onScroll={(e) => {
            setScrollTop(e.currentTarget.scrollTop);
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
