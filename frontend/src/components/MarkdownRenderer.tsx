import React from 'react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

/**
 * Parses inline Markdown syntax (**bold**, *italic*, `code`) into React JSX nodes
 * without using dangerouslySetInnerHTML.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|`[^`\n]+`)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    if (token.startsWith('**') || token.startsWith('__')) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') || token.startsWith('_')) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith('`')) {
      parts.push(
        <code
          key={`c-${keyIdx++}`}
          className="font-mono text-[13px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

/**
 * Lightweight, XSS-safe Markdown-to-JSX renderer for clinical letters and AI drafts.
 * Supports headings (#..####), bold/italic/inline-code, bulleted/numbered lists,
 * blockquotes, horizontal rules, and line-broken paragraphs.
 */
export function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${blockKey++}`} className="my-5 border-slate-200" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = renderInline(headingMatch[2]);
      if (level === 1) {
        blocks.push(
          <h1 key={`h1-${blockKey++}`} className="text-xl font-bold text-slate-900 tracking-tight mb-4 pb-2 border-b border-slate-200">
            {headingText}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={`h2-${blockKey++}`} className="text-lg font-bold text-slate-900 mt-5 mb-2">
            {headingText}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 key={`h3-${blockKey++}`} className="text-base font-bold text-slate-900 mt-4 mb-1.5">
            {headingText}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={`h4-${blockKey++}`} className="text-sm font-bold text-slate-800 mt-3 mb-1">
            {headingText}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^[-*]\s+/, '');
        items.push(
          <li key={`li-${items.length}`} className="leading-relaxed">
            {renderInline(itemText)}
          </li>
        );
        i++;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="list-disc pl-6 my-2.5 space-y-1 text-slate-800">
          {items}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, '');
        items.push(
          <li key={`oli-${items.length}`} className="leading-relaxed">
            {renderInline(itemText)}
          </li>
        );
        i++;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="list-decimal pl-6 my-2.5 space-y-1 text-slate-800">
          {items}
        </ol>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bq-${blockKey++}`}
          className="border-l-4 border-slate-300 pl-4 my-3 italic text-slate-600"
        >
          {quoteLines.map((ql, idx) => (
            <React.Fragment key={idx}>
              {renderInline(ql)}
              {idx < quoteLines.length - 1 && <br />}
            </React.Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    // Paragraph (collect consecutive text lines until blank line or block syntax)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (
        !cur ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(cur) ||
        /^(#{1,4})\s+/.test(cur) ||
        /^[-*]\s+/.test(cur) ||
        /^\d+\.\s+/.test(cur) ||
        cur.startsWith('>')
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }

    blocks.push(
      <p key={`p-${blockKey++}`} className="my-3 leading-relaxed text-slate-800">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {renderInline(pl)}
            {idx < paraLines.length - 1 && <br />}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className={`space-y-1 ${className}`}>{blocks}</div>;
}
