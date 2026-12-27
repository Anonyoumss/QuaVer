import { useMemo, useState } from 'react';
import type { MistakeRecord, Question } from '../types/gat';
import { MathText } from './MathText';
import { ComparisonTable } from './ComparisonTable';
import { MaterialIcon } from './common/MaterialIcon';
import { playCorrectSound, playIncorrectSound, recordMilestoneAnswer } from '../utils/feedback';

type StatusFilter = 'all' | 'wrong' | 'unsolved' | 'correct';
type DiffFilter = 'all' | 'hard' | 'medium' | 'easy';
type TopicFilter = 'all' | 'foundations' | 'algebra' | 'geometry' | 'data_analysis' | 'logic';
type TypeFilter = 'all' | 'comparison' | 'multiple_choice' | 'graph_table';

const DIFF_RANK: Record<string, number> = { hard: 0, medium: 1, easy: 2 };

const TOPIC_LABELS: Record<string, string> = {
  foundations: 'Arithmetic',
  algebra: 'Algebra',
  geometry: 'Geometry',
  data_analysis: 'Data Analysis',
  logic: 'Logic',
};

const HALO_BY_DIFF: Record<string, { border: string; shadow: string; badgeBg: string; badgeFg: string; dot: string }> = {
  hard: {
    border: 'rgba(239, 68, 68, 0.55)',
    shadow: '0 0 0 4px rgba(239, 68, 68, 0.16), 0 8px 24px rgba(239, 68, 68, 0.12)',
    badgeBg: 'rgba(239, 68, 68, 0.15)',
    badgeFg: '#dc2626',
    dot: '#ef4444',
  },
  medium: {
    border: 'rgba(245, 158, 11, 0.55)',
    shadow: '0 0 0 4px rgba(245, 158, 11, 0.16), 0 8px 24px rgba(245, 158, 11, 0.12)',
    badgeBg: 'rgba(245, 158, 11, 0.15)',
    badgeFg: '#d97706',
    dot: '#f59e0b',
  },
  easy: {
    border: 'rgba(34, 197, 94, 0.55)',
    shadow: '0 0 0 4px rgba(34, 197, 94, 0.16), 0 8px 24px rgba(34, 197, 94, 0.12)',
    badgeBg: 'rgba(34, 197, 94, 0.15)',
    badgeFg: '#16a34a',
    dot: '#22c55e',
  },
};

interface FreePracticeViewProps {
  questions: Question[];
  mistakes: Record<string, MistakeRecord>;
  initialCorrectIds: Set<string>;
  initialWrongIds: Set<string>;
  onRecordAnswer: (q: Question, selectedLabel: string, isCorrect: boolean) => void;
  onStartQuiz: (filtered: Question[], label: string) => void;
}

/** Material 3 Expressive button helper styles */
const m3BtnBase: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  borderRadius: 999,
  fontWeight: 700,
  fontSize: 13.5,
  letterSpacing: '0.01em',
  padding: '11px 20px',
  cursor: 'pointer',
  transition: 'transform 0.14s cubic-bezier(.2,.8,.2,1), background-color 0.18s, box-shadow 0.18s',
};

export function FreePracticeView({
  questions,
  mistakes,
  initialCorrectIds,
  initialWrongIds,
  onRecordAnswer,
  onStartQuiz,
}: FreePracticeViewProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [topicFilter, setTopicFilter] = useState<TopicFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(true);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [draftPick, setDraftPick] = useState<Record<string, string>>({});
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, string>>({});
  const [skippedIds, setSkippedIds] = useState<Set<string>>(new Set());
  const [showExplanation, setShowExplanation] = useState(false);
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  const getStatus = (q: Question): 'wrong' | 'correct' | 'unsolved' => {
    const sub = submittedAnswers[q.id];
    if (sub !== undefined) {
      return sub.toLowerCase() === q.correctLabel.toLowerCase() ? 'correct' : 'wrong';
    }
    if (mistakes[q.id] || initialWrongIds.has(q.id)) return 'wrong';
    if (initialCorrectIds.has(q.id)) return 'correct';
    return 'unsolved';
  };

  const counts = useMemo(() => {
    let wrong = 0;
    let correct = 0;
    let unsolved = 0;
    for (const q of questions) {
      const st = getStatus(q);
      if (st === 'wrong') wrong++;
      else if (st === 'correct') correct++;
      else unsolved++;
    }
    return { all: questions.length, wrong, correct, unsolved };
  }, [questions, submittedAnswers, mistakes, initialCorrectIds, initialWrongIds]);

  const filtered = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    const list = questions.filter((q) => {
      if (statusFilter !== 'all' && getStatus(q) !== statusFilter) return false;
      if (diffFilter !== 'all' && (q.difficulty ?? 'medium').toLowerCase() !== diffFilter) return false;
      if (topicFilter !== 'all' && (q.topic ?? '').toLowerCase() !== topicFilter) return false;
      if (typeFilter !== 'all') {
        const pts = q.problemTypes ?? [];
        if (typeFilter === 'comparison' && q.type !== 'comparison' && !pts.includes('comparison')) return false;
        if (typeFilter === 'multiple_choice' && (q.type === 'comparison' || pts.includes('comparison'))) return false;
        if (typeFilter === 'graph_table' && !pts.includes('graph_table') && !(q.promptText ?? '').includes('\\begin{array}')) return false;
      }
      if (qLower) {
        const hay = `${q.id} ${q.promptText} ${q.lessonTitle ?? ''} ${q.topic ?? ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
    return list.sort((a, b) => {
      const da = DIFF_RANK[(a.difficulty ?? 'medium').toLowerCase()] ?? 1;
      const db = DIFF_RANK[(b.difficulty ?? 'medium').toLowerCase()] ?? 1;
      if (da !== db) return da - db;
      return a.id.localeCompare(b.id);
    });
  }, [questions, statusFilter, diffFilter, topicFilter, typeFilter, search, submittedAnswers, mistakes, initialCorrectIds, initialWrongIds]);

  const safeIdx = filtered.length > 0 ? Math.min(currentIdx, filtered.length - 1) : 0;
  const currentQ = filtered[safeIdx];

  const resetIndex = () => {
    setCurrentIdx(0);
    setShowExplanation(false);
  };

  const pillChip = (active: boolean): React.CSSProperties => ({
    padding: '7px 14px',
    borderRadius: 999,
    border: active ? '1.5px solid var(--md-sys-color-primary, #0f766e)' : '1px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.38))',
    background: active ? 'var(--md-sys-color-primary, #0f766e)' : 'var(--md-sys-color-surface-container-low, transparent)',
    color: active ? 'var(--md-sys-color-on-primary, #fff)' : 'inherit',
    fontSize: 12.5,
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: 'all 0.15s ease',
  });

  const handleSubmit = () => {
    if (!currentQ) return;
    const selected = draftPick[currentQ.id];
    if (!selected) return;
    const norm = selected.toLowerCase();
    const isCorrect = norm === currentQ.correctLabel.toLowerCase();
    if (isCorrect) playCorrectSound();
    else playIncorrectSound();
    recordMilestoneAnswer();
    setSubmittedAnswers((prev) => ({ ...prev, [currentQ.id]: norm }));
    setSkippedIds((prev) => {
      const next = new Set(prev);
      next.delete(currentQ.id);
      return next;
    });
    setShowExplanation(true);
    onRecordAnswer(currentQ, norm, isCorrect);
  };

  const handleSkip = () => {
    if (!currentQ) return;
    setSkippedIds((prev) => new Set(prev).add(currentQ.id));
    setShowExplanation(false);
    if (safeIdx < filtered.length - 1) setCurrentIdx(safeIdx + 1);
  };

  const handlePrev = () => {
    setShowExplanation(false);
    if (safeIdx > 0) setCurrentIdx(safeIdx - 1);
  };

  const handleNext = () => {
    setShowExplanation(false);
    if (safeIdx < filtered.length - 1) setCurrentIdx(safeIdx + 1);
  };

  const diff = (currentQ?.difficulty ?? 'medium').toLowerCase();
  const halo = HALO_BY_DIFF[diff] ?? HALO_BY_DIFF.medium;
  const submitted = currentQ ? submittedAnswers[currentQ.id] : undefined;
  const isAnswered = submitted !== undefined;
  const isCorrect = isAnswered && currentQ ? submitted.toLowerCase() === currentQ.correctLabel.toLowerCase() : false;
  const selectedLabel = currentQ ? (submitted ?? draftPick[currentQ.id]) : undefined;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingBottom: 40 }}>
      {/* Header row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Free Practice</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, opacity: 0.72 }}>
            Question {filtered.length > 0 ? safeIdx + 1 : 0} of {filtered.length} · Ordered hardest → easiest
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            style={{
              ...m3BtnBase,
              border: '1.5px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.4))',
              background: showFilters ? 'var(--md-sys-color-secondary-container, rgba(20,184,166,0.16))' : 'var(--md-sys-color-surface-container, transparent)',
              color: 'inherit',
            }}
          >
            <MaterialIcon name={showFilters ? 'filter_list_off' : 'filter_list'} size={18} />
            {showFilters ? 'Hide Filters' : 'Show Filters'}
          </button>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => onStartQuiz(filtered, `Free Practice (${filtered.length} Qs)`)}
            style={{
              ...m3BtnBase,
              border: 'none',
              background: 'var(--md-sys-color-primary, #0f766e)',
              color: 'var(--md-sys-color-on-primary, #fff)',
              opacity: filtered.length === 0 ? 0.5 : 1,
            }}
          >
            <MaterialIcon name="play_arrow" size={18} filled />
            Quiz Mode ({filtered.length})
          </button>
        </div>
      </div>

      {/* Collapsible Filter Panel */}
      {showFilters && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: 16,
            borderRadius: 20,
            border: '1px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.3))',
            background: 'var(--md-sys-color-surface-container-low, rgba(148,163,184,0.06))',
          }}
        >
          <input
            type="search"
            placeholder="Search by ID (e.g. ALG-CMP-H-001) or question text…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetIndex();
            }}
            style={{
              width: '100%',
              padding: '10px 14px',
              borderRadius: 999,
              border: '1px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.35))',
              background: 'var(--md-sys-color-surface, transparent)',
              color: 'inherit',
              fontSize: 13.5,
            }}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, width: 68 }}>STATUS</span>
            <button type="button" style={pillChip(statusFilter === 'all')} onClick={() => { setStatusFilter('all'); resetIndex(); }}>
              All ({counts.all})
            </button>
            <button type="button" style={pillChip(statusFilter === 'wrong')} onClick={() => { setStatusFilter('wrong'); resetIndex(); }}>
              Mistake Bank ({counts.wrong})
            </button>
            <button type="button" style={pillChip(statusFilter === 'unsolved')} onClick={() => { setStatusFilter('unsolved'); resetIndex(); }}>
              Unsolved ({counts.unsolved})
            </button>
            <button type="button" style={pillChip(statusFilter === 'correct')} onClick={() => { setStatusFilter('correct'); resetIndex(); }}>
              Solved ({counts.correct})
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, width: 68 }}>DIFFICULTY</span>
            {(['all', 'hard', 'medium', 'easy'] as DiffFilter[]).map((d) => (
              <button key={d} type="button" style={pillChip(diffFilter === d)} onClick={() => { setDiffFilter(d); resetIndex(); }}>
                {d === 'all' ? 'All' : d[0].toUpperCase() + d.slice(1)}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, width: 68 }}>TOPIC</span>
            <button type="button" style={pillChip(topicFilter === 'all')} onClick={() => { setTopicFilter('all'); resetIndex(); }}>
              All
            </button>
            {(['foundations', 'algebra', 'geometry', 'data_analysis', 'logic'] as TopicFilter[]).map((t) => (
              <button key={t} type="button" style={pillChip(topicFilter === t)} onClick={() => { setTopicFilter(t); resetIndex(); }}>
                {TOPIC_LABELS[t]}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.65, width: 68 }}>TYPE</span>
            <button type="button" style={pillChip(typeFilter === 'all')} onClick={() => { setTypeFilter('all'); resetIndex(); }}>
              All
            </button>
            <button type="button" style={pillChip(typeFilter === 'comparison')} onClick={() => { setTypeFilter('comparison'); resetIndex(); }}>
              Comparison
            </button>
            <button type="button" style={pillChip(typeFilter === 'multiple_choice')} onClick={() => { setTypeFilter('multiple_choice'); resetIndex(); }}>
              Multiple Choice
            </button>
            <button type="button" style={pillChip(typeFilter === 'graph_table')} onClick={() => { setTypeFilter('graph_table'); resetIndex(); }}>
              Tables
            </button>
          </div>
        </div>
      )}

      {/* Single Active Question Card */}
      {!currentQ ? (
        <div style={{ padding: 32, textAlign: 'center', opacity: 0.7 }}>
          No questions match the selected filters.
        </div>
      ) : (
        <div
          style={{
            borderRadius: 24,
            padding: 22,
            border: isAnswered
              ? isCorrect ? '2px solid #16a34a' : '2px solid #dc2626'
              : `1.5px solid ${halo.border}`,
            boxShadow: isAnswered
              ? isCorrect
                ? '0 0 0 4px rgba(34, 197, 94, 0.24), 0 8px 24px rgba(34, 197, 94, 0.16)'
                : '0 0 0 4px rgba(239, 68, 68, 0.24), 0 8px 24px rgba(239, 68, 68, 0.16)'
              : halo.shadow,
            background: isAnswered
              ? isCorrect ? 'rgba(34, 197, 94, 0.06)' : 'rgba(239, 68, 68, 0.06)'
              : 'var(--md-sys-color-surface, transparent)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            transition: 'border-color 0.2s, box-shadow 0.2s, background 0.2s',
          }}
        >
          {/* Meta row */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <code style={{ fontSize: 12, fontWeight: 700, opacity: 0.75 }}>{currentQ.id}</code>
              <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: halo.badgeBg, color: halo.badgeFg, textTransform: 'uppercase' }}>
                {diff}
              </span>
              <span style={{ fontSize: 11, fontWeight: 600, padding: '3px 10px', borderRadius: 999, background: 'rgba(148,163,184,0.18)' }}>
                {TOPIC_LABELS[currentQ.topic ?? ''] ?? currentQ.topic}
              </span>
              {currentQ.type === 'comparison' && (
                <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 999, background: 'rgba(20,184,166,0.15)', color: '#0f766e' }}>
                  Comparison
                </span>
              )}
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                padding: '3px 10px',
                borderRadius: 999,
                background:
                  getStatus(currentQ) === 'wrong'
                    ? 'rgba(239,68,68,0.15)'
                    : getStatus(currentQ) === 'correct'
                      ? 'rgba(34,197,94,0.15)'
                      : 'rgba(148,163,184,0.15)',
                color: getStatus(currentQ) === 'wrong' ? '#dc2626' : getStatus(currentQ) === 'correct' ? '#16a34a' : 'inherit',
              }}
            >
              {getStatus(currentQ) === 'wrong' ? 'Mistake' : getStatus(currentQ) === 'correct' ? 'Solved' : 'Unsolved'}
            </span>
          </div>

          {/* Prompt / Comparison Table */}
          {currentQ.type === 'comparison' && currentQ.comparisonValue1 && currentQ.comparisonValue2 ? (
            <ComparisonTable
              stem={currentQ.comparisonStem}
              value1={currentQ.comparisonValue1}
              value2={currentQ.comparisonValue2}
            />
          ) : (
            <div style={{ fontSize: 16, lineHeight: 1.6 }}>
              <MathText text={currentQ.promptHtml || currentQ.promptText} />
            </div>
          )}

          {currentQ.imageUrl && (
            <img
              src={currentQ.imageUrl}
              alt={`Diagram for ${currentQ.id}`}
              onClick={() => setZoomedImg(currentQ.imageUrl!)}
              style={{
                maxWidth: '100%',
                maxHeight: 300,
                objectFit: 'contain',
                borderRadius: 12,
                alignSelf: 'center',
                cursor: 'zoom-in',
                background: '#fff',
                padding: 6,
              }}
            />
          )}

          {/* Choices */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
            {currentQ.choices.map((c) => {
              const lbl = c.label.toLowerCase();
              const isSelected = selectedLabel === lbl;
              const isAns = lbl === currentQ.correctLabel.toLowerCase();
              let bg = 'var(--md-sys-color-surface-container-low, rgba(148,163,184,0.06))';
              let border = '1.5px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.32))';
              if (isAnswered) {
                if (isAns) {
                  bg = 'rgba(34, 197, 94, 0.16)';
                  border = '2px solid #16a34a';
                } else if (isSelected) {
                  bg = 'rgba(239, 68, 68, 0.16)';
                  border = '2px solid #dc2626';
                }
              } else if (isSelected) {
                bg = 'var(--md-sys-color-primary-container, rgba(20,184,166,0.18))';
                border = '2px solid var(--md-sys-color-primary, #0f766e)';
              }
              return (
                <button
                  key={lbl}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => setDraftPick((prev) => ({ ...prev, [currentQ.id]: lbl }))}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textAlign: 'left',
                    padding: '13px 16px',
                    borderRadius: 18,
                    border,
                    background: bg,
                    color: 'inherit',
                    cursor: isAnswered ? 'default' : 'pointer',
                    fontSize: 14,
                    transition: 'all 0.14s ease',
                  }}
                >
                  <span
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: '50%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 12.5,
                      textTransform: 'uppercase',
                      flexShrink: 0,
                      background:
                        isAnswered && isAns
                          ? '#16a34a'
                          : isAnswered && isSelected
                            ? '#dc2626'
                            : isSelected
                              ? 'var(--md-sys-color-primary, #0f766e)'
                              : 'rgba(148,163,184,0.22)',
                      color: isAnswered && (isAns || isSelected) ? '#fff' : isSelected ? '#fff' : 'inherit',
                    }}
                  >
                    {lbl}
                  </span>
                  <span style={{ flex: 1 }}>
                    <MathText text={c.text} />
                  </span>
                </button>
              );
            })}
          </div>

          {/* Material 3 Expressive Action Controls */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                disabled={safeIdx === 0}
                onClick={handlePrev}
                style={{
                  ...m3BtnBase,
                  border: '1.5px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.4))',
                  background: 'var(--md-sys-color-surface-container, transparent)',
                  color: 'inherit',
                  opacity: safeIdx === 0 ? 0.45 : 1,
                }}
              >
                <MaterialIcon name="arrow_back" size={18} />
                Previous
              </button>
              <button
                type="button"
                onClick={handleSkip}
                disabled={safeIdx >= filtered.length - 1}
                style={{
                  ...m3BtnBase,
                  border: 'none',
                  background: 'var(--md-sys-color-secondary-container, rgba(148,163,184,0.2))',
                  color: 'var(--md-sys-color-on-secondary-container, inherit)',
                  opacity: safeIdx >= filtered.length - 1 ? 0.45 : 1,
                }}
              >
                <MaterialIcon name="skip_next" size={18} />
                Skip
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {!isAnswered ? (
                <button
                  type="button"
                  disabled={!draftPick[currentQ.id]}
                  onClick={handleSubmit}
                  style={{
                    ...m3BtnBase,
                    border: 'none',
                    background: 'var(--md-sys-color-primary, #0f766e)',
                    color: 'var(--md-sys-color-on-primary, #fff)',
                    boxShadow: draftPick[currentQ.id] ? '0 4px 16px rgba(15,118,110,0.32)' : 'none',
                    opacity: draftPick[currentQ.id] ? 1 : 0.45,
                  }}
                >
                  <MaterialIcon name="check_circle" size={18} filled />
                  Submit Answer
                </button>
              ) : (
                <button
                  type="button"
                  disabled={safeIdx >= filtered.length - 1}
                  onClick={handleNext}
                  style={{
                    ...m3BtnBase,
                    border: 'none',
                    background: 'var(--md-sys-color-primary, #0f766e)',
                    color: 'var(--md-sys-color-on-primary, #fff)',
                    opacity: safeIdx >= filtered.length - 1 ? 0.45 : 1,
                  }}
                >
                  Next
                  <MaterialIcon name="arrow_forward" size={18} />
                </button>
              )}
            </div>
          </div>

          {/* Explanation */}
          {currentQ.explanation && (isAnswered || showExplanation) && (
            <div
              style={{
                marginTop: 4,
                padding: 14,
                borderRadius: 16,
                background: 'var(--md-sys-color-surface-container-low, rgba(148,163,184,0.08))',
                fontSize: 14,
                lineHeight: 1.6,
                overflowX: 'auto',
              }}
            >
              <strong style={{ display: 'block', marginBottom: 6, fontSize: 12.5, textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7 }}>
                Explanation
              </strong>
              <MathText text={currentQ.explanation} />
            </div>
          )}
        </div>
      )}

      {/* Question Navigator Grid Below */}
      <div
        style={{
          padding: 16,
          borderRadius: 20,
          border: '1px solid var(--md-sys-color-outline-variant, rgba(148,163,184,0.3))',
          background: 'var(--md-sys-color-surface-container-low, rgba(148,163,184,0.05))',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <strong style={{ fontSize: 13 }}>All Questions ({filtered.length})</strong>
          <span style={{ fontSize: 11.5, opacity: 0.68 }}>Green = Solved · Red = Mistake · Amber = Skipped</span>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))',
            gap: 6,
            maxHeight: 260,
            overflowY: 'auto',
            paddingRight: 2,
          }}
        >
          {filtered.map((q, idx) => {
            const st = getStatus(q);
            const isCurrent = idx === safeIdx;
            const isSkipped = skippedIds.has(q.id) && !submittedAnswers[q.id];
            const d = (q.difficulty ?? 'medium').toLowerCase();
            const bg =
              st === 'correct'
                ? 'rgba(34, 197, 94, 0.22)'
                : st === 'wrong'
                  ? 'rgba(239, 68, 68, 0.22)'
                  : isSkipped
                    ? 'rgba(245, 158, 11, 0.22)'
                    : 'var(--md-sys-color-surface, rgba(148,163,184,0.1))';
            const fg =
              st === 'correct' ? '#16a34a' : st === 'wrong' ? '#dc2626' : isSkipped ? '#d97706' : 'inherit';
            return (
              <button
                key={q.id}
                type="button"
                title={`${q.id} (${d})`}
                onClick={() => {
                  setCurrentIdx(idx);
                  setShowExplanation(false);
                }}
                style={{
                  height: 36,
                  borderRadius: 12,
                  border: isCurrent
                    ? '2px solid var(--md-sys-color-primary, #0f766e)'
                    : `1px solid ${(HALO_BY_DIFF[d] ?? HALO_BY_DIFF.medium).border}`,
                  background: bg,
                  color: fg,
                  fontWeight: isCurrent ? 800 : 600,
                  fontSize: 12,
                  cursor: 'pointer',
                  boxShadow: isCurrent ? '0 0 0 2px rgba(20,184,166,0.28)' : 'none',
                }}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {zoomedImg && (
        <div
          onClick={() => setZoomedImg(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.82)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: 20,
            cursor: 'zoom-out',
          }}
        >
          <img src={zoomedImg} alt="Zoomed diagram" style={{ maxWidth: '95%', maxHeight: '95%', borderRadius: 12, background: '#fff', padding: 8 }} />
        </div>
      )}
    </div>
  );
}
