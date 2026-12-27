import bankRaw from '../data/quantBank.json';
import flashcardsRaw from '../data/flashcards.json';
import type {
  FlashcardDeck,
  GatBank,
  GatModule,
  Passage,
  Question,
  QuestionType,
  QuizAttempt,
  QuizSession,
} from '../types/gat';

export const gatBank = bankRaw as unknown as GatBank;
export const flashcardDeck = flashcardsRaw as unknown as FlashcardDeck;

export const allPassagesById: Record<string, Passage> = {};
export const allQuestions: Question[] = [];
export const questionsById: Record<string, Question> = {};

for (const mod of gatBank.modules) {
  for (const p of mod.passages) {
    allPassagesById[p.id] = p;
  }
  for (const q of mod.questions) {
    if (!questionsById[q.id]) {
      allQuestions.push(q);
      questionsById[q.id] = q;
    }
  }
}

export const TYPE_LABELS: Record<QuestionType, string> = {
  mcq: 'Multiple Choice',
  comparison: 'Quantitative Comparison',
};

export function getModuleById(moduleId: string): GatModule | undefined {
  return gatBank.modules.find((m) => m.id === moduleId);
}

export function buildModuleQuiz(
  moduleId: string,
  timed: boolean,
  typeFilter?: QuestionType
): QuizSession {
  const mod = getModuleById(moduleId);
  if (!mod) {
    throw new Error(`Module not found: ${moduleId}`);
  }
  const questions = typeFilter
    ? mod.questions.filter((q) => q.type === typeFilter)
    : mod.questions;

  const passagesById: Record<string, Passage> = {};
  for (const p of mod.passages) {
    passagesById[p.id] = p;
  }

  return {
    id: `mod-${mod.number}-${typeFilter ?? 'all'}-${Date.now()}`,
    title: typeFilter
      ? `Chapter ${mod.number}: ${TYPE_LABELS[typeFilter]}`
      : `Chapter ${mod.number}: ${mod.title}`,
    subtitle: `${questions.length} questions · ${timed ? 'Timed' : 'Untimed'}`,
    kind: typeFilter ? 'module_type' : 'module',
    moduleId: mod.id,
    typeFilter,
    timed,
    secondsPerQuestion: 60,
    questions,
    passagesById,
  };
}

/** Practice a single lesson (sub-topic) inside a chapter. */
export function buildLessonQuiz(
  moduleId: string,
  lessonId: string,
  timed: boolean
): QuizSession {
  const mod = getModuleById(moduleId);
  const lessonTitle =
    mod?.lessons?.find((l) => l.id === lessonId)?.title ?? lessonId;
  const questions = (mod?.questions ?? []).filter((q) => q.lesson === lessonId);
  return {
    id: `lesson-${moduleId}-${lessonId}-${Date.now()}`,
    title: `${mod ? `Ch ${mod.number} · ` : ''}${lessonTitle}`,
    subtitle: `${questions.length} questions · ${timed ? 'Timed' : 'Untimed'}`,
    kind: 'lesson',
    moduleId,
    lessonId,
    timed,
    secondsPerQuestion: 60,
    questions,
    passagesById: {},
  };
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = arr.slice();
  let s = seed || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Official Qiyas GAT Quantitative section: 22 questions in 25 minutes.
 * Distribution per section:
 *   ~40% Arithmetic / Foundations / Logic (9 Qs)
 *   ~24% Geometry (5 Qs)
 *   ~23% Algebra (5 Qs)
 *   ~13% Data Analysis (3 Qs)
 *   with 4–5 Quantitative Comparison items mixed across those topics.
 */
export function buildPart22(partIndex: number, timed: boolean): QuizSession {
  const takeFromPool = (pool: Question[], count: number, offset: number, used: Set<string>): Question[] => {
    const out: Question[] = [];
    if (pool.length === 0) return out;
    let i = 0;
    while (out.length < count && i < pool.length * 2) {
      const q = pool[(offset + i * 5) % pool.length];
      i++;
      if (used.has(q.id)) continue;
      used.add(q.id);
      out.push(q);
    }
    return out;
  };

  const used = new Set<string>();
  const arithLogic = allQuestions.filter((q) => q.topic === 'foundations' || q.topic === 'logic');
  const geom = allQuestions.filter((q) => q.topic === 'geometry');
  const alg = allQuestions.filter((q) => q.topic === 'algebra');
  const data = allQuestions.filter((q) => q.topic === 'data_analysis');
  const comps = allQuestions.filter((q) => q.type === 'comparison');

  // Seed ~4 comparisons first, then fill topic quotas to hit exact Qiyas ratios.
  const pickedComps = takeFromPool(comps, 4, partIndex * 4, used);
  const compCountByBucket = {
    arithLogic: pickedComps.filter((q) => q.topic === 'foundations' || q.topic === 'logic').length,
    geom: pickedComps.filter((q) => q.topic === 'geometry').length,
    alg: pickedComps.filter((q) => q.topic === 'algebra').length,
    data: pickedComps.filter((q) => q.topic === 'data_analysis').length,
  };

  const questions = seededShuffle([
    ...pickedComps,
    ...takeFromPool(arithLogic.filter((q) => q.type !== 'comparison'), Math.max(0, 9 - compCountByBucket.arithLogic), partIndex * 9, used),
    ...takeFromPool(geom.filter((q) => q.type !== 'comparison'), Math.max(0, 5 - compCountByBucket.geom), partIndex * 5, used),
    ...takeFromPool(alg.filter((q) => q.type !== 'comparison'), Math.max(0, 5 - compCountByBucket.alg), partIndex * 5, used),
    ...takeFromPool(data.filter((q) => q.type !== 'comparison'), Math.max(0, 3 - compCountByBucket.data), partIndex * 3, used),
  ], partIndex + 17);

  // Top up to 22 if any bucket was short.
  if (questions.length < 22) {
    questions.push(...takeFromPool(allQuestions, 22 - questions.length, partIndex * 11, used));
  }

  return {
    id: `part22-${partIndex + 1}-${Date.now()}`,
    title: `GAT Quantitative Section ${partIndex + 1}`,
    subtitle: `22 questions · Official Qiyas split · ${timed ? '25 min' : 'Untimed'}`,
    kind: 'part22',
    partIndex: partIndex + 1,
    timed,
    secondsPerQuestion: Math.round(1500 / 22), // ~68s per question over 25 min
    questions: questions.slice(0, 22),
    passagesById: allPassagesById,
  };
}

/** Full Quantitative mock: two official sections worth (44 questions). */
export function buildMock44(mockIndex: number, timed: boolean): QuizSession {
  const partA = buildPart22(mockIndex * 2, timed);
  const partB = buildPart22(mockIndex * 2 + 1, timed);
  const seen = new Set<string>();
  const questions = [...partA.questions, ...partB.questions].filter((q) => {
    if (seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });
  return {
    id: `mock44-${mockIndex + 1}-${Date.now()}`,
    title: `Full Quantitative Mock ${mockIndex + 1}`,
    subtitle: `${questions.length} questions · ${timed ? '50 min' : 'Untimed'}`,
    kind: 'mock44',
    mockIndex: mockIndex + 1,
    timed,
    secondsPerQuestion: Math.round(3000 / Math.max(1, questions.length)),
    questions,
    passagesById: allPassagesById,
  };
}

/**
 * Diagnostic test: up to `perLesson` questions from EVERY lesson in scope.
 * scope: 'all' | chapter moduleId | `${moduleId}:${lessonId}`
 */
export function buildDiagnosticQuiz(
  scope: string,
  perLesson = 5,
  seed = Date.now()
): QuizSession {
  let pool = allQuestions;
  let scopeLabel = 'Full Diagnostic';
  if (scope.includes(':')) {
    const [modId, lessonId] = scope.split(':');
    pool = allQuestions.filter((q) => q.moduleId === modId && q.lesson === lessonId);
    const mod = getModuleById(modId);
    const les = mod?.lessons?.find((l) => l.id === lessonId);
    scopeLabel = `${mod ? `Ch ${mod.number} · ` : ''}${les?.title ?? lessonId}`;
  } else if (scope !== 'all') {
    pool = allQuestions.filter((q) => q.moduleId === scope);
    const mod = getModuleById(scope);
    scopeLabel = `Diagnostic: ${mod ? `Chapter ${mod.number} ${mod.title}` : scope}`;
  }

  // Group by lesson, sample up to perLesson each.
  const byLesson = new Map<string, Question[]>();
  for (const q of pool) {
    const key = `${q.moduleId}::${q.lesson ?? 'general'}`;
    if (!byLesson.has(key)) byLesson.set(key, []);
    byLesson.get(key)!.push(q);
  }
  const questions: Question[] = [];
  for (const group of byLesson.values()) {
    questions.push(...seededShuffle(group, seed).slice(0, perLesson));
  }
  const ordered = seededShuffle(questions, seed + 1);

  return {
    id: `diagnostic-${scope}-${Date.now()}`,
    title: scopeLabel,
    subtitle: `${ordered.length} questions · ${perLesson} per lesson · Untimed`,
    kind: 'diagnostic',
    timed: false,
    secondsPerQuestion: 60,
    questions: ordered,
    passagesById: allPassagesById,
  };
}

/** Rebuild an equivalent quiz session from a stored attempt (for "Retake"). */
export function buildRetakeSession(attempt: QuizAttempt, timed: boolean): QuizSession {
  switch (attempt.kind) {
    case 'module':
      return buildModuleQuiz(attempt.moduleId ?? '', timed);
    case 'module_type':
      return buildModuleQuiz(attempt.moduleId ?? '', timed, attempt.typeFilter);
    case 'lesson':
      return buildLessonQuiz(attempt.moduleId ?? '', attempt.lessonId ?? '', timed);
    case 'part22':
      return buildPart22(Math.max(0, (attempt.partIndex ?? 1) - 1), timed);
    case 'mock44':
      return buildMock44(Math.max(0, (attempt.mockIndex ?? 1) - 1), timed);
    case 'diagnostic':
      return buildDiagnosticQuiz('all', 5);
    case 'mistakes':
    case 'review':
    case 'free_practice':
      return buildMistakeQuiz(Object.keys(attempt.answers ?? {}), timed, false);
  }
}

/** Build a Free Practice session from filtered questions (preserves caller order). */
export function buildFreePracticeQuiz(questions: Question[], title = 'Free Practice'): QuizSession {
  return {
    id: `free-${Date.now()}`,
    title,
    subtitle: `${questions.length} questions · Untimed · Instant feedback`,
    kind: 'free_practice',
    timed: false,
    secondsPerQuestion: 90,
    questions,
    passagesById: allPassagesById,
  };
}

export function buildMistakeQuiz(
  questionIds: string[],
  timed: boolean,
  repeatOnly: boolean
): QuizSession {
  const questions = questionIds
    .map((id) => questionsById[id])
    .filter((q): q is Question => Boolean(q));

  return {
    id: `mistakes-${repeatOnly ? 'repeat' : 'all'}-${Date.now()}`,
    title: repeatOnly ? 'Repeat Mistakes Review' : 'Mistake Notebook Quiz',
    subtitle: `${questions.length} questions · ${timed ? 'Timed' : 'Untimed'}`,
    kind: 'mistakes',
    timed,
    secondsPerQuestion: 60,
    questions,
    passagesById: allPassagesById,
  };
}

/** FSRS review session: questions whose cards are currently due. */
export function buildFsrsQuiz(
  questionIds: string[],
  timed: boolean
): QuizSession {
  const questions = questionIds
    .map((id) => questionsById[id])
    .filter((q): q is Question => Boolean(q));
  return {
    id: `fsrs-${Date.now()}`,
    title: 'FSRS Review — Due Cards',
    subtitle: `${questions.length} questions due for review · ${timed ? 'Timed' : 'Untimed'}`,
    kind: 'review',
    timed,
    secondsPerQuestion: 60,
    questions,
    passagesById: allPassagesById,
  };
}

/**
 * Test Night Review: a focused 24-question session weighted toward the
 * questions you miss most, get wrong most often, and have practiced least.
 */
export function buildReviewQuiz(
  attempts: QuizAttempt[],
  mistakes: Record<string, import('../types/gat').MistakeRecord>,
  timed: boolean
): QuizSession {
  const stats = new Map<string, { seen: number; correct: number }>();
  for (const attempt of attempts) {
    for (const [qid, label] of Object.entries(attempt.answers ?? {})) {
      const q = questionsById[qid];
      if (!q) continue;
      const s = stats.get(qid) ?? { seen: 0, correct: 0 };
      s.seen += 1;
      if (label === q.correctLabel) s.correct += 1;
      stats.set(qid, s);
    }
  }

  const scored = allQuestions.map((q) => {
    const s = stats.get(q.id) ?? { seen: 0, correct: 0 };
    const miss = mistakes[q.id]?.missCount ?? 0;
    const accuracy = s.seen ? s.correct / s.seen : 0;
    // Higher = more worth reviewing.
    const score =
      miss * 3 +
      (s.seen ? (1 - accuracy) * 2 : 0) +
      Math.max(0, 3 - s.seen) * 0.8 +
      (q.flagged ? 0.5 : 0);
    return { q, score, seen: s.seen, correct: s.correct, miss };
  });

  scored.sort((a, b) => b.score - a.score || a.q.number - b.q.number);
  const picked = scored.slice(0, 24).map((x) => x.q);

  return {
    id: `review-${Date.now()}`,
    title: 'Test Night Review',
    subtitle: `${picked.length} questions · weakest + least practiced · ${timed ? 'Timed' : 'Untimed'}`,
    kind: 'review',
    timed,
    secondsPerQuestion: 60,
    questions: picked,
    passagesById: allPassagesById,
  };
}
