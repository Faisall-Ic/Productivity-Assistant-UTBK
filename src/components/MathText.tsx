import React, { useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMarkdownWithKatex(input: string): string {
  if (!input) return '';

  // Split by $$...$$ (display) and $...$ (inline) math tokens first
  const tokens: Array<{ type: 'text' | 'display' | 'inline'; content: string }> = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$(?!\s)([^$\n]+?)(?<!\s)\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', content: input.slice(lastIndex, match.index) });
    }
    const full = match[0];
    if (full.startsWith('$$') && full.endsWith('$$')) {
      tokens.push({ type: 'display', content: full.slice(2, -2).trim() });
    } else {
      tokens.push({ type: 'inline', content: full.slice(1, -1).trim() });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < input.length) {
    tokens.push({ type: 'text', content: input.slice(lastIndex) });
  }

  return tokens
    .map((tok) => {
      if (tok.type === 'display' || tok.type === 'inline') {
        try {
          return katex.renderToString(tok.content, {
            displayMode: tok.type === 'display',
            throwOnError: false,
            strict: false,
          });
        } catch {
          return escapeHtml(tok.content);
        }
      }
      // Escape HTML first, then allow minimal safe formatting (**bold**, `code`, line breaks)
      return escapeHtml(tok.content)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code style="font-family:var(--font-mono);background:var(--fill-2);padding:1px 5px;border-radius:5px;font-size:0.9em">$1</code>')
        .replace(/\n/g, '<br />');
    })
    .join('');
}

export const MathText: React.FC<MathTextProps> = ({ text, className = '' }) => {
  const html = useMemo(() => renderMarkdownWithKatex(text), [text]);
  return (
    <div
      className={`leading-relaxed break-words ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
