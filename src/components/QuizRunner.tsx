import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppSettings, PausedQuizState, QuizAttempt, QuizSession } from '../types/gat';
import { TYPE_LABELS } from '../utils/quizGenerator';
import { getRandomMotivation } from '../data/motivation';
import { aiHint, aiMistakeStory } from '../utils/ai';
import { ProgressRing } from './ProgressRing';
import { MaterialIcon } from './common/MaterialIcon';
import { MathText } from './MathText';
import { ComparisonTable } from './ComparisonTable';
import {
  launchConfetti,
  playCorrectSound,
  playGoalCompleteFanfare,
  playIncorrectSound,
  recordMilestoneAnswer,
} from '../utils/feedback';
import { Whiteboard } from './Whiteboard';
import { ExplanationPanel } from './ExplanationPanel';
import { AiTutorChat } from './AiTutorChat';

interface QuizRunnerProps {
  session: QuizSession;
  settings: AppSettings;
  initialPausedState?: PausedQuizState | null;
  comparison?: QuizComparison | null;
  questionStats?: Map<string, { seen: number; correct: number }>;
  onPause: (state: PausedQuizState) => void;
  /** Saves progress without leaving the quiz. */
  onAutosave?: (state: PausedQuizState) => void;
  onFinish: (attempt: QuizAttempt) => void;
  onExit: () => void;
  studentName?: string;
  onToggleAutoPause?: () => void;
}

export interface QuizComparison {
  previousAttempts: number;
  lastAccuracy: number | null;
  bestAccuracy: number | null;
}

const IDLE_TIMEOUT_MS = 30_000;

export function QuizRunner({
  session,
  settings,
  initialPausedState,
  comparison,
  questionStats,
  onPause,
  onAutosave,
  onFinish,
  onExit,
  studentName,
  onToggleAutoPause,
}: QuizRunnerProps) {
  const [currentIdx, setCurrentIdx] = useState(initialPausedState?.currentIdx ?? 0);
  const [answers, setAnswers] = useState<Record<string, string>>(
    initialPausedState?.answers ?? {}
  );
  const [flagged, setFlagged] = useState<Record<string, boolean>>(
    initialPausedState?.flagged ?? {}
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(
    initialPausedState?.elapsedSeconds ?? 0
  );
  const [isPaused, setIsPaused] = useState(false);
  const [pauseReason, setPauseReason] = useState<'manual' | 'idle' | 'tab'>('manual');
  const [autoPaused, setAutoPaused] = useState(false);
  const [autoPauseReason, setAutoPauseReason] = useState<'idle' | 'tab'>('tab');
  const [quote, setQuote] = useState(() => getRandomMotivation());
  const [submittedAttempt, setSubmittedAttempt] = useState<QuizAttempt | null>(null);
  const [hintText, setHintText] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>(
    initialPausedState?.revealed ?? {}
  );
  const [storyText, setStoryText] = useState<string | null>(null);
  const [storyLoading, setStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);

  const lastActivityRef = useRef<number>(Date.now());
  const liveStateRef = useRef({ currentIdx, answers, flagged, elapsedSeconds, revealed });
  liveStateRef.current = { currentIdx, answers, flagged, elapsedSeconds, revealed };
  const autoPausedRef = useRef(autoPaused);
  autoPausedRef.current = autoPaused;
  const autoPauseReasonRef = useRef<'idle' | 'tab'>(autoPauseReason);
  autoPauseReasonRef.current = autoPauseReason;
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const autoPauseEnabled = settings.autoPauseEnabled !== false;

  // Turning auto-pause off while currently auto-paused must release the timer.
  useEffect(() => {
    if (!autoPauseEnabled) setAutoPaused(false);
  }, [autoPauseEnabled]);

  const totalSeconds = session.timed
    ? session.questions.length * session.secondsPerQuestion
    : 0;

  // Track user activity (mouse, keyboard, touch)
  useEffect(() => {
    const markActive = () => {
      lastActivityRef.current = Date.now();
      if (autoPausedRef.current && autoPauseReasonRef.current === 'idle') {
        setAutoPaused(false);
      }
    };
    window.addEventListener('mousemove', markActive);
    window.addEventListener('keydown', markActive);
    window.addEventListener('touchstart', markActive);
    return () => {
      window.removeEventListener('mousemove', markActive);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('touchstart', markActive);
    };
  }, []);

  const buildPausedState = (): PausedQuizState => {
    const s = liveStateRef.current;
    return {
      session,
      currentIdx: s.currentIdx,
      answers: s.answers,
      flagged: s.flagged,
      elapsedSeconds: s.elapsedSeconds,
      revealed: s.revealed,
      pausedAt: new Date().toISOString(),
    };
  };

  // Auto-pause only stops the timer (it never leaves the quiz). Progress always saves.
  useEffect(() => {
    if (submittedAttempt) return;
    const saveNow = () => onAutosave?.(buildPausedState());
    const pauseTimer = (reason: 'tab' | 'idle') => {
      if (!autoPauseEnabled) return;
      autoPauseReasonRef.current = reason;
      setAutoPauseReason(reason);
      setAutoPaused(true);
    };
    const resumeTimer = () => {
      if (!autoPauseEnabled) return;
      if (autoPauseReasonRef.current === 'tab') setAutoPaused(false);
      lastActivityRef.current = Date.now();
    };
    const onVisibility = () => {
      if (document.hidden) {
        pauseTimer('tab');
        saveNow();
      } else {
        resumeTimer();
      }
    };
    const onBlur = () => {
      // Clicking inside an embedded AI animation (iframe) moves focus into the
      // iframe and fires a window blur. That is not leaving the quiz.
      window.setTimeout(() => {
        const ae = document.activeElement;
        if (ae && ae.tagName === 'IFRAME') {
          lastActivityRef.current = Date.now();
          return;
        }
        pauseTimer('tab');
      }, 0);
    };
    const onFocus = () => resumeTimer();
    const onVisualActivity = (e: MessageEvent) => {
      if (!e.data || (e.data as { type?: string }).type !== 'quaver-visual-activity') return;
      lastActivityRef.current = Date.now();
      if (autoPausedRef.current) {
        setAutoPaused(false);
      }
    };
    const onPageHide = () => {
      pauseTimer('tab');
      saveNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('message', onVisualActivity);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('message', onVisualActivity);
      window.removeEventListener('pagehide', onPageHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submittedAttempt, autoPauseEnabled, session]);

  // Main timer. Freezes while an answer is revealed, while auto-paused,
  // and after 30s of inactivity when auto-pause is enabled.
  useEffect(() => {
    if (submittedAttempt || isPaused) return;
    const timer = window.setInterval(() => {
      const activeQ = session.questions[liveStateRef.current.currentIdx];
      if (activeQ && revealedRef.current[activeQ.id]) return; // reviewing answer
      if (autoPauseEnabled && autoPausedRef.current) return;
      if (autoPauseEnabled && Date.now() - lastActivityRef.current >= IDLE_TIMEOUT_MS) {
        autoPauseReasonRef.current = 'idle';
        setAutoPauseReason('idle');
        setAutoPaused(true);
        return;
      }
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [submittedAttempt, isPaused, autoPauseEnabled, session.questions]);

  // Periodic progress autosave so a refresh, crash, or app kill never loses work.
  useEffect(() => {
    if (submittedAttempt) return;
    const id = window.setInterval(() => onAutosave?.(buildPausedState()), 3000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submittedAttempt, session]);

  // Also autosave shortly after any answer, flag, reveal, or navigation change.
  const hydratedRef = useRef(false);
  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      return;
    }
    if (submittedAttempt) return;
    const t = window.setTimeout(() => onAutosave?.(buildPausedState()), 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, flagged, revealed, currentIdx, submittedAttempt]);

  // Moving to another question restarts the idle clock.
  useEffect(() => {
    lastActivityRef.current = Date.now();
  }, [currentIdx]);

  useEffect(() => {
    if (
      session.timed &&
      !submittedAttempt &&
      !isPaused &&
      elapsedSeconds >= totalSeconds &&
      totalSeconds > 0
    ) {
      handleSubmit(true);
    }
  }, [elapsedSeconds, session.timed, totalSeconds, submittedAttempt, isPaused]);

  const currentQ = session.questions[currentIdx];
  const passage = currentQ?.passageId ? session.passagesById[currentQ.passageId] : null;

  useEffect(() => {
    setHintText(null);
  }, [currentIdx]);

  const isRevealed = currentQ ? Boolean(revealed[currentQ.id]) : false;
  const timerFrozen = isRevealed || autoPaused;

  function handleReveal() {
    if (!currentQ || submittedAttempt || isPaused) return;
    lastActivityRef.current = Date.now();
    setRevealed((prev) => (prev[currentQ.id] ? prev : { ...prev, [currentQ.id]: true }));
  }

  async function handleGetHint() {
    if (!currentQ) return;
    setHintLoading(true);
    try {
      const text = await aiHint(settings, currentQ);
      setHintText(text);
    } catch (err) {
      setHintText(err instanceof Error ? err.message : 'Could not fetch AI hint.');
    } finally {
      setHintLoading(false);
    }
  }

  async function handleMistakeStory() {
    if (!submittedAttempt) return;
    setStoryLoading(true);
    setStoryError(null);
    try {
      const items = session.questions
        .filter((q) => submittedAttempt.answers[q.id] !== q.correctLabel)
        .map((q) => ({
          question: q.promptText,
          type: q.type,
          picked: submittedAttempt.answers[q.id] ?? '—',
          correct: q.correctLabel,
        }));
      if (items.length === 0) {
        setStoryText('Perfect score — nothing to explain this time.');
        return;
      }
      setStoryText(await aiMistakeStory(settings, items));
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Could not generate story.');
    } finally {
      setStoryLoading(false);
    }
  }

  // Keyboard shortcuts: A-D / 1-4, Left/Right, F to flag, P to pause
  useEffect(() => {
    if (submittedAttempt || isPaused || !currentQ) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const key = e.key.toUpperCase();
      const map: Record<string, string> = {
        '1': 'a',
        '2': 'b',
        '3': 'c',
        '4': 'd',
        A: 'a',
        B: 'b',
        C: 'c',
        D: 'd',
      };
      const currentRevealed = Boolean(revealed[currentQ.id]);
      if (map[key] && !currentRevealed) {
        const label = map[key];
        const hasChoice = currentQ.choices.some((c) => c.label.toLowerCase() === label);
        if (hasChoice) {
          setAnswers((prev) => ({ ...prev, [currentQ.id]: label }));
        }
      } else if (e.key === 'ArrowRight') {
        setCurrentIdx((i) => Math.min(session.questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentIdx((i) => Math.max(0, i - 1));
      } else if (key === 'F') {
        setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
      } else if (key === 'R' && !currentRevealed) {
        lastActivityRef.current = Date.now();
        setRevealed((prev) => ({ ...prev, [currentQ.id]: true }));
      } else if (key === 'P') {
        setPauseReason('manual');
        setQuote(getRandomMotivation());
        setIsPaused(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submittedAttempt, isPaused, currentQ, session.questions.length, revealed]);

  const answeredCount = useMemo(() => Object.keys(answers).length, [answers]);

  function handleSelect(label: string) {
    if (submittedAttempt || isPaused || !currentQ || revealed[currentQ.id]) return;
    const norm = label.toLowerCase();
    const isFirstPick = answers[currentQ.id] === undefined;
    if (norm === currentQ.correctLabel.toLowerCase()) playCorrectSound();
    else playIncorrectSound();
    if (isFirstPick) recordMilestoneAnswer();
    setAnswers((prev) => ({ ...prev, [currentQ.id]: norm }));
  }

  function handleSaveAndPause() {
    onPause({
      session,
      currentIdx,
      answers,
      flagged,
      elapsedSeconds,
      revealed,
      pausedAt: new Date().toISOString(),
    });
  }

  function handleSubmit(auto = false) {
    if (!auto) {
      const unanswered = session.questions.length - Object.keys(answers).length;
      if (
        unanswered > 0 &&
        !window.confirm(
          `You have ${unanswered} unanswered question${unanswered === 1 ? '' : 's'}. Submit anyway?`
        )
      ) {
        return;
      }
    }
    let correct = 0;
    for (const q of session.questions) {
      if ((answers[q.id] ?? '').toLowerCase() === q.correctLabel.toLowerCase()) {
        correct++;
      }
    }
    playGoalCompleteFanfare();
    launchConfetti();
    const accuracy =
      session.questions.length > 0
        ? Math.round((correct / session.questions.length) * 100)
        : 0;

    const attempt: QuizAttempt = {
      id: `att-${Date.now()}`,
      sessionId: session.id,
      title: session.title,
      kind: session.kind,
      moduleId: session.moduleId,
      typeFilter: session.typeFilter,
      lessonId: session.lessonId,
      partIndex: session.partIndex,
      mockIndex: session.mockIndex,
      timed: session.timed,
      startedAt: new Date(Date.now() - elapsedSeconds * 1000).toISOString(),
      completedAt: new Date().toISOString(),
      durationSeconds: elapsedSeconds,
      totalQuestions: session.questions.length,
      correctCount: correct,
      accuracy,
      answers,
    };

    setSubmittedAttempt(attempt);
    onFinish(attempt);
  }

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (submittedAttempt) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        style={{ display: 'flex', flexDirection: 'column', gap: 20 }}
      >
        <div
          className="card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
          }}
        >
          <div>
            <span className="chip">Session Complete</span>
            <h2 style={{ margin: '8px 0 4px' }}>{session.title}</h2>
            <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
              Score: {submittedAttempt.correctCount} / {submittedAttempt.totalQuestions} · Active Time:{' '}
              {formatTime(submittedAttempt.durationSeconds)}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <ProgressRing percent={submittedAttempt.accuracy} />
            <button className="btn btn-primary" onClick={onExit}>
              Back to Dashboard
            </button>
          </div>
        </div>

        {comparison && comparison.previousAttempts > 0 && comparison.lastAccuracy !== null && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.1 }}
            className="card"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              backgroundColor:
                submittedAttempt.accuracy >= (comparison.lastAccuracy ?? 0)
                  ? 'var(--md-sys-color-success-container)'
                  : 'var(--md-sys-color-error-container)',
            }}
          >
            <div>
              <strong>
                {submittedAttempt.accuracy >= (comparison.lastAccuracy ?? 0)
                  ? submittedAttempt.accuracy > (comparison.lastAccuracy ?? 0)
                    ? `Improved +${submittedAttempt.accuracy - (comparison.lastAccuracy ?? 0)}% vs last attempt`
                    : 'Same score as last attempt'
                  : `Dropped ${comparison.lastAccuracy - submittedAttempt.accuracy}% vs last attempt`}
              </strong>
              <div style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Previous: {comparison.lastAccuracy}% · Your best: {comparison.bestAccuracy}% ·{' '}
                {comparison.previousAttempts + 1} attempt{comparison.previousAttempts + 1 === 1 ? '' : 's'} total
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {submittedAttempt.accuracy < 70 && (
                <span className="chip chip-danger">Retake recommended</span>
              )}
              {submittedAttempt.accuracy >= 85 && comparison.bestAccuracy !== null && submittedAttempt.accuracy >= comparison.bestAccuracy && (
                <span className="chip" style={{ backgroundColor: 'var(--md-sys-color-success-container)', color: 'var(--md-sys-color-success)' }}>
                  New personal best
                </span>
              )}
            </div>
          </motion.div>
        )}

        <div className="card">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <h3 style={{ margin: 0 }}>Your Mistake Story</h3>
            <button className="btn btn-tonal" onClick={handleMistakeStory} disabled={storyLoading}>
              <MaterialIcon name="auto_stories" size={15} />{storyLoading ? ' Writing…' : storyText ? ' Regenerate' : 'Generate story'}
            </button>
          </div>
          {storyError && <div style={{ marginTop: 8, fontSize: '0.82rem', color: 'var(--md-sys-color-error)' }}>{storyError}</div>}
          {storyText && (
            <p style={{ margin: '10px 0 0', fontSize: '0.9rem', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{storyText}</p>
          )}
          {!storyText && !storyLoading && (
            <p style={{ margin: '8px 0 0', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Let AI turn this session's misses into a short story that explains your weak patterns.
            </p>
          )}
        </div>

        {session.kind === 'diagnostic' && (
          <DiagnosticBreakdown session={session} answers={submittedAttempt.answers} />
        )}

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Question Review</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {session.questions.map((q, idx) => {
              const userAns = submittedAttempt.answers[q.id];
              const isCorrect = (userAns ?? '').toLowerCase() === q.correctLabel.toLowerCase();
              return (
                <div
                  key={q.id}
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    border: '1px solid var(--md-sys-color-outline)',
                    backgroundColor: isCorrect
                      ? 'var(--md-sys-color-success-container)'
                      : 'var(--md-sys-color-error-container)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <strong>
                      Q{idx + 1} · {TYPE_LABELS[q.type]}
                    </strong>
                    <span className="chip">
                      Module {q.moduleNumber}: {q.moduleTitle}
                    </span>
                  </div>
                  <div
                    className="q-prompt"
                    style={{ marginBottom: 8 }}
                  >
                    <MathText text={q.promptHtml || q.promptText} />
                  </div>
                  <div style={{ fontSize: '0.9rem' }}>
                    Your answer: <strong>{userAns ?? 'Unanswered'}</strong> · Correct answer:{' '}
                    <strong>{q.correctLabel}</strong>
                    {q.answerSource === 'inferred_fallback' && (
                      <span style={{ marginLeft: 8, opacity: 0.75 }}>(Auto-verified key)</span>
                    )}
                    {q.note && <div style={{ marginTop: 4, fontSize: '0.8rem', opacity: 0.8 }}>Note: {q.note}</div>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </motion.div>
    );
  }

  if (!currentQ) {
    return (
      <div className="card">
        <p>No questions available for this selection.</p>
        <button className="btn" onClick={onExit}>
          Back
        </button>
      </div>
    );
  }

  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'relative' }}
    >
      {isPaused && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(13, 21, 22, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            zIndex: 60,
          }}
        >
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="card"
            style={{ maxWidth: 480, width: '100%', textAlign: 'center' }}
          >
            <span className="chip" style={{ marginBottom: 10 }}>
              {pauseReason === 'idle'
                ? 'Timer Paused (Inactivity Detected)'
                : pauseReason === 'tab'
                ? 'Timer Paused (Tab Inactive)'
                : 'Quiz Paused'}
            </span>
            <h2 style={{ margin: '6px 0 12px' }}>Do not stop now</h2>
            <p
              style={{
                fontSize: '1.02rem',
                fontStyle: 'italic',
                margin: '0 0 6px',
              }}
            >
              "{quote.text}"
            </p>
            <p
              style={{
                fontSize: '0.84rem',
                color: 'var(--md-sys-color-on-surface-variant)',
                margin: '0 0 20px',
              }}
            >
              {quote.source}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                onClick={() => {
                  lastActivityRef.current = Date.now();
                  setIsPaused(false);
                }}
              >
                <MaterialIcon name="play_arrow" size={16} filled /> Resume Quiz
              </button>
              <button className="btn" onClick={handleSaveAndPause}>
                Save &amp; Exit to Dashboard
              </button>
            </div>
          </motion.div>
        </div>
      )}

      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>{session.title}</h2>
          <span style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Question {currentIdx + 1} of {session.questions.length} · Answered {answeredCount}/
            {session.questions.length} · <span style={{ color: 'var(--md-sys-color-success)' }}>✓ Progress autosaved</span>
          </span>
          <div style={{ height: 6, borderRadius: 3, backgroundColor: 'var(--md-sys-color-surface-container-high)', overflow: 'hidden', marginTop: 8 }}>
            <div style={{ width: `${session.questions.length ? (answeredCount / session.questions.length) * 100 : 0}%`, height: '100%', backgroundColor: 'var(--md-sys-color-primary)', transition: 'width 0.25s ease' }} />
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip">
            <MaterialIcon name="timer" size={14} />
            {session.timed
              ? `Left: ${formatTime(remainingSeconds)}`
              : `Active: ${formatTime(elapsedSeconds)}`}
          </span>
          {timerFrozen && (
            <span className="chip chip-primary">
              <MaterialIcon name="pause_circle" size={14} filled />
              {isRevealed
                ? 'Timer paused — reviewing answer'
                : autoPauseReason === 'idle'
                  ? 'Auto-paused (idle)'
                  : 'Auto-paused'}
            </span>
          )}
          {onToggleAutoPause && (
            <button
              className={`btn ${autoPauseEnabled ? 'btn-tonal' : ''}`}
              onClick={onToggleAutoPause}
              data-tip="Auto-pause only stops the timer when the tab is hidden or you go idle"
            >
              <MaterialIcon name="pause_circle" size={14} filled={autoPauseEnabled} />
              Auto-pause: {autoPauseEnabled ? 'On' : 'Off'}
            </button>
          )}
          <button
            className="btn"
            onClick={() => {
              setPauseReason('manual');
              setQuote(getRandomMotivation());
              setIsPaused(true);
            }}
          >
            <MaterialIcon name="pause" size={14} filled /> Pause
          </button>
          <button className="btn btn-primary" onClick={() => handleSubmit()}>
            <MaterialIcon name="assignment_turned_in" size={15} /> Submit Quiz
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: passage ? 'repeat(auto-fit, minmax(320px, 1fr))' : '1fr',
          gap: 16,
          alignItems: 'start',
        }}
      >
        {passage && (
          <div className="card" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <span className="chip" style={{ marginBottom: 8 }}>
              Reading Passage
            </span>
            <h3 style={{ marginTop: 4 }}>{passage.title}</h3>
            <div
              className={`passage-body${isRevealed ? ' passage-revealed' : ''}`}
              style={{ fontSize: '0.96rem', lineHeight: 1.65 }}
              dangerouslySetInnerHTML={{ __html: passage.bodyHtml }}
            />
          </div>
        )}

        <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={currentQ.id}
          className="card"
          initial={{ opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip">{TYPE_LABELS[currentQ.type]}</span>
              <span className="chip" data-tip="Question difficulty">
                {currentQ.difficulty
                  ? currentQ.difficulty.charAt(0).toUpperCase() + currentQ.difficulty.slice(1)
                  : 'Medium'}
              </span>
              <span className="chip">
                Module {currentQ.moduleNumber}: {currentQ.moduleTitle}
              </span>
              {(() => {
                const s = questionStats?.get(currentQ.id);
                return s && s.seen > 0 ? (
                  <span className="chip">
                    Seen ×{s.seen} · <span style={{ color: 'var(--md-sys-color-success)' }}>✓{s.correct}</span>
                    {' / '}<span style={{ color: 'var(--md-sys-color-error)' }}>✗{s.seen - s.correct}</span>
                  </span>
                ) : null;
              })()}
              {currentQ.flagged && (
                <span className="chip chip-danger">⚑ Check</span>
              )}
              {currentQ.relationship && (
                <span className="chip">{currentQ.relationship.replace(/^Relationship:\s*/i, '')}</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" onClick={() => setWhiteboardOpen(true)} data-tip="Open whiteboard overlay">
                <MaterialIcon name="draw" size={15} /> Whiteboard
              </button>
              <button className="btn btn-tonal" onClick={handleGetHint} disabled={hintLoading}>
                <MaterialIcon name="lightbulb" size={15} />{hintLoading ? ' Thinking…' : ' AI Hint'}
              </button>
              <button
                className="btn"
                onClick={() =>
                  setFlagged((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                }
              >
                <MaterialIcon name="flag" size={15} filled={Boolean(flagged[currentQ.id])} /> {flagged[currentQ.id] ? 'Flagged' : 'Flag (F)'}
              </button>
            </div>
          </div>

          {hintText && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                backgroundColor: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
                fontSize: '0.88rem',
                marginBottom: 14,
              }}
            >
              <strong>Hint:</strong> <MathText text={hintText} markdown />
            </div>
          )}

          <div
            className="q-prompt"
            style={{ fontSize: '1.08rem', fontWeight: 500, marginBottom: 16 }}
          >
            {currentQ.type === 'comparison' && currentQ.comparisonValue1 && currentQ.comparisonValue2 ? (
            <ComparisonTable
              stem={currentQ.comparisonStem}
              value1={currentQ.comparisonValue1}
              value2={currentQ.comparisonValue2}
            />
          ) : (
            <MathText text={currentQ.promptHtml || currentQ.promptText} />
          )}
          </div>

          {currentQ.imageUrl && (
            <div style={{ marginBottom: 14 }}>
              <img
                src={currentQ.imageUrl}
                alt="Question diagram"
                onClick={() => setZoomedImage(currentQ.imageUrl!)}
                style={{
                  maxWidth: '100%', maxHeight: 320, borderRadius: 10, cursor: 'zoom-in',
                  border: '1px solid var(--md-sys-color-outline-variant)', background: '#fff',
                }}
              />
              <div style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-on-surface-variant)', marginTop: 4 }}>
                Tap image to zoom
              </div>
            </div>
          )}

          {currentQ.referenceImageUrl && (
            <div style={{ marginBottom: 14 }}>
              <button
                type="button"
                onClick={() => setZoomedImage(currentQ.referenceImageUrl!)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 8,
                  padding: '6px 12px 6px 8px', borderRadius: 12, cursor: 'zoom-in',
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
            </div>
          )}

          {isRevealed && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              className="card"
              style={{
                padding: '12px 14px',
                marginBottom: 14,
                backgroundColor: 'var(--md-sys-color-success-container)',
                color: 'var(--md-sys-color-on-success-container)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong>
                  Answer revealed: {currentQ.correctLabel}){' '}
                  <MathText text={currentQ.choices.find((c) => c.label === currentQ.correctLabel)?.text ?? ''} />
                </strong>
                <AiTutorChat key={currentQ.id} question={currentQ} settings={settings} studentName={studentName} />
              </div>
              {currentQ.answerSource === 'inferred_fallback' && (
                <div style={{ fontSize: '0.78rem', marginTop: 4, opacity: 0.8 }}>(Auto-verified key)</div>
              )}
              {currentQ.note && (
                <div style={{ fontSize: '0.8rem', marginTop: 4, opacity: 0.85 }}>Note: {currentQ.note}</div>
              )}
            </motion.div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {currentQ.choices.map((ch) => {
              const selected = (answers[currentQ.id] ?? '').toLowerCase() === ch.label.toLowerCase();
              const isCorrectChoice = ch.label.toLowerCase() === currentQ.correctLabel.toLowerCase();
              const showCorrect = (isRevealed && isCorrectChoice) || (!isRevealed && selected && isCorrectChoice);
              const showWrong = isRevealed && selected && !isCorrectChoice;
              return (
                <motion.button
                  key={ch.label}
                  whileTap={{ scale: 0.99 }}
                  onClick={() => !isRevealed && handleSelect(ch.label)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 14,
                    border: 'none',
                    backgroundColor: showCorrect
                      ? 'var(--md-sys-color-success-container)'
                      : showWrong
                      ? 'var(--md-sys-color-error-container)'
                      : selected
                      ? 'var(--md-sys-color-primary-container)'
                      : 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-on-surface)',
                    cursor: isRevealed ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: '0.96rem',
                    boxShadow: selected && !isRevealed ? '0 0 0 2px var(--md-sys-color-primary)' : 'none',
                  }}
                >
                  <span
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 10,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      flexShrink: 0,
                      backgroundColor: showCorrect
                        ? 'var(--md-sys-color-success)'
                        : showWrong
                        ? 'var(--md-sys-color-error)'
                        : selected
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-surface-card)',
                      color: showCorrect || showWrong || selected
                        ? '#fff'
                        : 'var(--md-sys-color-on-surface)',
                    }}
                  >
                    {ch.label}
                  </span>
                  <span><MathText text={ch.text} /></span>
                  {showCorrect && (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" style={{ marginLeft: 'auto' }}>
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </motion.button>
              );
            })}
          </div>

          <ExplanationPanel question={currentQ} settings={settings} studentName={studentName} />

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <MaterialIcon name="chevron_left" size={16} /> Previous
            </button>
            <div style={{ display: 'flex', gap: 8 }}>
              {!isRevealed && (
                <button
                  className="btn btn-tonal"
                  onClick={handleReveal}
                  data-tip="Show the correct answer now"
                >
                  <MaterialIcon name="check_circle" size={15} /> Reveal Answer
                </button>
              )}
              <button
                className="btn btn-primary"
                disabled={currentIdx === session.questions.length - 1}
                onClick={() =>
                  setCurrentIdx((i) => Math.min(session.questions.length - 1, i + 1))
                }
              >
                Next <MaterialIcon name="chevron_right" size={16} />
              </button>
            </div>
          </div>
        </motion.div>
        </AnimatePresence>
      </div>

      <Whiteboard open={whiteboardOpen} onClose={() => setWhiteboardOpen(false)} />

      {zoomedImage && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, cursor: 'zoom-out' }}
          onClick={() => setZoomedImage(null)}
        >
          <img src={zoomedImage} alt="Zoomed diagram" style={{ maxWidth: '100%', maxHeight: '100%', borderRadius: 10, background: '#fff' }} />
        </div>
      )}

      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>
            Question Navigator (Keys: A-D answer, Arrows move, F flag, R reveal, P pause)
          </div>
          <button
            className="btn btn-tonal"
            style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={() => {
              const n = session.questions.length;
              for (let step = 1; step <= n; step++) {
                const idx = (currentIdx + step) % n;
                if (!answers[session.questions[idx].id]) {
                  setCurrentIdx(idx);
                  return;
                }
              }
            }}
          >
            <MaterialIcon name="skip_next" size={14} /> Next unanswered
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {session.questions.map((q, idx) => {
            const isCurrent = idx === currentIdx;
            const picked = answers[q.id];
            const isCorrect = (picked ?? '').toLowerCase() === q.correctLabel.toLowerCase();
            const qRevealed = Boolean(revealed[q.id]);
            const diff = (q.difficulty ?? 'medium').toLowerCase();
            let bg = 'var(--md-sys-color-tertiary-container)';
            let fg = 'var(--md-sys-color-on-tertiary-container)';
            let bd = '1px solid #b98a19';
            if (qRevealed) {
              if (isCorrect) {
                bg = '#177a45'; fg = '#ffffff'; bd = '1px solid #0d5630';
              } else {
                bg = '#5c1a1f'; fg = '#ffd9dc'; bd = '1px solid #8f2b32';
              }
            } else if (picked && isCorrect) {
              bg = '#177a45'; fg = '#ffffff'; bd = '1px solid #0d5630';
            } else if (diff === 'easy') {
              bg = 'var(--md-sys-color-success-container)';
              fg = 'var(--md-sys-color-on-success-container)';
              bd = '1px solid var(--md-sys-color-success)';
            } else if (diff === 'hard') {
              bg = '#6b1f25'; fg = '#ffe2e4'; bd = '1px solid #8f2b32';
            }
            return (
              <button
                key={q.id}
                onClick={() => setCurrentIdx(idx)}
                title={`Question ${idx + 1} · ${diff}${qRevealed ? (isCorrect ? ' · correct' : ' · wrong') : picked && isCorrect ? ' · correct' : ''}`}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  border: isCurrent ? '2px solid var(--md-sys-color-primary)' : bd,
                  backgroundColor: bg,
                  color: fg,
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  position: 'relative',
                  boxShadow: isCurrent
                    ? '0 0 0 2px var(--md-sys-color-surface-card), 0 0 0 4px var(--md-sys-color-primary)'
                    : 'none',
                }}
              >
                {idx + 1}
                {flagged[q.id] && (
                  <span
                    style={{
                      position: 'absolute',
                      top: -3,
                      right: -3,
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      background: 'var(--md-sys-color-error)',
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 10, fontSize: '0.74rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
          <LegendItem color="var(--md-sys-color-success-container)" label="Easy" border="1px solid var(--md-sys-color-success)" />
          <LegendItem color="var(--md-sys-color-tertiary-container)" label="Medium" />
          <LegendItem color="#6b1f25" label="Hard" />
          <LegendItem color="#177a45" label="Correct" />
          <LegendItem color="#5c1a1f" label="Wrong after reveal" />
          <span>· Colours show difficulty until you reveal. Correct answers turn green, wrong ones dark red. Flagged gets a red dot.</span>
        </div>
      </div>

    </motion.div>
  );
}

function LegendItem({ color, label, border }: { color: string; label: string; border?: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span
        style={{
          width: 12,
          height: 12,
          borderRadius: 3,
          background: color,
          border: border ?? '1px solid rgba(127,127,127,0.35)',
          display: 'inline-block',
        }}
      />
      {label}
    </span>
  );
}

/** Per-lesson accuracy breakdown shown after a diagnostic session. */
function DiagnosticBreakdown({ session, answers }: { session: QuizSession; answers: Record<string, string> }) {
  const rows = useMemo(() => {
    const map = new Map<string, { title: string; moduleTitle: string; total: number; correct: number }>();
    for (const q of session.questions) {
      const key = `${q.moduleId}::${q.lesson ?? 'general'}`;
      const e = map.get(key) ?? {
        title: q.lessonTitle ?? 'General',
        moduleTitle: `Ch ${q.moduleNumber}: ${q.moduleTitle}`,
        total: 0, correct: 0,
      };
      e.total += 1;
      if (answers[q.id] === q.correctLabel) e.correct += 1;
      map.set(key, e);
    }
    return [...map.values()].sort((a, b) => a.correct / a.total - b.correct / b.total);
  }, [session.questions, answers]);

  if (rows.length === 0) return null;
  const overall = Math.round((rows.reduce((s, r) => s + r.correct, 0) / Math.max(1, rows.reduce((s, r) => s + r.total, 0))) * 100);

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Diagnostic Results — {overall}% overall</h3>
      <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
        Weakest lessons first. Focus your study plan on the red rows.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((r) => {
          const acc = Math.round((r.correct / r.total) * 100);
          const color = acc >= 80 ? 'var(--md-sys-color-success)' : acc >= 50 ? '#d9930d' : 'var(--md-sys-color-error)';
          return (
            <div key={r.title + r.moduleTitle} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ width: 210, fontSize: '0.82rem', flexShrink: 0 }}>
                {r.moduleTitle} · {r.title}
              </span>
              <div style={{ flex: 1, height: 10, borderRadius: 5, background: 'var(--md-sys-color-surface-container-highest)', overflow: 'hidden' }}>
                <div style={{ width: `${acc}%`, height: '100%', background: color, borderRadius: 5 }} />
              </div>
              <span style={{ fontSize: '0.8rem', width: 80, textAlign: 'right' }}>{acc}% ({r.correct}/{r.total})</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
