import { motion } from 'motion/react';
import type { GatModule, QuestionType, QuizAttempt } from '../types/gat';
import { TYPE_LABELS } from '../utils/quizGenerator';

import { computeModuleAnalytics, type ModuleAnalytics } from '../utils/stats';
import { MaterialIcon } from './common/MaterialIcon';

interface ModuleDetailProps {
  module: GatModule;
  analytics: ModuleAnalytics;
  timedMode: boolean;
  onBack: () => void;
  onStart: (typeFilter?: QuestionType) => void;
  onLesson?: (moduleId: string, lessonId: string) => void;
  onDiagnostic?: (moduleId: string) => void;
}

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div
      className="card"
      style={{ padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 2 }}
    >
      <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--md-sys-color-on-surface-variant)' }}>
        {label}
      </span>
      <strong style={{ fontSize: '1.3rem' }}>{value}</strong>
      {sub && <span style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>{sub}</span>}
    </div>
  );
}

export function ModuleDetail({ module: mod, analytics: a, timedMode, onBack, onStart, onLesson, onDiagnostic }: ModuleDetailProps) {
  const displayTitle = mod.nickname ? `${mod.nickname} (${mod.title})` : mod.title;
  const typeAcc = a.byType.filter((t) => t.answered > 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
    >
      <button className="btn btn-ghost" onClick={onBack} style={{ alignSelf: 'flex-start' }}>
        <MaterialIcon name="arrow_back" size={16} /> All Modules
      </button>

      {/* Cover */}
      <div className="card" style={{ padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span className="chip">Module {mod.number}</span>
          {mod.score && <span className="chip chip-primary">Score {mod.score}</span>}
          {mod.flaggedCount ? <span className="chip chip-danger">⚑ {mod.flaggedCount} flagged</span> : null}
          <span className="chip">{mod.questions.length} questions</span>
          <span className="chip">{mod.questions.filter((q) => q.imageUrl).length} diagrams</span>
        </div>
        <div>
          {mod.nickname && (
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--md-sys-color-primary)', marginBottom: 2 }}>
              {mod.nickname}
            </div>
          )}
          <h2 style={{ margin: 0 }}>{mod.title}</h2>
        </div>

        {mod.memoryStory && (
          <div
            className="card"
            style={{
              padding: '14px 16px',
              backgroundColor: 'var(--md-sys-color-primary-container)',
              color: 'var(--md-sys-color-on-primary-container)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <MaterialIcon name="psychology" size={18} />
              <strong>Memory Story</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>
              {mod.memoryStory}
            </p>
            <p style={{ margin: '8px 0 0', fontSize: '0.78rem', opacity: 0.75 }}>
              Read this once before the quiz — each sentence encodes a question and its answer.
            </p>
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn btn-primary" onClick={() => onStart()}>
            <MaterialIcon name="play_arrow" size={15} filled /> Start Full Module
          </button>
          {(['mcq', 'comparison'] as QuestionType[])
            .filter((qt) => mod.questions.some((q) => q.type === qt))
            .map((qt) => (
              <button key={qt} className="btn btn-tonal" onClick={() => onStart(qt)}>
                {TYPE_LABELS[qt]}
              </button>
            ))}
        </div>
        <span style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
          {timedMode ? 'Timed mode: ~1 minute per question' : 'Untimed practice'}
        </span>
      </div>

      {/* Lessons */}
      {mod.lessons && mod.lessons.length > 0 && (
        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
            <h3 style={{ margin: 0 }}>Lessons ({mod.lessons.length})</h3>
            {onDiagnostic && (
              <button className="btn btn-tonal" style={{ fontSize: '0.82rem' }} onClick={() => onDiagnostic(mod.id)}>
                <MaterialIcon name="biotech" size={15} /> Chapter Diagnostic (5/lesson)
              </button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {mod.lessons.map((l) => (
              <button
                key={l.id}
                className="btn"
                style={{ justifyContent: 'flex-start', fontSize: '0.84rem' }}
                onClick={() => onLesson?.(mod.id, l.id)}
              >
                <MaterialIcon name="school" size={15} /> {l.title}
                <span style={{ marginLeft: 'auto', opacity: 0.6 }}>{l.count}Q</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Analytics */}
      <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0 }}>Your Progress</h3>
        <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          <StatTile label="Attempts" value={String(a.attempts)} sub={a.lastAttemptAt ? `Last ${new Date(a.lastAttemptAt).toLocaleDateString()}` : 'Never attempted'} />
          <StatTile label="Questions done" value={String(a.questionsAnswered)} sub={`of ${mod.questions.length}`} />
          <StatTile label="Accuracy" value={a.accuracy != null ? `${a.accuracy}%` : '—'} sub={a.bestAccuracy != null ? `Best ${a.bestAccuracy}%` : undefined} />
          <StatTile label="Unseen" value={String(a.unseenCount)} sub="questions never answered" />
        </div>
        {typeAcc.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: '0.85rem' }}>Accuracy by section</strong>
            {typeAcc.map((t) => (
              <div key={t.type} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 170, fontSize: '0.82rem', flexShrink: 0 }}>{TYPE_LABELS[t.type]}</span>
                <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--md-sys-color-surface-container-highest)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${t.accuracy ?? 0}%`,
                      height: '100%',
                      borderRadius: 4,
                      background: (t.accuracy ?? 0) >= 85 ? 'var(--md-sys-color-success)' : (t.accuracy ?? 0) >= 70 ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-error)',
                    }}
                  />
                </div>
                <span style={{ fontSize: '0.8rem', width: 90, textAlign: 'right' }}>
                  {t.accuracy != null ? `${t.accuracy}%` : '—'} <span style={{ opacity: 0.6 }}>({t.correct}/{t.answered})</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Takeaways */}
      {mod.takeaways.length > 0 && (
        <div className="card" style={{ padding: '16px 18px' }}>
          <h3 style={{ margin: '0 0 10px' }}>Key Takeaways</h3>
          {mod.takeaways.map((t, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <strong style={{ fontSize: '0.88rem' }}>{t.title}</strong>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                {t.text}
              </p>
            </div>
          ))}
        </div>
      )}
    </motion.div>
  );
}

export function moduleDisplayTitle(mod: GatModule): string {
  return mod.nickname ? `${mod.nickname} (${mod.title})` : mod.title;
}

