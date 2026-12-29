import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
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

const DIFF_COLOR: Record<string, string> = {
  hard: '#dc2626',
  medium: '#d97706',
  easy: '#16a34a',
};

interface FreePracticeViewProps {
  questions: Question[];
  mistakes: Record<string, MistakeRecord>;
  initialCorrectIds: Set<string>;
  initialWrongIds: Set<string>;
  onRecordAnswer: (q: Question, selectedLabel: string, isCorrect: boolean) => void;
  onStartQuiz: (filtered: Question[], label: string) => void;
}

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

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (diffFilter !== 'all' ? 1 : 0) +
    (topicFilter !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (search.trim() ? 1 : 0);

  const clearFilters = () => {
    setStatusFilter('all');
    setDiffFilter('all');
    setTopicFilter('all');
    setTypeFilter('all');
    setSearch('');
    resetIndex();
  };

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
  const submitted = currentQ ? submittedAnswers[currentQ.id] : undefined;
  const isAnswered = submitted !== undefined;
  const isCorrect = isAnswered && currentQ ? submitted.toLowerCase() === currentQ.correctLabel.toLowerCase() : false;
  const selectedLabel = currentQ ? (submitted ?? draftPick[currentQ.id]) : undefined;
  const answeredCount = counts.correct + counts.wrong;
  const progressPct = counts.all > 0 ? Math.round((answeredCount / counts.all) * 100) : 0;
  const solutionSteps = currentQ
    ? (currentQ.explanationSteps?.length
        ? currentQ.explanationSteps
        : currentQ.explanation
          ? [currentQ.explanation]
          : []
      ).filter((s) => s.trim().length > 0)
    : [];

  return (
    <div className="fp-root">
      {/* Header */}
      <div className="fp-head">
        <div className="fp-title-wrap">
          <span className="fp-title-icon">
            <MaterialIcon name="tune" size={24} />
          </span>
          <div>
            <h2 className="fp-title">Free Practice</h2>
            <p className="fp-sub">
              Question {filtered.length > 0 ? safeIdx + 1 : 0} of {filtered.length} · Hardest → easiest
            </p>
          </div>
        </div>
        <div className="fp-head-actions">
          <button
            type="button"
            className={`fp-filter-btn${showFilters ? ' active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <MaterialIcon name="tune" size={18} />
            Filters
            {activeFilterCount > 0 && <span className="fp-filter-badge">{activeFilterCount}</span>}
          </button>
          <motion.button
            type="button"
            className="fp-quiz-btn"
            disabled={filtered.length === 0}
            whileHover={filtered.length ? { y: -1 } : undefined}
            whileTap={filtered.length ? { scale: 0.96 } : undefined}
            onClick={() => onStartQuiz(filtered, `Free Practice (${filtered.length} Qs)`)}
          >
            <MaterialIcon name="play_arrow" size={18} filled />
            Quiz Mode ({filtered.length})
          </motion.button>
        </div>
      </div>

      {/* Progress hero */}
      <div className="fp-hero">
        <div className="fp-hero-main">
          <span className="fp-hero-kicker">Session progress</span>
          <div className="fp-hero-row">
            <strong className="fp-hero-big">{progressPct}%</strong>
            <span className="fp-hero-note">
              {answeredCount} of {counts.all} questions answered
            </span>
          </div>
          <div className="fp-progress-track" aria-hidden="true">
            <motion.span
              className="fp-progress-fill"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: 'spring', stiffness: 180, damping: 24 }}
            />
          </div>
        </div>
        <div className="fp-hero-stats">
          <div className="fp-stat fp-stat-success">
            <span className="fp-stat-value">{counts.correct}</span>
            <span className="fp-stat-label">Solved</span>
          </div>
          <div className="fp-stat fp-stat-error">
            <span className="fp-stat-value">{counts.wrong}</span>
            <span className="fp-stat-label">Mistakes</span>
          </div>
          <div className="fp-stat fp-stat-neutral">
            <span className="fp-stat-value">{counts.unsolved}</span>
            <span className="fp-stat-label">Left</span>
          </div>
        </div>
      </div>

      {/* Collapsible filter panel */}
      {showFilters && (
        <motion.div
          className="fp-filters"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <div className="fp-search-wrap">
            <MaterialIcon name="search" size={18} />
            <input
              type="search"
              placeholder="Search by ID (e.g. ALG-CMP-H-001) or question text…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetIndex();
              }}
            />
            {search && (
              <button type="button" className="fp-icon-btn" aria-label="Clear search" onClick={() => { setSearch(''); resetIndex(); }}>
                <MaterialIcon name="close" size={16} />
              </button>
            )}
          </div>

          <div className="fp-chip-row">
            <span className="fp-chip-label">Status</span>
            <div className="fp-chip-scroll">
              <button type="button" className={`fp-chip${statusFilter === 'all' ? ' active' : ''}`} onClick={() => { setStatusFilter('all'); resetIndex(); }}>
                All <small>{counts.all}</small>
              </button>
              <button type="button" className={`fp-chip${statusFilter === 'wrong' ? ' active' : ''}`} onClick={() => { setStatusFilter('wrong'); resetIndex(); }}>
                Mistakes <small>{counts.wrong}</small>
              </button>
              <button type="button" className={`fp-chip${statusFilter === 'unsolved' ? ' active' : ''}`} onClick={() => { setStatusFilter('unsolved'); resetIndex(); }}>
                Unsolved <small>{counts.unsolved}</small>
              </button>
              <button type="button" className={`fp-chip${statusFilter === 'correct' ? ' active' : ''}`} onClick={() => { setStatusFilter('correct'); resetIndex(); }}>
                Solved <small>{counts.correct}</small>
              </button>
            </div>
          </div>

          <div className="fp-chip-row">
            <span className="fp-chip-label">Level</span>
            <div className="fp-chip-scroll">
              {(['all', 'hard', 'medium', 'easy'] as DiffFilter[]).map((d) => (
                <button key={d} type="button" className={`fp-chip${diffFilter === d ? ' active' : ''}`} onClick={() => { setDiffFilter(d); resetIndex(); }}>
                  {d === 'all' ? 'All levels' : d[0].toUpperCase() + d.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="fp-chip-row">
            <span className="fp-chip-label">Topic</span>
            <div className="fp-chip-scroll">
              <button type="button" className={`fp-chip${topicFilter === 'all' ? ' active' : ''}`} onClick={() => { setTopicFilter('all'); resetIndex(); }}>
                All topics
              </button>
              {(['foundations', 'algebra', 'geometry', 'data_analysis', 'logic'] as TopicFilter[]).map((t) => (
                <button key={t} type="button" className={`fp-chip${topicFilter === t ? ' active' : ''}`} onClick={() => { setTopicFilter(t); resetIndex(); }}>
                  {TOPIC_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="fp-chip-row">
            <span className="fp-chip-label">Format</span>
            <div className="fp-chip-scroll">
              <button type="button" className={`fp-chip${typeFilter === 'all' ? ' active' : ''}`} onClick={() => { setTypeFilter('all'); resetIndex(); }}>
                All formats
              </button>
              <button type="button" className={`fp-chip${typeFilter === 'comparison' ? ' active' : ''}`} onClick={() => { setTypeFilter('comparison'); resetIndex(); }}>
                Comparison
              </button>
              <button type="button" className={`fp-chip${typeFilter === 'multiple_choice' ? ' active' : ''}`} onClick={() => { setTypeFilter('multiple_choice'); resetIndex(); }}>
                Multiple choice
              </button>
              <button type="button" className={`fp-chip${typeFilter === 'graph_table' ? ' active' : ''}`} onClick={() => { setTypeFilter('graph_table'); resetIndex(); }}>
                Tables
              </button>
            </div>
          </div>

          {activeFilterCount > 0 && (
            <button type="button" className="fp-clear-btn" onClick={clearFilters}>
              <MaterialIcon name="close" size={15} /> Clear {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
            </button>
          )}
        </motion.div>
      )}

      {/* Active question card */}
      {!currentQ ? (
        <div className="fp-empty">
          <span className="fp-empty-icon"><MaterialIcon name="search" size={28} /></span>
          <strong>No questions match these filters</strong>
          <span>Try a different status, level or topic.</span>
          {activeFilterCount > 0 && (
            <button type="button" className="fp-filter-btn active" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <motion.div
          key={currentQ.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.2, 0.9, 0.2, 1] }}
          className={`fp-qcard${isAnswered ? (isCorrect ? ' is-correct' : ' is-wrong') : ''}`}
        >
          <span className="fp-qcard-accent" style={{ background: isAnswered ? (isCorrect ? '#16a34a' : '#dc2626') : DIFF_COLOR[diff] ?? DIFF_COLOR.medium }} />

          {/* Meta row */}
          <div className="fp-meta">
            <div className="fp-meta-left">
              <code className="fp-qid">{currentQ.id}</code>
              <span className="fp-tag" style={{ color: DIFF_COLOR[diff] ?? DIFF_COLOR.medium, background: `${DIFF_COLOR[diff] ?? DIFF_COLOR.medium}1f` }}>
                {diff}
              </span>
              <span className="fp-tag fp-tag-neutral">
                {TOPIC_LABELS[currentQ.topic ?? ''] ?? currentQ.topic ?? 'Quantitative'}
              </span>
              {currentQ.type === 'comparison' && <span className="fp-tag fp-tag-primary">Comparison</span>}
              {currentQ.lessonTitle && <span className="fp-tag fp-tag-neutral">{currentQ.lessonTitle}</span>}
            </div>
            <span
              className="fp-status-pill"
              style={{
                background:
                  getStatus(currentQ) === 'wrong'
                    ? 'var(--md-sys-color-error-container)'
                    : getStatus(currentQ) === 'correct'
                      ? 'var(--md-sys-color-success-container)'
                      : 'var(--md-sys-color-surface-container-high)',
                color:
                  getStatus(currentQ) === 'wrong'
                    ? 'var(--md-sys-color-on-error-container)'
                    : getStatus(currentQ) === 'correct'
                      ? 'var(--md-sys-color-on-success-container)'
                      : 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              {getStatus(currentQ) === 'wrong' ? 'Mistake' : getStatus(currentQ) === 'correct' ? 'Solved' : 'Unsolved'}
            </span>
          </div>

          {/* Prompt */}
          {currentQ.type === 'comparison' && currentQ.comparisonValue1 && currentQ.comparisonValue2 ? (
            <ComparisonTable
              stem={currentQ.comparisonStem}
              value1={currentQ.comparisonValue1}
              value2={currentQ.comparisonValue2}
            />
          ) : (
            <div className="fp-prompt">
              <MathText text={currentQ.promptHtml || currentQ.promptText} />
            </div>
          )}

          {currentQ.imageUrl && (
            <img
              className="fp-diagram"
              src={currentQ.imageUrl}
              alt={`Diagram for ${currentQ.id}`}
              onClick={() => setZoomedImg(currentQ.imageUrl!)}
            />
          )}

          {currentQ.referenceImageUrl && (
            <button
              type="button"
              onClick={() => setZoomedImg(currentQ.referenceImageUrl!)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 8, alignSelf: 'flex-start',
                padding: '6px 12px 6px 8px', borderRadius: 12, marginBottom: 10, cursor: 'zoom-in',
                border: '1px solid var(--md-sys-color-outline-variant)',
                background: 'var(--md-sys-color-surface-container-low)',
                color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.78rem', fontWeight: 600,
              }}
            >
              <img
                src={currentQ.referenceImageUrl}
                alt="Original reference"
                style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }}
              />
              Original reference
            </button>
          )}

          {/* Choices */}
          <div className="fp-choices">
            {currentQ.choices.map((c) => {
              const lbl = c.label.toLowerCase();
              const isSelected = selectedLabel === lbl;
              const isAns = lbl === currentQ.correctLabel.toLowerCase();
              const state = isAnswered
                ? isAns
                  ? 'correct'
                  : isSelected
                    ? 'wrong'
                    : 'idle'
                : isSelected
                  ? 'selected'
                  : 'idle';
              return (
                <motion.button
                  key={lbl}
                  type="button"
                  disabled={isAnswered}
                  whileTap={isAnswered ? undefined : { scale: 0.985 }}
                  onClick={() => setDraftPick((prev) => ({ ...prev, [currentQ.id]: lbl }))}
                  className={`fp-choice${state !== 'idle' ? ` ${state}` : ''}`}
                >
                  <span className="fp-choice-badge">{lbl}</span>
                  <span className="fp-choice-text">
                    <MathText text={c.text} />
                  </span>
                  {isAnswered && isAns && <MaterialIcon name="check_circle" size={20} filled />}
                  {isAnswered && !isAns && isSelected && <MaterialIcon name="close" size={20} />}
                </motion.button>
              );
            })}
          </div>

          {/* Actions */}
          <div className="fp-actions">
            <div className="fp-actions-left">
              <button type="button" className="fp-btn fp-btn-tonal" disabled={safeIdx === 0} onClick={handlePrev}>
                <MaterialIcon name="chevron_left" size={18} /> Previous
              </button>
              <button type="button" className="fp-btn fp-btn-ghost" disabled={safeIdx >= filtered.length - 1} onClick={handleSkip}>
                <MaterialIcon name="skip_next" size={18} /> Skip
              </button>
            </div>
            <div className="fp-actions-right">
              {!isAnswered ? (
                <motion.button
                  type="button"
                  className="fp-btn fp-btn-primary"
                  disabled={!draftPick[currentQ.id]}
                  whileTap={draftPick[currentQ.id] ? { scale: 0.96 } : undefined}
                  onClick={handleSubmit}
                >
                  <MaterialIcon name="check_circle" size={18} filled /> Submit Answer
                </motion.button>
              ) : (
                <motion.button
                  type="button"
                  className="fp-btn fp-btn-primary"
                  disabled={safeIdx >= filtered.length - 1}
                  whileTap={safeIdx < filtered.length - 1 ? { scale: 0.96 } : undefined}
                  onClick={handleNext}
                >
                  Next question <MaterialIcon name="chevron_right" size={18} />
                </motion.button>
              )}
            </div>
          </div>

          {/* Result + explanation */}
          {isAnswered && (
            <motion.div
              className={`fp-result${isCorrect ? ' correct' : ' wrong'}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
            >
              <div className="fp-result-head">
                <span className="fp-result-icon">
                  <MaterialIcon name={isCorrect ? 'verified' : 'error'} size={22} filled />
                </span>
                <div>
                  <strong>{isCorrect ? 'Correct!' : 'Not quite.'}</strong>
                  <span>
                    Correct answer: <b>{currentQ.correctLabel.toUpperCase()}</b>){' '}
                    <MathText text={currentQ.choices.find((c) => c.label === currentQ.correctLabel)?.text ?? ''} />
                  </span>
                </div>
              </div>

              {solutionSteps.length > 0 && (
                <div className="fp-steps">
                  <span className="fp-steps-label">Step-by-step solution</span>
                  {solutionSteps.map((s, i) => (
                    <div key={i} className="fp-step">
                      <span className="fp-step-num">{i + 1}</span>
                      <div className="fp-step-text">
                        <MathText text={s} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {currentQ.note && (
                <div className="fp-note">
                  <MaterialIcon name="lightbulb" size={15} /> <MathText text={currentQ.note} />
                </div>
              )}
            </motion.div>
          )}
        </motion.div>
      )}

      {/* Navigator */}
      <div className="fp-nav">
        <div className="fp-nav-head">
          <strong>Question navigator ({filtered.length})</strong>
          <div className="fp-legend">
            <span><i className="fp-dot fp-dot-correct" /> Solved</span>
            <span><i className="fp-dot fp-dot-wrong" /> Mistake</span>
            <span><i className="fp-dot fp-dot-skip" /> Skipped</span>
            <span><i className="fp-dot fp-dot-hard" /> Hard</span>
            <span><i className="fp-dot fp-dot-medium" /> Medium</span>
            <span><i className="fp-dot fp-dot-easy" /> Easy</span>
          </div>
        </div>
        <div className="fp-grid">
          {filtered.map((q, idx) => {
            const st = getStatus(q);
            const isCurrent = idx === safeIdx;
            const isSkipped = skippedIds.has(q.id) && !submittedAnswers[q.id];
            const d = (q.difficulty ?? 'medium').toLowerCase();
            const tileClass =
              st === 'correct' && !isCurrent
                ? ' solved'
                : st === 'wrong' && !isCurrent
                  ? ' mistake'
                  : isSkipped && !isCurrent
                    ? ' skipped'
                    : '';
            return (
              <button
                key={q.id}
                type="button"
                title={`${q.id} (${d})`}
                onClick={() => {
                  setCurrentIdx(idx);
                  setShowExplanation(false);
                }}
                className={`fp-tile${tileClass}${isCurrent ? ' current' : ''}`}
                style={
                  isCurrent
                    ? { borderColor: 'var(--md-sys-color-primary)', boxShadow: '0 0 0 3px color-mix(in srgb, var(--md-sys-color-primary) 26%, transparent)' }
                    : { borderColor: `${DIFF_COLOR[d] ?? DIFF_COLOR.medium}80` }
                }
              >
                {idx + 1}
              </button>
            );
          })}
        </div>
      </div>

      {zoomedImg && (
        <div className="fp-zoom" onClick={() => setZoomedImg(null)}>
          <img src={zoomedImg} alt="Zoomed diagram" />
          <button type="button" className="fp-zoom-close" aria-label="Close diagram">
            <MaterialIcon name="close" size={20} />
          </button>
        </div>
      )}
    </div>
  );
}
