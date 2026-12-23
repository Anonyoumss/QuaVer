import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import type { GatModule, Question, QuestionType } from '../types/gat';
import { gatBank } from '../utils/quizGenerator';
import { MaterialIcon } from './common/MaterialIcon';
import { MathText } from './MathText';

const SECTION_ORDER: { key: QuestionType; label: string }[] = [
  { key: 'mcq', label: 'MULTIPLE CHOICE' },
  { key: 'comparison', label: 'QUANTITATIVE COMPARISON' },
];

function ReaderCard({ q }: { q: Question }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const answered = picked !== null;
  const correct = picked === q.correctLabel;

  return (
    <div
      className={`card${q.flagged ? ' reader-flagged' : ''}`}
      style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <span
          style={{
            flex: 'none',
            minWidth: 28,
            height: 24,
            borderRadius: 12,
            background: 'var(--md-sys-color-primary)',
            color: 'var(--md-sys-color-on-primary)',
            fontWeight: 800,
            fontSize: '0.78rem',
            display: 'grid',
            placeItems: 'center',
            padding: '0 6px',
          }}
        >
          {q.number}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="q-prompt" style={{ fontWeight: 600, fontSize: '0.92rem' }}>
            <MathText text={q.promptHtml || q.promptText} />
          </div>
          {q.imageUrl && (
            <img src={q.imageUrl} alt="diagram" style={{ maxWidth: '100%', borderRadius: 8, marginTop: 6, border: '1px solid var(--md-sys-color-outline-variant)', background: '#fff' }} />
          )}
          {q.flagged && (
            <span className="chip chip-danger" style={{ marginTop: 4, fontSize: '0.7rem' }}>
              ⚑ CHECK
            </span>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        {q.choices.map((c) => {
          const isPicked = picked === c.label;
          const isCorrect = c.label === q.correctLabel;
          let bg = 'var(--md-sys-color-surface-container-high)';
          let border = '1px solid var(--md-sys-color-outline-variant)';
          if (answered) {
            if (isCorrect) {
              bg = 'var(--md-sys-color-success-container)';
              border = '1.5px solid var(--md-sys-color-success)';
            } else if (isPicked) {
              bg = 'var(--md-sys-color-error-container)';
              border = '1.5px solid var(--md-sys-color-error)';
            }
          }
          return (
            <button
              key={c.label}
              onClick={() => !answered && setPicked(c.label)}
              disabled={answered}
              style={{
                display: 'flex',
                gap: 6,
                alignItems: 'flex-start',
                textAlign: 'left',
                padding: '7px 9px',
                borderRadius: 10,
                border,
                background: bg,
                color: 'var(--md-sys-color-on-surface)',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: answered ? 'default' : 'pointer',
                opacity: answered && !isCorrect && !isPicked ? 0.55 : 1,
              }}
            >
              <b style={{ flex: 'none' }}>{c.label})</b>
              <span><MathText text={c.text} /></span>
              {answered && isCorrect && <MaterialIcon name="check_circle" size={15} />}
              {answered && isPicked && !isCorrect && <MaterialIcon name="cancel" size={15} />}
            </button>
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 26 }}>
        {!answered && (q.note || q.relationship) && (
          <button className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '3px 8px' }} onClick={() => setShowHint((v) => !v)}>
            <MaterialIcon name="lightbulb" size={13} /> {showHint ? 'Hide hint' : 'Hint'}
          </button>
        )}
        {answered && (
          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: correct ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-error)' }}>
            {correct ? 'Correct' : `Wrong — answer is ${q.correctLabel}`}
          </span>
        )}
        {(answered || showHint) && (q.relationship || q.note) && (
          <span style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)', fontStyle: 'italic' }}>
            {q.relationship ? q.relationship.replace(/^Relationship:\s*/i, '') : ''}
            {q.relationship && q.note ? ' — ' : ''}
            {q.note ?? ''}
          </span>
        )}
      </div>
    </div>
  );
}

function SectionBlock({ mod, type }: { mod: GatModule; type: QuestionType }) {
  const [showKey, setShowKey] = useState(false);
  const questions = mod.questions.filter((q) => q.type === type);
  if (questions.length === 0) return null;


  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          background: 'var(--md-sys-color-primary)',
          color: 'var(--md-sys-color-on-primary)',
          borderRadius: 14,
          padding: '8px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <strong style={{ fontSize: '0.9rem', letterSpacing: '0.04em' }}>{SECTION_ORDER.find((s) => s.key === type)?.label}</strong>
        <span style={{ fontSize: '0.78rem', opacity: 0.85 }}>Questions {questions[0].number} – {questions[questions.length - 1].number}</span>
      </div>

      <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 10 }}>
        {questions.map((q) => <ReaderCard key={q.id} q={q} />)}
      </div>

      <button className="btn btn-ghost" style={{ alignSelf: 'flex-start', fontSize: '0.8rem' }} onClick={() => setShowKey((v) => !v)}>
        <MaterialIcon name={showKey ? 'visibility_off' : 'visibility'} size={14} /> {showKey ? 'Hide answer key' : 'Show answer key'}
      </button>
      {showKey && (
        <div className="card" style={{ padding: '10px 14px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {questions.map((q) => (
            <span key={q.id} className="chip" style={{ fontSize: '0.75rem' }}>
              {q.number}: <strong>{q.correctLabel}</strong>
              {q.flagged ? ' ⚑' : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function PdfReader() {
  const [moduleId, setModuleId] = useState<string>(gatBank.modules[0].id);
  const mod = useMemo(() => gatBank.modules.find((m) => m.id === moduleId) ?? gatBank.modules[0], [moduleId]);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <h2 style={{ margin: 0 }}>Interactive Reader</h2>
        <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
          Tap an answer to check it instantly. Use Hint for clues without revealing the key.
        </p>
      </div>

      <div className="card" style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {gatBank.modules.map((m) => (
            <button
              key={m.id}
              className={`btn ${m.id === moduleId ? 'btn-primary' : ''}`}
              style={{ fontSize: '0.78rem', padding: '5px 10px' }}
              onClick={() => setModuleId(m.id)}
            >
              {m.number}. {m.nickname ?? m.title}
            </button>
          ))}
        </div>
      </div>

      {/* Module cover */}
      <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <span className="chip">Module {mod.number}</span>
          {mod.score && <span className="chip chip-primary">Score {mod.score}</span>}
          {mod.flaggedCount ? <span className="chip chip-danger">⚑ {mod.flaggedCount} flagged</span> : null}
        </div>
        {mod.nickname && <div style={{ fontWeight: 800, color: 'var(--md-sys-color-primary)' }}>{mod.nickname}</div>}
        <h3 style={{ margin: 0 }}>{mod.title}</h3>
        {mod.memoryStory && (
          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.6, color: 'var(--md-sys-color-on-surface-variant)', whiteSpace: 'pre-wrap' }}>
            {mod.memoryStory}
          </p>
        )}
      </div>

      {SECTION_ORDER.map((s) => (
        <SectionBlock key={s.key} mod={mod} type={s.key} />
      ))}
    </motion.div>
  );
}
