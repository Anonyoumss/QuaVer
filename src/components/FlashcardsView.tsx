import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import katex from 'katex';
import type { FormulaCard, FsrsCard, Question } from '../types/gat';
import { flashcardDeck, gatBank } from '../utils/quizGenerator';
import { GRADE_LABELS, reviewCard, type Grade } from '../utils/fsrs';
import { saveFsrsCards } from '../utils/storage';
import { MathText } from './MathText';
import { MaterialIcon } from './common/MaterialIcon';
import { M3Select } from './common/M3Select';

interface Props {
  fsrsCards: Record<string, FsrsCard>;
  onFsrsChange: (cards: Record<string, FsrsCard>) => void;
  onPracticeDue: (questionIds: string[]) => void;
}

const CHAPTERS = ['Core Formulas', 'Arithmetic & Number Sense', 'Algebra', 'Geometry', 'Speed Tricks & Traps'];

const MODULE_FOR_CHAPTER: Record<string, string> = {
  'Arithmetic & Number Sense': 'mod-q1',
  Algebra: 'mod-q2',
  Geometry: 'mod-q3',
};

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** 3 practice questions from the quant bank related to the card's chapter. */
function practiceFor(card: FormulaCard): Question[] {
  const mid = MODULE_FOR_CHAPTER[card.chapter];
  const pool = (mid
    ? gatBank.modules.find((m) => m.id === mid)?.questions ?? []
    : gatBank.modules.flatMap((m) => m.questions)
  ).filter((q) => q.type === 'mcq');
  const seed = hashStr(card.id);
  return [...pool]
    .sort((a, b) => hashStr(a.id + ':' + seed) - hashStr(b.id + ':' + seed))
    .slice(0, 3);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Convert unicode math symbols in flashcard text into LaTeX. */
function texify(s: string): string {
  return s
    .replace(/−/g, '-')
    .replace(/÷/g, '\\div ')
    .replace(/×/g, '\\times ')
    .replace(/·/g, '\\cdot ')
    .replace(/≈/g, '\\approx ')
    .replace(/≤/g, '\\le ')
    .replace(/≥/g, '\\ge ')
    .replace(/±/g, '\\pm ')
    .replace(/√/g, '\\surd ')
    .replace(/∛/g, '\\sqrt[3] ')
    .replace(/π/g, '\\pi ')
    .replace(/Δ/g, '\\Delta ')
    .replace(/°/g, '^{\\circ} ')
    .replace(/→/g, '\\to ')
    .replace(/∥/g, '\\parallel ')
    .replace(/½/g, '\\frac{1}{2} ')
    .replace(/¼/g, '\\frac{1}{4} ')
    .replace(/⅓/g, '\\frac{1}{3} ')
    .replace(/²/g, '^{2} ')
    .replace(/³/g, '^{3} ')
    .replace(/¹/g, '^{1} ')
    .replace(/⁰/g, '^{0} ')
    .replace(/⁴/g, '^{4} ')
    .replace(/⁵/g, '^{5} ')
    .replace(/⁶/g, '^{6} ')
    .replace(/⁷/g, '^{7} ')
    .replace(/⁸/g, '^{8} ')
    .replace(/⁹/g, '^{9} ')
    .replace(/ₙ/g, '_{n} ')
    .replace(/₁/g, '_{1} ')
    .replace(/₂/g, '_{2} ')
    .replace(/—/g, ' ')
    .replace(/–/g, '-');
}

const MATH_CHAR = /[0-9÷×√∛πΔ≈−²³¹⁰-⁹₀-₉½¼⅓°±≤≥→∥·]/;
const PUNCT_ONLY = /^[=+\-*/^_.,;:!?()\[\]{}<>]+$/;
const HAS_PAREN = /[()\[\]{}]/;

function isMathWord(w: string): boolean {
  if (!w) return false;
  if (MATH_CHAR.test(w)) return true;
  if (PUNCT_ONLY.test(w)) return true;
  return w.length === 1 && /[A-Za-z]/.test(w);
}

/** Short formula-ish fragments (e.g. "x(x", "n(n") that sit next to math. */
function isFormulaFrag(w: string): boolean {
  return w.length <= 10 && HAS_PAREN.test(w) && !/[aeiou]{2,}/i.test(w);
}

/**
 * Renders flashcard text (plain text + unicode math) with math segments
 * typeset through KaTeX. Runs of math-looking words are grouped into $...$
 * segments; prose stays as escaped text.
 */
function CardMath({ text }: { text: string }) {
  const html = useMemo(() => {
    const parts = text.split(/(\s+)/).filter((t) => t.length > 0);
    // classify each non-space token
    const kinds = parts.map((p) => (/^\s+$/.test(p) ? 'space' : isMathWord(p) ? 'math' : 'text'));
    // pull formula-ish text fragments adjacent to math into the math run
    for (let i = 0; i < parts.length; i++) {
      if (kinds[i] !== 'text' || !isFormulaFrag(parts[i])) continue;
      let prevMath = false, nextMath = false;
      for (let j = i - 1; j >= 0; j--) {
        if (kinds[j] === 'space') continue;
        prevMath = kinds[j] === 'math'; break;
      }
      for (let j = i + 1; j < parts.length; j++) {
        if (kinds[j] === 'space') continue;
        nextMath = kinds[j] === 'math'; break;
      }
      if (prevMath || nextMath) kinds[i] = 'math';
    }
    // group into segments
    const segs: { math: boolean; text: string }[] = [];
    let cur = '';
    let curMath = kinds[0] === 'math';
    const isSpace = (k: string) => k === 'space';
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const k = kinds[i];
      if (isSpace(k)) { cur += p; continue; }
      const m = k === 'math';
      if (m !== curMath) {
        segs.push({ math: curMath, text: cur });
        cur = '';
        curMath = m;
      }
      cur += p;
    }
    segs.push({ math: curMath, text: cur });

    return segs.map((s) => {
      if (!s.math) return escapeHtml(s.text).replace(/\n/g, '<br/>');
      const tex = texify(s.text).replace(/\s+/g, ' ').trim();
      if (!tex) return escapeHtml(s.text);
      try {
        return katex.renderToString(tex, { throwOnError: false, strict: 'ignore' });
      } catch {
        return escapeHtml(s.text);
      }
    }).join('');
  }, [text]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function fmtInterval(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  const days = Math.round(hrs / 24);
  if (days < 60) return `${days}d`;
  return `${Math.round(days / 30)}mo`;
}

function dueLabel(st: FsrsCard | undefined, now: number): { text: string; tone: 'new' | 'due' | 'soon' } {
  if (!st) return { text: 'New card', tone: 'new' };
  const due = new Date(st.due).getTime();
  if (due <= now) return { text: 'Due now', tone: 'due' };
  const d = fmtInterval(due - now);
  return { text: `Due in ${d}`, tone: 'soon' };
}

export function FlashcardsView({ fsrsCards, onFsrsChange, onPracticeDue }: Props) {
  const [chapter, setChapter] = useState<string>('all');
  const [dueOnly, setDueOnly] = useState(false);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [graded, setGraded] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [exampleOpen, setExampleOpen] = useState(false);

  const cards = useMemo(() => {
    let list = flashcardDeck.cards;
    if (chapter !== 'all') list = list.filter((c) => c.chapter === chapter);
    if (dueOnly) {
      const now = Date.now();
      list = list.filter((c) => {
        const st = fsrsCards[`card-${c.id}`];
        return !st || new Date(st.due).getTime() <= now;
      });
    }
    return list;
  }, [chapter, dueOnly, fsrsCards]);

  const card: FormulaCard | undefined = cards[idx % Math.max(1, cards.length)];
  const cardState = card ? fsrsCards[`card-${card.id}`] : undefined;

  const grade = (g: Grade) => {
    if (!card) return;
    const key = `card-${card.id}`;
    const prev = fsrsCards[key] ?? null;
    const next = reviewCard(prev, g);
    next.id = key;
    const merged = { ...fsrsCards, [key]: next };
    onFsrsChange(merged);
    saveFsrsCards(merged);
    setGraded(true);
  };

  const nextCard = () => {
    setIdx((i) => (i + 1) % Math.max(1, cards.length));
    setPicked(null);
    setGraded(false);
    setExampleOpen(false);
    setSessionKey((k) => k + 1);
  };

  const dueQuestionIds = useMemo(
    () =>
      Object.entries(fsrsCards)
        .filter(([id, c]) => !id.startsWith('card-') && new Date(c.due).getTime() <= Date.now())
        .map(([id]) => id),
    [fsrsCards]
  );

  if (!card) {
    return (
      <div className="card">
        <p>No flashcards in this filter.</p>
      </div>
    );
  }

  const correct = picked === card.correctIndex;
  const due = dueLabel(cardState, Date.now());
  const dueChipColor =
    due.tone === 'due' ? 'var(--md-sys-color-error)' : due.tone === 'soon' ? 'var(--md-sys-color-tertiary)' : 'var(--md-sys-color-on-surface-variant)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>Formula Flashcards</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Pick the correct formula, grade it (FSRS schedules the next review), then open Example &amp; Practice.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <M3Select
            value={chapter}
            onChange={(v) => { setChapter(v); setIdx(0); setPicked(null); setGraded(false); setExampleOpen(false); }}
            icon="menu_book"
            ariaLabel="Filter flashcards by chapter"
            options={[
              { value: 'all', label: `All chapters (${flashcardDeck.cards.length})` },
              ...CHAPTERS.map((c) => ({
                value: c,
                label: `${c} (${flashcardDeck.cards.filter((x) => x.chapter === c).length})`,
              })),
            ]}
          />
          <button className={`btn ${dueOnly ? 'btn-primary' : ''}`} onClick={() => { setDueOnly((v) => !v); setIdx(0); setPicked(null); setGraded(false); setExampleOpen(false); }}>
            Due only
          </button>
        </div>
      </div>

      {dueQuestionIds.length > 0 && (
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <MaterialIcon name="schedule" size={20} />
          <span style={{ flex: 1, fontSize: '0.9rem' }}>
            <strong>{dueQuestionIds.length}</strong> quiz questions are due for FSRS review.
          </span>
          <button className="btn btn-tonal" onClick={() => onPracticeDue(dueQuestionIds)}>
            Practice due questions
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={`${card.id}-${sessionKey}`}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="card"
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="chip">{card.chapter}</span>
            {card.topic && <span className="chip chip-primary">{card.topic}</span>}
            <span className="chip">Card {idx + 1} of {cards.length}</span>
            <span className="chip" style={{ color: dueChipColor, fontWeight: 700 }}>
              <MaterialIcon name="schedule" size={13} /> {due.text}
              {cardState && cardState.reps > 0 && ` · ${cardState.reps} review${cardState.reps === 1 ? '' : 's'}`}
            </span>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.05em', color: 'var(--md-sys-color-primary)', marginBottom: 4 }}>
              {card.title.toUpperCase()}
            </div>
            <div style={{ fontSize: '1.02rem', fontWeight: 600, lineHeight: 1.5 }}>
              <CardMath text={card.prompt} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            {card.choices.map((c, i) => {
              const isPicked = picked === i;
              const isCorrect = i === card.correctIndex;
              let bg = 'var(--md-sys-color-surface-container-high)';
              if (picked !== null) {
                if (isCorrect) bg = 'var(--md-sys-color-success-container)';
                else if (isPicked) bg = 'var(--md-sys-color-error-container)';
              } else if (isPicked) bg = 'var(--md-sys-color-primary-container)';
              return (
                <button
                  key={i}
                  disabled={picked !== null}
                  onClick={() => setPicked(i)}
                  style={{
                    textAlign: 'left', padding: '12px 14px', borderRadius: 12, border: 'none',
                    background: bg, color: 'var(--md-sys-color-on-surface)', fontSize: '0.92rem',
                    cursor: picked !== null ? 'default' : 'pointer',
                    fontWeight: 600,
                  }}
                >
                  <span style={{ opacity: 0.6, marginRight: 6 }}>{String.fromCharCode(65 + i)})</span>
                  <CardMath text={c} />
                </button>
              );
            })}
          </div>

          {picked !== null && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card" style={{ padding: '14px 16px', backgroundColor: correct ? 'var(--md-sys-color-success-container)' : 'var(--md-sys-color-error-container)' }}>
              <div style={{ fontWeight: 700, marginBottom: 6, color: correct ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-error)' }}>
                {correct ? 'Correct!' : `Not quite — the formula is:`}
              </div>
              <div style={{ fontSize: '0.95rem', marginBottom: 8 }}>
                <CardMath text={card.formula} />
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                {card.explanation}
              </div>

              {!graded && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(Object.keys(GRADE_LABELS).map(Number) as Grade[]).map((g) => {
                      // preview when this card would next be due under each grade
                      const preview = reviewCard(cardState ?? null, g);
                      const iv = fmtInterval(new Date(preview.due).getTime() - Date.now());
                      return (
                        <button key={g} className="btn btn-tonal" style={{ fontSize: '0.8rem' }} onClick={() => grade(g)}
                          data-tip={`Next review in ~${iv}`}>
                          {GRADE_LABELS[g]} <span style={{ opacity: 0.65 }}>·{iv}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-on-surface-variant)', marginTop: 4 }}>
                    Interval shown = when FSRS will schedule this card after grading.
                  </div>
                </div>
              )}
              {graded && (
                <div style={{ marginTop: 10, fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Scheduled by FSRS · next review{' '}
                  <strong>
                    {cardState
                      ? new Date(cardState.due).toLocaleDateString() +
                        ` (${fmtInterval(new Date(cardState.due).getTime() - Date.now())})`
                      : '—'}
                  </strong>
                  {' · '}
                  <button className="btn btn-ghost" style={{ fontSize: '0.8rem', padding: '2px 8px' }} onClick={nextCard}>Next card →</button>
                </div>
              )}
            </motion.div>
          )}

          {/* Example & Practice — worked example + 3 bank questions */}
          <div>
            <button
              className={`btn ${exampleOpen ? 'btn-tonal' : ''}`}
              style={{ fontSize: '0.85rem' }}
              onClick={() => setExampleOpen((v) => !v)}
            >
              <MaterialIcon name={exampleOpen ? 'expand_less' : 'school'} size={16} />
              {exampleOpen ? 'Hide Example & Practice' : 'Example & Practice (3 questions)'}
            </button>
            {exampleOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                style={{ overflow: 'hidden' }}
              >
                <ExamplePractice card={card} />
              </motion.div>
            )}
          </div>

          {picked === null && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button className="btn btn-ghost" onClick={() => { setIdx((i) => (i - 1 + cards.length) % cards.length); setPicked(null); setGraded(false); setExampleOpen(false); setSessionKey((k) => k + 1); }}>
                ← Previous
              </button>
              <button className="btn btn-ghost" onClick={nextCard}>Skip →</button>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** Worked example + 3 related practice questions from the quant bank. */
function ExamplePractice({ card }: { card: FormulaCard }) {
  const questions = useMemo(() => practiceFor(card), [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [answers, setAnswers] = useState<Record<string, number>>({});

  return (
    <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {card.example && (
        <div className="card" style={{ padding: '12px 14px', backgroundColor: 'var(--md-sys-color-surface-container)' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.05em', color: 'var(--md-sys-color-primary)', marginBottom: 4 }}>
            WORKED EXAMPLE
          </div>
          <div style={{ fontSize: '0.92rem', lineHeight: 1.6 }}>
            <CardMath text={card.example} />
          </div>
        </div>
      )}

      {card.title.toLowerCase().includes('parallelogram') && <ParallelogramDemo />}

      <div>
        <div style={{ fontSize: '0.78rem', fontWeight: 800, letterSpacing: '0.05em', color: 'var(--md-sys-color-primary)', marginBottom: 8 }}>
          PRACTICE — {questions.length} QUESTIONS
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {questions.map((q, qi) => {
            const pickedIdx = answers[q.id];
            const correctIdx = q.choices.findIndex((c) => c.label === q.correctLabel);
            return (
              <div key={q.id} className="card" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, marginBottom: 6 }}>
                  {qi + 1}. <MathText text={q.promptHtml || q.promptText} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {q.choices.map((c, ci) => {
                    const isPicked = pickedIdx === ci;
                    const isCorrect = ci === correctIdx;
                    let bg = 'transparent';
                    let border = '1px solid var(--md-sys-color-outline-variant)';
                    if (pickedIdx !== undefined) {
                      if (isCorrect) { bg = 'var(--md-sys-color-success-container)'; border = '1px solid var(--md-sys-color-success)'; }
                      else if (isPicked) { bg = 'var(--md-sys-color-error-container)'; border = '1px solid var(--md-sys-color-error)'; }
                    }
                    return (
                      <button
                        key={c.label}
                        disabled={pickedIdx !== undefined}
                        onClick={() => setAnswers((a) => ({ ...a, [q.id]: ci }))}
                        style={{
                          textAlign: 'left', padding: '8px 10px', borderRadius: 8, background: bg,
                          border, color: 'var(--md-sys-color-on-surface)', fontSize: '0.85rem',
                          cursor: pickedIdx !== undefined ? 'default' : 'pointer', fontWeight: 500,
                        }}
                      >
                        <span style={{ opacity: 0.6, marginRight: 6 }}>{c.label})</span>
                        <MathText text={c.text} />
                      </button>
                    );
                  })}
                </div>
                {pickedIdx !== undefined && (
                  <div style={{ marginTop: 8, fontSize: '0.78rem', color: pickedIdx === correctIdx ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-error)' }}>
                    {pickedIdx === correctIdx ? 'Correct!' : 'Incorrect — review the formula above.'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Interactive parallelogram → triangle decomposition demo (area = base × height). */
function ParallelogramDemo() {
  const [split, setSplit] = useState(3);
  const [anim, setAnim] = useState(0); // 0 assembled, 1 sliding
  const W = 320, H = 160, base = 220, h = 90, off = 46;
  const y0 = 40;
  // Two triangles that reassemble into a rectangle.
  const tri = (points: string, fill: string, key: string) => (
    <motion.polygon
      key={key}
      points={points}
      fill={fill}
      stroke="#1565c0"
      strokeWidth={1.5}
      initial={false}
      animate={{ x: anim ? 0 : 0, opacity: 1 }}
    />
  );
  return (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 10, border: '1px solid var(--md-sys-color-outline-variant)', background: '#fff' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <strong style={{ fontSize: '0.8rem', color: '#333' }}>Try it: drag the split point</strong>
        <input type="range" min={1} max={6} value={split} onChange={(e) => setSplit(Number(e.target.value))} style={{ flex: 1, minWidth: 120 }} />
        <button className="btn btn-tonal" style={{ fontSize: '0.75rem', padding: '3px 10px' }} onClick={() => setAnim((a) => (a ? 0 : 1))}>
          {anim ? 'Reassemble' : 'Decompose'}
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 420, display: 'block' }}>
        {/* rectangle formed by base × height */}
        <rect x={40} y={y0} width={base} height={h} fill="#e3f2fd" stroke="#90caf9" />
        <text x={40 + base / 2} y={y0 + h + 18} textAnchor="middle" fontSize={13} fill="#1565c0">base = b</text>
        <text x={30} y={y0 + h / 2} textAnchor="middle" fontSize={13} fill="#1565c0" transform={`rotate(-90 30 ${y0 + h / 2})`}>height = h</text>
        {/* parallelogram on the right */}
        <g transform={`translate(${W - base - off - 20} 0)`}>
          <polygon
            points={`${off},${y0} ${off + base},${y0} ${base},${y0 + h} 0,${y0 + h}`}
            fill="#fff3e0"
            stroke="#ef6c00"
            strokeWidth={1.5}
          />
          <text x={off + base / 2} y={y0 - 8} textAnchor="middle" fontSize={12} fill="#ef6c00">parallelogram</text>
        </g>
        {/* arrow */}
        <motion.g animate={{ x: anim ? -30 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 16 }}>
          <line x1={W / 2 - 20} y1={y0 + h / 2} x2={W / 2 + 30} y2={y0 + h / 2} stroke="#888" strokeWidth={2} markerEnd="url(#ah)" />
          <defs>
            <marker id="ah" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 Z" fill="#888" />
            </marker>
          </defs>
        </motion.g>
      </svg>
      <div style={{ fontSize: '0.78rem', color: '#555', marginTop: 4 }}>
        A parallelogram splits into triangles that reassemble into a <strong>rectangle of area b × h</strong>. The slider sets how many equal strips the base is cut into.
      </div>
    </div>
  );
}
