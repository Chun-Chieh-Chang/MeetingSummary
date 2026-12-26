import React from 'react';

interface MarkdownRendererProps {
  content: string;
}

const SAFE_URL_RE = /^https?:\/\//i;

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: `code`, **bold**, *italic*, [label](url)
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\(([^)\s]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{renderInline(token.slice(2, -2), `${key}-b`)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{renderInline(token.slice(1, -1), `${key}-i`)}</em>);
    } else if (token.startsWith('[')) {
      const closeBracket = token.indexOf('](');
      const label = token.slice(1, closeBracket);
      const href = match[2] ?? '';
      if (SAFE_URL_RE.test(href)) {
        nodes.push(
          <a key={key} href={href} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function isTableDivider(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Pure React XSS-safe Markdown renderer (zero dangerouslySetInnerHTML).
 * Supports headings, GFM tables, lists, blockquotes, horizontal rules, code blocks, and inline formatting.
 */
export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      const startIdx = i;
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      elements.push(
        <pre key={`pre-${startIdx}`} className="markdown-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="markdown-hr" />);
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `h-${i}`;
      if (level === 1) elements.push(<h1 key={key}>{renderInline(text, key)}</h1>);
      else if (level === 2) elements.push(<h2 key={key}>{renderInline(text, key)}</h2>);
      else if (level === 3) elements.push(<h3 key={key}>{renderInline(text, key)}</h3>);
      else elements.push(<h4 key={key}>{renderInline(text, key)}</h4>);
      i += 1;
      continue;
    }

    // GFM Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const startIdx = i;
      const headers = splitTableRow(trimmed);
      i += 2; // skip header and divider
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div key={`tbl-${startIdx}`} className="markdown-table-wrapper">
          <table>
            <thead>
              <tr>
                {headers.map((header, colIdx) => (
                  <th key={`th-${startIdx}-${colIdx}`}>
                    {renderInline(header, `th-${startIdx}-${colIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr key={`tr-${startIdx}-${rowIdx}`}>
                  {headers.map((_, colIdx) => (
                    <td key={`td-${startIdx}-${rowIdx}-${colIdx}`}>
                      {renderInline(row[colIdx] ?? '', `td-${startIdx}-${rowIdx}-${colIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const startIdx = i;
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote key={`bq-${startIdx}`} className="markdown-blockquote">
          {renderInline(quoteLines.join(' '), `bq-${startIdx}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const startIdx = i;
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`ul-${startIdx}`}>
          {items.map((item, idx) => (
            <li key={`li-${startIdx}-${idx}`}>{renderInline(item, `li-${startIdx}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const startIdx = i;
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`ol-${startIdx}`}>
          {items.map((item, idx) => (
            <li key={`oli-${startIdx}-${idx}`}>{renderInline(item, `oli-${startIdx}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive plain text lines)
    const startIdx = i;
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|```|[-*+]\s+|\d+\.\s+|>|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    elements.push(
      <p key={`p-${startIdx}`} className="markdown-p">
        {renderInline(paraLines.join('\n'), `p-${startIdx}`)}
      </p>
    );
  }

  return <div className="markdown-rendered">{elements}</div>;
};
