import type { FsrsCard } from '../types/gat';

/**
 * FSRS-5 spaced repetition (open-spaced-repetition/awesome-fsrs spec).
 * Ratings: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy.
 * Time unit: days. All weights are the published FSRS-5 defaults.
 */

export const FSRS_W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
] as const;

const S_MIN = 0.01;
const S_MAX = 36500;
const DECAY = -0.5;
const FACTOR = 19 / 81; // so R(S, S) = 0.9
const DAY_MS = 24 * 60 * 60 * 1000;

export type Grade = 1 | 2 | 3 | 4;
export const GRADE_LABELS: Record<Grade, string> = {
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy',
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clampD = (d: number) => clamp(d, 1, 10);

/** Probability of recall `t` days after review at stability `s`. */
export function retrievability(tDays: number, s: number): number {
  return Math.pow(1 + (FACTOR * Math.max(0, tDays)) / Math.max(S_MIN, s), DECAY);
}

/** Days until retrievability drops to `retention`. */
export function intervalForRetention(s: number, retention: number): number {
  return (s / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
}

function initDifficulty(g: Grade): number {
  return clampD(FSRS_W[4] - Math.exp(FSRS_W[5] * (g - 1)) + 1);
}

function nextDifficulty(d: number, g: Grade): number {
  const delta = -FSRS_W[6] * (g - 3);
  const damped = d + (delta * (10 - d)) / 9;
  return clampD(FSRS_W[7] * initDifficulty(4) + (1 - FSRS_W[7]) * damped);
}

/** Apply one review grade to a card state; returns the next card. */
export function reviewCard(card: FsrsCard | null, grade: Grade, now: Date = new Date()): FsrsCard {
  const elapsedDays = card?.lastReview
    ? Math.max(0, (now.getTime() - new Date(card.lastReview).getTime()) / DAY_MS)
    : 0;

  if (!card || card.reps === 0) {
    // First review: seed from the grade.
    const s = Math.max(S_MIN, FSRS_W[grade - 1]);
    const d = initDifficulty(grade);
    return finish(s, d, grade, card, now, elapsedDays);
  }

  const S = Math.max(S_MIN, card.stability);
  const D = clampD(card.difficulty);
  const R = retrievability(elapsedDays, S);

  let newS: number;
  if (elapsedDays === 0) {
    // Same-day (short-term) update.
    newS = clamp(S * Math.exp(FSRS_W[17] * (grade - 3 + FSRS_W[18])), S_MIN, S_MAX);
  } else if (grade === 1) {
    // Post-lapse stability, capped near previous stability.
    const cap = S * Math.exp(-FSRS_W[17] * FSRS_W[18]);
    const sFail =
      FSRS_W[11] * Math.pow(D, -FSRS_W[12]) *
      (Math.pow(S + 1, FSRS_W[13]) - 1) *
      Math.exp(FSRS_W[14] * (1 - R));
    newS = clamp(Math.min(sFail, cap), S_MIN, S_MAX);
  } else {
    const hardPenalty = grade === 2 ? FSRS_W[15] : 1;
    const easyBonus = grade === 4 ? FSRS_W[16] : 1;
    newS = clamp(
      S * (1 + Math.exp(FSRS_W[8]) * (11 - D) * Math.pow(S, -FSRS_W[9]) *
        (Math.exp(FSRS_W[10] * (1 - R)) - 1) * hardPenalty * easyBonus),
      S_MIN,
      S_MAX
    );
  }

  const newD = nextDifficulty(D, grade);
  return finish(newS, newD, grade, card, now, elapsedDays);
}

function finish(
  s: number,
  d: number,
  grade: Grade,
  prev: FsrsCard | null,
  now: Date,
  _elapsedDays: number
): FsrsCard {
  // Target retention per grade: Again relearns quickly, Easy aims lower.
  const retention = grade === 1 ? 0.9 : grade === 2 ? 0.92 : grade === 3 ? 0.9 : 0.85;
  let days = intervalForRetention(s, retention);
  if (grade === 1) days = Math.min(days, 1 / 24); // ~1 hour relearn step
  days = clamp(days, grade === 1 ? 10 / (24 * 60) : 0.5, 365);
  const due = new Date(now.getTime() + days * DAY_MS);
  return {
    id: prev?.id ?? '',
    difficulty: d,
    stability: s,
    reps: (prev?.reps ?? 0) + 1,
    lapses: (prev?.lapses ?? 0) + (grade === 1 && (prev?.reps ?? 0) > 0 ? 1 : 0),
    due: due.toISOString(),
    lastReview: now.toISOString(),
  };
}

/** Derive a grade from quiz performance for automatic card updates. */
export function gradeFromResult(correct: boolean, wasRepeat: boolean): Grade {
  if (!correct) return 1;
  return wasRepeat ? 3 : 4;
}

/** Cards due for review right now. */
export function dueCards(cards: Record<string, FsrsCard>, now: Date = new Date()): FsrsCard[] {
  const t = now.getTime();
  return Object.values(cards)
    .filter((c) => new Date(c.due).getTime() <= t)
    .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
}
