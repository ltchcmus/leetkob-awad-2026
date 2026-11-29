import type { ReactNode } from 'react';

/**
 * Tiny, safe Markdown-as-elements renderer (headings, lists, fenced code, inline code).
 * Everything is emitted as React text nodes — never as HTML.
 */
function inline(text: string, keyBase: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, i) =>
    part.length > 2 && part.startsWith('`') && part.endsWith('`') ? (
      <code key={`${keyBase}-${i}`}>{part.slice(1, -1)}</code>
    ) : (
      <span key={`${keyBase}-${i}`}>{part}</span>
    ),
  );
}

export function SafeMarkdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const nodes: ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.startsWith('```')) {
      const buf: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) {
        buf.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      nodes.push(
        <pre className="md-code" key={k++}>
          {buf.join('\n')}
        </pre>,
      );
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = (h[1] ?? '#').length;
      const content = inline(h[2] ?? '', `h${k}`);
      nodes.push(level === 1 ? <h3 key={k++}>{content}</h3> : <h4 key={k++}>{content}</h4>);
      i += 1;
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? '')) {
        items.push(
          <li key={i}>{inline((lines[i] ?? '').replace(/^\s*[-*]\s+/, ''), `li${i}`)}</li>,
        );
        i += 1;
      }
      nodes.push(<ul key={k++}>{items}</ul>);
      continue;
    }
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !(lines[i] ?? '').startsWith('```') &&
      !/^#{1,3}\s/.test(lines[i] ?? '') &&
      !/^\s*[-*]\s+/.test(lines[i] ?? '')
    ) {
      para.push(lines[i] ?? '');
      i += 1;
    }
    nodes.push(<p key={k++}>{inline(para.join(' '), `p${k}`)}</p>);
  }
  return <div className="md">{nodes}</div>;
}
