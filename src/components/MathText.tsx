import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathTextProps {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  /** When true, also render light markdown (**bold**, *italic*, `code`, bullets, headings). */
  markdown?: boolean;
}

/**
 * Renders text containing LaTeX math: $...$ inline, $$...$$ display,
 * \(...\) inline and \[...\] display. Plain text passes through untouched.
 * Broken delimiters from older data (e.g. "$$25\% \\$" or "$$75\%$") are
 * repaired before rendering so no stray "$" is shown. Also repairs
 * double-escaped delimiters (e.g. "\\(x\\)") that AI models sometimes emit.
 */
export function MathText({ text, className, style, markdown }: MathTextProps) {
  const html = useMemo(() => renderMathHtml(text, markdown), [text, markdown]);
  return <span className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Repairs malformed math delimiters found in old/stored question data and AI replies. */
export function normalizeMathDelimiters(src: string): string {
  if (!src) return src;

  // ```latex / ```math code fences -> display math.
  let s = src;
  if (s.includes('```')) {
    s = s.replace(/```(?:latex|tex|math|katex)[ \t]*\r?\n([\s\S]*?)```/gi, (_m, body: string) => `$$${body.trim()}$$`);
    // A response wrapped entirely in a generic fence (```markdown ... ```).
    const fence = s.trim().match(/^```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n```$/);
    if (fence) s = fence[1];
  }

  if (!s.includes('$') && !s.includes('\\(') && !s.includes('\\[')) return s;

  // "$$ ... \\ $$" -> "$$ ... $$" (stray LaTeX newline right before closing "$$")
  if (/^\s*\$\$[\s\S]*\\\\\s*\$\$\s*$/.test(s)) {
    const inner = s.trim().slice(2, -2).replace(/\s*\\\\\s*$/, '').trim();
    if (!inner.includes('$')) return '$$' + inner + '$$';
  }

  // String ends with broken closing "\\$" (two backslashes + dollar)
  if (/\\\\\$$/.test(s)) {
    const body = s.replace(/\s*\\\\\$\s*$/, '').trim();
    let inner: string | null = null;
    if (body.startsWith('$$')) inner = body.slice(2).trim();
    else if (body.startsWith('$')) inner = body.slice(1).trim();
    if (inner !== null && !inner.includes('$')) return '$' + inner + '$';
  }

  // "$$ ... $" with a single closing dollar (should be "$ ... $")
  const m = s.match(/^\s*\$\$([^$]+?)\$\s*$/);
  if (m && !m[0].trim().endsWith('$$')) {
    return '$' + m[1].trim() + '$';
  }

  return s;
}

/** Escapes plain text and applies light markdown formatting when asked. */
function formatPlain(text: string, markdown?: boolean): string {
  let html = escapeHtml(text);
  if (markdown) {
    html = html
      .replace(/^#{1,4}\s*(.+)$/gm, '<strong>$1</strong>')
      .replace(/^(\s*)[-*]\s+/gm, '$1• ')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/`([^`]+)`/g, '<code style="font-family:ui-monospace,monospace;font-size:0.9em;padding:1px 4px;border-radius:4px;background:rgba(127,127,127,0.16)">$1</code>');
  }
  return html.replace(/\n/g, '<br/>');
}

function renderToken(tok: string): string {
  // Escaped currency dollar.
  if (tok === '\\$') return '$';

  let tex = tok;
  let display = false;
  const doubleEscaped = tok.startsWith('\\\\(') || tok.startsWith('\\\\[');
  if (tok.startsWith('$$')) {
    tex = tok.slice(2, -2);
    display = true;
  } else if (tok.startsWith('\\\\[')) {
    tex = tok.slice(3, -3);
    display = true;
  } else if (tok.startsWith('\\[')) {
    tex = tok.slice(2, -2);
    display = true;
  } else if (tok.startsWith('\\\\(')) {
    tex = tok.slice(3, -3);
  } else if (tok.startsWith('$')) {
    tex = tok.slice(1, -1);
  } else if (tok.startsWith('\\(')) {
    tex = tok.slice(2, -2);
  }
  if (doubleEscaped) {
    // Fix any remaining double-escaped LaTeX commands inside the formula.
    tex = tex.replace(/\\\\/g, '\\');
  }
  try {
    return katex.renderToString(tex.trim(), {
      displayMode: display,
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    // Render again with throwOnError so the user sees a visible KaTeX error
    // instead of raw TeX, then fall back to escaped source.
    try {
      return katex.renderToString(tex.trim(), {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
        errorColor: '#d33',
      });
    } catch {
      return escapeHtml(tok);
    }
  }
}

/**
 * Renders text containing LaTeX to an HTML string (used by MathText and by
 * generated animation HTML). Plain text is escaped.
 */
export function renderMathHtml(src: string, markdown?: boolean): string {
  if (!src) return '';
  const normalized = normalizeMathDelimiters(src);
  // Tokens: escaped "\$", $$...$$, \[...\], $...$ (newlines allowed), \(...\),
  // plus double-escaped "\\(...\\)" / "\\[...\\]" emitted by some AI models.
  const pattern = new RegExp(
    String.raw`(\\\$|\$\$[\s\S]+?\$\$|\\\\\[[\s\S]+?\\\\\]|\\\[[\s\S]+?\\\]|\\\\\([\s\S]+?\\\\\)|\\\([\s\S]+?\\\)|\$[^$]+?\$)`,
    'g'
  );
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = pattern.exec(normalized)) !== null) {
    if (m.index > last) {
      out += formatPlain(normalized.slice(last, m.index), markdown);
    }
    const tok = m[0];
    out += renderToken(tok);
    last = m.index + tok.length;
  }
  if (last < normalized.length) {
    out += formatPlain(normalized.slice(last), markdown);
  }
  return out;
}
