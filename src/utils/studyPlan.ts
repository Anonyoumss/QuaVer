import { gatBank } from './quizGenerator';
import type {
  MistakeRecord,
  QuizAttempt,
  StudyPlan,
  StudyTask,
} from '../types/gat';

export function generateStudyPlan(
  examDateISO: string,
  dailyHours: number,
  attempts: QuizAttempt[] = [],
  mistakes: Record<string, MistakeRecord> = {},
  startDateISO?: string
): StudyPlan {
  const start = startDateISO ? new Date(startDateISO + 'T00:00:00') : new Date();
  start.setHours(0, 0, 0, 0);
  const today = new Date(start);
  const exam = new Date(examDateISO + 'T00:00:00');
  const diffMs = exam.getTime() - today.getTime();
  const totalDays = Math.max(3, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

  const completedModuleCounts: Record<string, number> = {};
  for (const att of attempts) {
    if (att.kind === 'module' && att.moduleId) {
      completedModuleCounts[att.moduleId] =
        (completedModuleCounts[att.moduleId] ?? 0) + 1;
    }
  }

  const tasks: StudyTask[] = [];
  const assignDay = (dayIdx: number, item: Omit<StudyTask, 'dayIndex' | 'dateISO'>) => {
    const clampedDay = Math.max(0, Math.min(totalDays - 1, dayIdx));
    const d = new Date(today);
    d.setDate(today.getDate() + clampedDay);
    tasks.push({
      ...item,
      dayIndex: clampedDay + 1,
      dateISO: d.toISOString().slice(0, 10),
    });
  };

  // Space Pass 1, Pass 2, Pass 3 evenly across the timeline (never same module twice in one day)
  const bandSize = Math.max(1, Math.floor(totalDays / 3));
  for (let pass = 1; pass <= 3; pass++) {
    const bandStart = (pass - 1) * bandSize;
    gatBank.modules.forEach((mod, idx) => {
      const alreadyDone = (completedModuleCounts[mod.id] ?? 0) >= pass;
      const dayOffset = Math.floor((idx / gatBank.modules.length) * bandSize);
      assignDay(bandStart + dayOffset, {
        id: `plan-mod-${mod.number}-p${pass}`,
        title: `Chapter ${mod.number}: ${mod.title} (Pass ${pass}/3)`,
        kind: 'module',
        targetId: mod.id,
        passNumber: pass,
        estimatedMinutes: 45,
        completed: alreadyDone,
      });
    });
  }

  // Interleave official 22-question quantitative sections
  const SECTION_COUNT = 14;
  for (let i = 1; i <= SECTION_COUNT; i++) {
    const dayIdx = Math.floor(((i - 1) / SECTION_COUNT) * totalDays);
    assignDay(dayIdx, {
      id: `plan-part-${i}`,
      title: `Official GAT Quant Section ${i} (22 Questions)`,
      kind: 'part22',
      targetId: String(i),
      estimatedMinutes: 25,
      completed: false,
    });
  }

  // Interleave full quantitative mocks
  const MOCK_COUNT = 8;
  for (let i = 1; i <= MOCK_COUNT; i++) {
    const dayIdx = Math.floor(((i - 1) / MOCK_COUNT) * totalDays);
    assignDay(dayIdx, {
      id: `plan-mock-${i}`,
      title: `Full Quantitative Mock ${i} (44 Questions)`,
      kind: 'mock44',
      targetId: String(i),
      estimatedMinutes: 50,
      completed: false,
    });
  }

  // Weekly flashcard formula reviews
  const flashSlots = Math.max(1, Math.floor(totalDays / 7));
  for (let f = 1; f <= flashSlots; f++) {
    const dayIdx = Math.floor(((f - 0.5) / flashSlots) * totalDays);
    assignDay(dayIdx, {
      id: `plan-flash-${f}`,
      title: `Formula Flashcard Review (FSRS)`,
      kind: 'flashcards',
      targetId: 'all',
      estimatedMinutes: 15,
      completed: false,
    });
  }

  // Adaptive Mistake Review tasks if user has logged mistakes
  const mistakeCount = Object.keys(mistakes).length;
  if (mistakeCount > 0) {
    const reviewSlots = Math.min(5, Math.max(1, Math.ceil(mistakeCount / 15)));
    for (let r = 1; r <= reviewSlots; r++) {
      const dayIdx = Math.floor((r / (reviewSlots + 1)) * totalDays);
      assignDay(dayIdx, {
        id: `plan-mistakes-${r}`,
        title: `Adaptive Mistake Review (${mistakeCount} missed Qs)`,
        kind: 'mistakes',
        targetId: 'all',
        estimatedMinutes: 20,
        completed: false,
      });
    }
  }

  tasks.sort((a, b) => a.dayIndex - b.dayIndex);

  return {
    examDate: examDateISO,
    startDate: today.toISOString().slice(0, 10),
    dailyHours,
    createdAt: new Date().toISOString(),
    generatedBy: 'spaced',
    tasks,
  };
}

import { callAi } from './ai';

/**
 * Robustly extracts a JSON array from an LLM response. Models sometimes wrap
 * output in prose/markdown or truncate it mid-string — try progressively
 * friendlier parses before giving up.
 */
function extractJsonArray(raw: string): unknown[] | null {
  let text = raw.replace(/```(?:json)?/gi, '').trim();

  // Fast path: the whole thing is valid JSON.
  try {
    const direct = JSON.parse(text);
    if (Array.isArray(direct)) return direct;
  } catch {
    /* fall through */
  }

  // Slice from the first '[' to the last ']' — handles leading/trailing prose
  // and truncated trailing objects.
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start !== -1 && end > start) {
    const slice = text.slice(start, end + 1);
    try {
      const arr = JSON.parse(slice);
      if (Array.isArray(arr)) return arr;
    } catch {
      /* try repairing truncation below */
    }
    // Repair a truncated tail: cut at the last complete object boundary.
    const lastBrace = slice.lastIndexOf('}');
    if (lastBrace > start) {
      try {
        const arr = JSON.parse(`${slice.slice(0, lastBrace + 1)}]`);
        if (Array.isArray(arr)) return arr;
      } catch {
        /* give up */
      }
    }
  }
  return null;
}

export async function generateAiStudyPlan(
  provider: 'gemini' | 'openai',
  model: string,
  apiKey: string,
  examDateISO: string,
  dailyHours: number,
  attempts: QuizAttempt[],
  mistakes: Record<string, MistakeRecord>,
  startDateISO?: string
): Promise<StudyPlan> {
  const basePlan = generateStudyPlan(examDateISO, dailyHours, attempts, mistakes, startDateISO);
  const planStartISO = startDateISO || new Date().toISOString().slice(0, 10);
  const todayISO = new Date().toISOString().slice(0, 10);
  const daysUntilExam = Math.max(
    1,
    Math.ceil(
      (new Date(examDateISO + 'T00:00:00').getTime() - new Date(planStartISO + 'T00:00:00').getTime()) /
        (1000 * 60 * 60 * 24)
    )
  );
  const summary = {
    today: todayISO,
    startDate: planStartISO,
    examDate: examDateISO,
    daysUntilExam,
    dailyHours,
    chapters: gatBank.modules.map((m) => ({ id: m.id, title: m.title, questions: m.questions.length })),
    completedAttempts: attempts.length,
    totalMistakes: Object.keys(mistakes).length,
    repeatMistakes: Object.values(mistakes).filter((m) => m.missCount >= 2).length,
  };

  const prompt = `You are an expert GAT Quantitative study coach. Today's real date is ${todayISO} — use it for all scheduling; do NOT assume any other year. The student is preparing for the Saudi GAT Quantitative section (official format: 22 questions in 25 minutes).

Student state: ${JSON.stringify(summary)}

HARD CONSTRAINTS:
- The plan MUST start on ${planStartISO} (dayIndex 1) and end on ${examDateISO} — that is exactly ${daysUntilExam} days. NEVER use a dayIndex greater than ${daysUntilExam}.
- Produce AT LEAST ${Math.min(daysUntilExam, 30)} tasks and cover EVERY dayIndex from 1 to ${daysUntilExam} with at least one task — do not stop early or skip days.
- Keep titles SHORT (under 60 characters) so the full JSON fits in one response.

Create a COMPLETE study plan covering EVERY day from the start date to the exam date — no artificial cap on the number of tasks. Return a JSON array of task objects, one per planned study session, with fields:
- dayIndex (number >=1, day 1 = ${planStartISO}; MUST be <= ${daysUntilExam})
- title (short descriptive string, under 60 chars)
- kind (one of "module" | "part22" | "mock44" | "mistakes" | "flashcards" | "lesson")
- targetId (module id like "mod-q1".."mod-q5", lesson id like "mod-q2:equations", or "all" for mistakes/flashcards)
- estimatedMinutes (number)

Distribute chapters across early days, interleave official sections and mocks through the middle, schedule flashcard reviews weekly, and reserve the final days for mocks and mistake review. Return ONLY a valid JSON array, no markdown, no commentary.`;

  const rawText = await callAi(provider, model, apiKey, prompt);

  const parsed = extractJsonArray(rawText) as Array<{
    dayIndex: number;
    title: string;
    kind: 'module' | 'part22' | 'mock44' | 'mistakes' | 'flashcards' | 'lesson';
    targetId: string;
    estimatedMinutes: number;
  }> | null;

  if (!parsed || parsed.length === 0) {
    return basePlan;
  }

  const start = new Date(planStartISO + 'T00:00:00');
  start.setHours(0, 0, 0, 0);
  const validKinds = new Set(['module', 'part22', 'mock44', 'mistakes', 'flashcards', 'lesson']);
  const aiTasks: StudyTask[] = parsed
    .filter((item) => item && typeof item.dayIndex === 'number')
    .map((item, idx) => {
      // Clamp dayIndex into [1, daysUntilExam] so a runaway model can't
      // schedule tasks years past the exam.
      const dayIndex = Math.max(1, Math.min(daysUntilExam, Math.round(item.dayIndex)));
      const d = new Date(start);
      d.setDate(start.getDate() + dayIndex - 1);
      return {
        id: `ai-task-${idx}-${Date.now()}`,
        dayIndex,
        dateISO: d.toISOString().slice(0, 10),
        title: String(item.title || 'Study task').slice(0, 90),
        kind: (validKinds.has(item.kind) ? item.kind : 'module') as StudyTask['kind'],
        targetId: String(item.targetId || 'mod-q1'),
        estimatedMinutes: Math.min(240, Math.max(5, Number(item.estimatedMinutes) || 35)),
        completed: false,
      };
    });

  // If the model returned too few tasks to cover the timeline, top up with
  // spaced-repetition tasks for any uncovered days so no day is empty.
  const covered = new Set(aiTasks.map((t) => t.dayIndex));
  if (aiTasks.length < Math.min(daysUntilExam, 60)) {
    const fallback = generateStudyPlan(examDateISO, dailyHours, attempts, mistakes, planStartISO);
    for (const ft of fallback.tasks) {
      if (!covered.has(ft.dayIndex) && aiTasks.length < daysUntilExam) {
        aiTasks.push({ ...ft, id: `ai-fill-${ft.id}`, completed: false });
        covered.add(ft.dayIndex);
      }
    }
    aiTasks.sort((a, b) => a.dayIndex - b.dayIndex);
  }

  return {
    examDate: examDateISO,
    startDate: start.toISOString().slice(0, 10),
    dailyHours,
    createdAt: new Date().toISOString(),
    generatedBy: 'ai',
    tasks: aiTasks,
  };
}

export function autoCheckPlanTasks(
  plan: StudyPlan | null,
  attempt: QuizAttempt
): StudyPlan | null {
  if (!plan) return null;
  let updated = false;
  const tasks = plan.tasks.map((t) => {
    if (t.completed || updated) return t;
    const match =
      (attempt.kind === 'module' && t.kind === 'module' && t.targetId === attempt.moduleId) ||
      (attempt.kind === 'part22' && t.kind === 'part22' && t.targetId === String(attempt.partIndex)) ||
      (attempt.kind === 'mock44' && t.kind === 'mock44' && t.targetId === String(attempt.mockIndex)) ||
      (attempt.kind === 'mistakes' && t.kind === 'mistakes') ||
      (attempt.kind === 'lesson' && t.kind === 'lesson' &&
        t.targetId === `${attempt.moduleId}:${attempt.lessonId}`);
    if (match) {
      updated = true;
      return { ...t, completed: true };
    }
    return t;
  });

  return updated ? { ...plan, tasks } : plan;
}
