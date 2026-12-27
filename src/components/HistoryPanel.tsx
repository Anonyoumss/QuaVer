import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { MistakeRecord, PausedQuizState, QuizAttempt } from '../types/gat';
import { questionsById, TYPE_LABELS } from '../utils/quizGenerator';
import { MaterialIcon } from './common/MaterialIcon';
import { M3Select } from './common/M3Select';

interface HistoryPanelProps {
  attempts: QuizAttempt[];
  mistakes: Record<string, MistakeRecord>;
  pausedList?: PausedQuizState[];
  onRetake: (attempt: QuizAttempt) => void;
  onResumePaused?: (p: PausedQuizState) => void;
  onDiscardPaused?: (sessionId: string) => void;
  onDeleteAttempt?: (attemptId: string) => void;
}

type KindFilter = 'all' | QuizAttempt['kind'] | 'paused';

const KIND_LABELS: Record<QuizAttempt['kind'], string> = {
  module: 'Module',
  module_type: 'Module (by type)',
  part22: '22-Q Section',
  mock44: 'Mock Test',
  lesson: 'Lesson',
  diagnostic: 'Diagnostic',
  mistakes: 'Mistake Review',
  review: 'FSRS / Review',
  free_practice: 'Free Practice',
};

export function HistoryPanel({ attempts, mistakes, pausedList = [], onRetake, onResumePaused, onDiscardPaused, onDeleteAttempt }: HistoryPanelProps) {
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const showPaused = kindFilter === 'all' || kindFilter === 'paused';
  const filtered = useMemo(
    () => attempts.filter((a) => kindFilter === 'all' || a.kind === kindFilter),
    [attempts, kindFilter]
  );

  const stats = useMemo(() => {
    const totalQ = filtered.reduce((s, a) => s + a.totalQuestions, 0);
    const totalC = filtered.reduce((s, a) => s + a.correctCount, 0);
    return {
      count: filtered.length,
      avg: totalQ > 0 ? Math.round((totalC / totalQ) * 100) : 0,
      best: filtered.length ? Math.max(...filtered.map((a) => a.accuracy)) : 0,
    };
  }, [filtered]);

  const formatDuration = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${s}s`;
  };

  const kindOptions = useMemo(() => {
    const kinds = Array.from(new Set(attempts.map((a) => a.kind)));
    const opts = [
      { value: 'all', label: 'All Types' },
      ...(pausedList.length > 0 ? [{ value: 'paused', label: `Paused Tests (${pausedList.length})` }] : []),
      ...kinds.map((k) => ({ value: k, label: KIND_LABELS[k] ?? k })),
    ];
    return opts;
  }, [attempts, pausedList.length]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>Previous Tests</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Every completed session is stored locally. Expand any test to review answers, retake it, or delete it. Paused tests can be resumed here.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <M3Select
            value={kindFilter}
            onChange={(v) => setKindFilter(v as KindFilter)}
            options={kindOptions}
            icon="filter_list"
            ariaLabel="Filter by test type"
          />
          <span className="chip">{stats.count} tests</span>
          <span className="chip">Avg {stats.avg}%</span>
          <span className="chip">Best {stats.best}%</span>
        </div>
      </div>

      {showPaused && pausedList.length > 0 && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <MaterialIcon name="pause_circle" size={20} /> Paused Tests ({pausedList.length})
          </h3>
          {pausedList.map((p) => (
            <div
              key={p.session.id}
              style={{
                display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
                gap: 10, padding: '10px 14px', borderRadius: 14,
                backgroundColor: 'var(--md-sys-color-secondary-container)',
                color: 'var(--md-sys-color-on-secondary-container)',
              }}
            >
              <div>
                <strong>{p.session.title}</strong>
                <div style={{ fontSize: '0.82rem' }}>
                  Paused {new Date(p.pausedAt).toLocaleString()} · Question {p.currentIdx + 1} of{' '}
                  {p.session.questions.length} · {Object.keys(p.answers).length} answered
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" onClick={() => onResumePaused?.(p)}>
                  <MaterialIcon name="play_arrow" size={13} filled /> Resume
                </button>
                <button className="btn" onClick={() => onDiscardPaused?.(p.session.id)}>
                  Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {filtered.length === 0 && !(showPaused && pausedList.length > 0) ? (
        <div className="card">
          <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
            No completed tests match this filter yet.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((att) => {
            const expanded = expandedId === att.id;
            const reviewItems = Object.entries(att.answers ?? {})
              .map(([qid, chosen]) => ({ q: questionsById[qid], chosen }))
              .filter((x) => x.q);
            return (
              <div key={att.id} className="card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <strong>{att.title}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)', marginTop: 2 }}>
                      {KIND_LABELS[att.kind]} · {new Date(att.completedAt).toLocaleString()} · {formatDuration(att.durationSeconds)}
                      {att.timed ? ' · Timed' : ' · Untimed'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className="chip">
                      <MaterialIcon name="task_alt" size={13} /> {att.correctCount}/{att.totalQuestions} ({att.accuracy}%)
                    </span>
                    <button className="btn" onClick={() => setExpandedId(expanded ? null : att.id)}>
                      {expanded ? 'Hide Review' : 'Review'}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={() => onRetake(att)}
                    >
                      <MaterialIcon name="play_arrow" size={13} filled /> Retake
                    </button>
                    {confirmDelete === att.id ? (
                      <>
                        <button
                          className="btn"
                          style={{ color: 'var(--md-sys-color-error)' }}
                          onClick={() => { onDeleteAttempt?.(att.id); setConfirmDelete(null); }}
                        >
                          Confirm delete
                        </button>
                        <button className="btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
                      </>
                    ) : (
                      <button
                        className="btn btn-ghost"
                        aria-label={`Delete ${att.title}`}
                        data-tip="Delete this test"
                        onClick={() => setConfirmDelete(att.id)}
                      >
                        <MaterialIcon name="delete" size={16} />
                      </button>
                    )}
                  </div>
                </div>

                <AnimatePresence>
                  {expanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      style={{ overflow: 'hidden' }}
                    >
                      <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {reviewItems.length === 0 && (
                          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            No per-question answer data stored for this session.
                          </p>
                        )}
                        {reviewItems.slice(0, 60).map(({ q, chosen }) => {
                          const ok = chosen === q.correctLabel;
                          const m = mistakes[q.id];
                          return (
                            <div
                              key={q.id}
                              style={{
                                padding: '8px 10px',
                                borderRadius: 8,
                                border: '1px solid var(--md-sys-color-outline)',
                                backgroundColor: ok
                                  ? 'var(--md-sys-color-success-container)'
                                  : 'var(--md-sys-color-error-container)',
                                fontSize: '0.84rem',
                              }}
                            >
                              <span className="chip" style={{ marginRight: 6 }}>{TYPE_LABELS[q.type]}</span>
                              <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
                                You: <strong>{chosen ?? '—'}</strong> · Correct: <strong>{q.correctLabel}</strong>
                                {m && m.missCount > 1 && <span className="chip chip-danger" style={{ marginLeft: 6 }}>Missed {m.missCount}x total</span>}
                              </span>
                            </div>
                          );
                        })}
                        {reviewItems.length > 60 && (
                          <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            Showing first 60 of {reviewItems.length} answered questions.
                          </p>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
