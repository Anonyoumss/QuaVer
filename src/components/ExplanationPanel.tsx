import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { AppSettings, Question } from '../types/gat';
import { MathText } from './MathText';
import { MaterialIcon } from './common/MaterialIcon';
import { AnimatedVisual } from './AnimatedVisual';

interface Props {
  question: Question;
  settings: AppSettings;
  studentName?: string;
}

/**
 * Step-by-step animated explanation: reveals each LaTeX step in order with
 * motion animation. The colourful Animated Visual section lives beside it.
 */
export function ExplanationPanel({ question, settings, studentName }: Props) {
  const steps = useMemo(() => {
    const s = question.explanationSteps?.length
      ? question.explanationSteps
      : question.explanation
        ? [question.explanation]
        : [];
    return s.filter((x) => x.trim().length > 0);
  }, [question]);

  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [auto, setAuto] = useState(false);

  return (
    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      {steps.length > 0 && (
        <div>
          <button className="btn btn-tonal" style={{ fontSize: '0.85rem' }} onClick={() => { setOpen((v) => !v); setStepIdx(0); setAuto(false); }}>
            <MaterialIcon name="auto_stories" size={16} />
            {open ? ' Hide Steps' : ' Step-by-Step'}
          </button>
        </div>
      )}

      <AnimatedVisual question={question} settings={settings} studentName={studentName} />

      <AnimatePresence>
        {open && steps.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            style={{ overflow: 'hidden' }}
          >
            <div className="card" style={{ marginTop: 10, padding: '14px 16px', backgroundColor: 'var(--md-sys-color-surface-container-low)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <MaterialIcon name="auto_stories" size={16} />
                <strong style={{ fontSize: '0.85rem' }}>Solution Steps</strong>
                <span style={{ flex: 1 }} />
                {steps.length > 1 && (
                  <button className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '3px 8px' }} onClick={() => setAuto((v) => !v)}>
                    {auto ? 'Pause' : 'Auto-play'}
                  </button>
                )}
              </div>

              {/* Progress dots */}
              {steps.length > 1 && (
                <div style={{ display: 'flex', gap: 5, marginBottom: 10, flexWrap: 'wrap' }}>
                  {steps.map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setStepIdx(i)}
                      style={{
                        width: 10, height: 10, borderRadius: '50%', border: 'none', cursor: 'pointer',
                        background: i <= stepIdx ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline-variant)',
                      }}
                    />
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 60 }}>
                {steps.slice(0, stepIdx + 1).map((s, i) => (
                  <motion.div
                    key={`${question.id}-step-${i}`}
                    initial={{ opacity: 0, x: -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3 }}
                    style={{
                      padding: '10px 12px', borderRadius: 10,
                      background: i === stepIdx ? 'var(--md-sys-color-primary-container)' : 'var(--md-sys-color-surface-container-high)',
                      fontSize: '0.9rem', lineHeight: 1.7,
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--md-sys-color-primary)', marginRight: 6 }}>STEP {i + 1}</span>
                    <MathText text={s} />
                  </motion.div>
                ))}
              </div>

              {steps.length > 1 && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button className="btn btn-ghost" disabled={stepIdx === 0} onClick={() => setStepIdx((i) => Math.max(0, i - 1))}>
                    <MaterialIcon name="chevron_left" size={16} /> Back
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={stepIdx >= steps.length - 1}
                    onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
                  >
                    Next <MaterialIcon name="chevron_right" size={16} />
                  </button>
                  {stepIdx < steps.length - 1 && (
                    <button className="btn btn-ghost" onClick={() => setStepIdx(steps.length - 1)}>Show all</button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Auto-play timer */}
      <AutoPlay active={auto && open} stepIdx={stepIdx} max={steps.length - 1} onTick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))} />
    </div>
  );
}

function AutoPlay({ active, stepIdx, max, onTick }: { active: boolean; stepIdx: number; max: number; onTick: () => void }) {
  useEffect(() => {
    if (!active || stepIdx >= max) return;
    const t = window.setTimeout(onTick, 2600);
    return () => window.clearTimeout(t);
  }, [active, stepIdx, max, onTick]);
  return null;
}
