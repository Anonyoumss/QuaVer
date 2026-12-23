import type { PausedQuizState, QuizAttempt, StudyPlan, UserProfile } from '../types/gat';

export interface ReminderInput {
  pausedQuizzes: PausedQuizState[];
  attempts: QuizAttempt[];
  profile: UserProfile | null;
  plan: StudyPlan | null;
}

const MOTIVATION = [
  'Consistency beats intensity. One module today keeps the streak alive.',
  'Your future self is built by what you do when no one is watching.',
  'Small steps every day. That is how masters are made.',
  'The GAT does not care about your mood — it cares about your reps.',
  'Discipline is choosing what you want most over what you want now.',
  'Ten focused minutes beats an hour of distracted scrolling.',
  'You do not rise to the level of your goals. You fall to the level of your systems.',
  'Every question you skip today is a question that beats you tomorrow.',
];

/**
 * Pick the most relevant reminder for the user's current state.
 * Returns [title, body] or null when nothing is worth interrupting for.
 */
export function reminderFor(input: ReminderInput): [string, string] | null {
  const today = new Date().toISOString().slice(0, 10);
  const candidates: [string, string][] = [];

  // A paused test always wins — it is the most actionable reminder.
  if (input.pausedQuizzes.length > 0) {
    const n = input.pausedQuizzes.length;
    return [
      'Paused test waiting',
      `You have ${n} paused test${n === 1 ? '' : 's'} unfinished. Your future depends on this — this is your only chance. Resume it now.`,
    ];
  }

  const p = input.profile;
  const attemptedToday = input.attempts.some((a) => a.completedAt.slice(0, 10) === today);
  if (p && p.streakDays > 0 && !attemptedToday) {
    candidates.push([
      `Keep your ${p.streakDays}-day streak alive`,
      `One quiz today extends your streak to ${p.streakDays + 1} days. Do not break the chain.`,
    ]);
  }

  if (input.plan) {
    const due = input.plan.tasks.filter((t) => !t.completed && t.dateISO.slice(0, 10) <= today);
    if (due.length > 0) {
      candidates.push([
        'Your study plan is waiting',
        `${due.length} task${due.length === 1 ? '' : 's'} due or overdue. Your exam date is ${input.plan.examDate} — every rep counts.`,
      ]);
    }
  }

  const dayOfYear = Math.floor(
    (Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000
  );
  candidates.push(['QuaVer', MOTIVATION[dayOfYear % MOTIVATION.length]]);
  candidates.push(['QuaVer', MOTIVATION[(dayOfYear * 7 + 3) % MOTIVATION.length]]);

  return candidates[Math.floor(Math.random() * candidates.length)];
}

let lastFiredKey = '';

/** Fire a browser Notification if reminders are enabled and permission granted. */
export function maybeNotify(
  enabled: boolean | undefined,
  input: ReminderInput
): void {
  if (!enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }
  const msg = reminderFor(input);
  if (!msg) return;
  const key = `${msg[0]}|${new Date().toDateString()}`;
  if (key === lastFiredKey) return;
  lastFiredKey = key;
  try {
    const notif = { body: msg[1], icon: '/icon.svg', tag: 'quaver-reminder' };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(msg[0], notif))
        .catch(() => new Notification(msg[0], notif));
    } else {
      new Notification(msg[0], notif);
    }
  } catch {
    // Some browsers require a service worker for notifications; ignore failures.
  }
}
