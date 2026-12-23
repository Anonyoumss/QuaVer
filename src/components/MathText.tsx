import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

/**
 * Renders text containing LaTeX math: $...$ inline, $$...$$ display,
 * \(...\) inline and \[...\] display. Plain text passes through untouched.
 */
export function MathText({ text, className, style }: { text: string; className?: string; style?: React.CSSProperties }) {
  const html = useMemo(() => renderMath(text), [text]);
  return <span className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderMath(src: string): string {
  if (!src) return '';
  // Tokenize: $$...$$, \[...\], $...$, \(...\)
  const pattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\))/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(src)) !== null) {
    out += escapeHtml(src.slice(last, m.index)).replace(/\n/g, '<br/>');
    const tok = m[0];
    let tex = tok;
    let display = false;
    if (tok.startsWith('$$')) { tex = tok.slice(2, -2); display = true; }
    else if (tok.startsWith('\\[')) { tex = tok.slice(2, -2); display = true; }
    else if (tok.startsWith('$')) { tex = tok.slice(1, -1); }
    else if (tok.startsWith('\\(')) { tex = tok.slice(2, -2); }
    try {
      out += katex.renderToString(tex.trim(), {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
      });
    } catch {
      out += escapeHtml(tex);
    }
    last = m.index + tok.length;
  }
  out += escapeHtml(src.slice(last)).replace(/\n/g, '<br/>');
  return out;
}
