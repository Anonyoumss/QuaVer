import type {
  AppSettings,
  FsrsCard,
  MistakeRecord,
  PausedQuizState,
  QuizAttempt,
  StudyPlan,
  UserProfile,
} from '../types/gat';
import { DEFAULT_GEMINI_MODEL, DEFAULT_OPENAI_MODEL } from './ai';

const KEYS = {
  profile: 'quaver_profile_v1',
  attempts: 'quaver_attempts_v1',
  mistakes: 'quaver_mistakes_v1',
  plan: 'quaver_plan_v1',
  paused: 'quaver_paused_quiz_v1',
  pausedList: 'quaver_paused_quizzes_v2',
  settings: 'quaver_settings_v1',
  deviceId: 'quaver_device_id_v1',
  fsrs: 'quaver_fsrs_v1',
};

export interface ExportBundle {
  version: 2;
  exportedAt: string;
  profile: UserProfile | null;
  attempts: QuizAttempt[];
  mistakes: Record<string, MistakeRecord>;
  plan: StudyPlan | null;
  pausedQuizzes?: PausedQuizState[];
  fsrsCards?: Record<string, FsrsCard>;
}

/** Stable anonymous device id used as the cloud-sync key. */
export function deviceId(): string {
  if (typeof window === 'undefined') return 'ssr';
  let id = localStorage.getItem(KEYS.deviceId);
  if (!id) {
    id = `dev-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(KEYS.deviceId, id);
  }
  return id;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  palette: 'teal',
  aiProvider: 'gemini',
  aiModel: DEFAULT_GEMINI_MODEL,
  // VITE_GEMINI_API_KEY lets a self-hosted build ship a preconfigured key;
  // anything saved in Settings always wins over this fallback.
  aiApiKey: import.meta.env.VITE_GEMINI_API_KEY ?? '',
  githubToken: '',
  githubGistId: '',
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? '',
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '',
  remindersEnabled: false,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.settings);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
    // Migrate older installs: if the stored key is empty, fall back to the env key.
    if (!parsed.aiApiKey && DEFAULT_SETTINGS.aiApiKey) {
      parsed.aiApiKey = DEFAULT_SETTINGS.aiApiKey;
    }
    if (!parsed.aiModel || parsed.aiModel === 'gemini-1.5-flash') {
      parsed.aiModel =
        parsed.aiProvider === 'openai' ? DEFAULT_OPENAI_MODEL : DEFAULT_GEMINI_MODEL;
    }
    return parsed;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(KEYS.settings, JSON.stringify(settings));
}

export function loadPausedQuiz(): PausedQuizState | null {
  try {
    const raw = localStorage.getItem(KEYS.paused);
    return raw ? (JSON.parse(raw) as PausedQuizState) : null;
  } catch {
    return null;
  }
}

export function savePausedQuiz(state: PausedQuizState | null): void {
  // Legacy single-slot key — kept in sync for backwards compatibility.
  if (!state) {
    localStorage.removeItem(KEYS.paused);
  } else {
    localStorage.setItem(KEYS.paused, JSON.stringify(state));
  }
}

/** Multiple simultaneous paused quizzes (test log). */
export function loadPausedQuizzes(): PausedQuizState[] {
  try {
    const raw = localStorage.getItem(KEYS.pausedList);
    if (raw) return JSON.parse(raw) as PausedQuizState[];
    // Migrate the legacy single slot.
    const legacy = loadPausedQuiz();
    return legacy ? [legacy] : [];
  } catch {
    return [];
  }
}

export function savePausedQuizzes(list: PausedQuizState[]): void {
  localStorage.setItem(KEYS.pausedList, JSON.stringify(list));
  // Keep the legacy single slot pointing at the most recent pause.
  savePausedQuiz(list[0] ?? null);
}

export function upsertPausedQuiz(state: PausedQuizState): PausedQuizState[] {
  const list = loadPausedQuizzes().filter((p) => p.session.id !== state.session.id);
  list.unshift(state);
  savePausedQuizzes(list);
  return list;
}

export function removePausedQuiz(sessionId: string): PausedQuizState[] {
  const list = loadPausedQuizzes().filter((p) => p.session.id !== sessionId);
  savePausedQuizzes(list);
  return list;
}

export function loadProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(KEYS.profile);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function saveProfile(profile: UserProfile): void {
  localStorage.setItem(KEYS.profile, JSON.stringify(profile));
}

export function loadAttempts(): QuizAttempt[] {
  try {
    const raw = localStorage.getItem(KEYS.attempts);
    return raw ? (JSON.parse(raw) as QuizAttempt[]) : [];
  } catch {
    return [];
  }
}

export function saveAttempts(attempts: QuizAttempt[]): void {
  localStorage.setItem(KEYS.attempts, JSON.stringify(attempts));
}

export function loadMistakes(): Record<string, MistakeRecord> {
  try {
    const raw = localStorage.getItem(KEYS.mistakes);
    return raw ? (JSON.parse(raw) as Record<string, MistakeRecord>) : {};
  } catch {
    return {};
  }
}

export function saveMistakes(mistakes: Record<string, MistakeRecord>): void {
  localStorage.setItem(KEYS.mistakes, JSON.stringify(mistakes));
}

export function loadPlan(): StudyPlan | null {
  try {
    const raw = localStorage.getItem(KEYS.plan);
    return raw ? (JSON.parse(raw) as StudyPlan) : null;
  } catch {
    return null;
  }
}

export function savePlan(plan: StudyPlan): void {
  localStorage.setItem(KEYS.plan, JSON.stringify(plan));
}

export function loadFsrsCards(): Record<string, FsrsCard> {
  try {
    const raw = localStorage.getItem(KEYS.fsrs);
    return raw ? (JSON.parse(raw) as Record<string, FsrsCard>) : {};
  } catch {
    return {};
  }
}

export function saveFsrsCards(cards: Record<string, FsrsCard>): void {
  localStorage.setItem(KEYS.fsrs, JSON.stringify(cards));
}

export function exportAllData(): ExportBundle {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: loadProfile(),
    attempts: loadAttempts(),
    mistakes: loadMistakes(),
    plan: loadPlan(),
    pausedQuizzes: loadPausedQuizzes(),
    fsrsCards: loadFsrsCards(),
  };
}

export function importAllData(bundle: ExportBundle): void {
  if (bundle.profile) saveProfile(bundle.profile);
  if (Array.isArray(bundle.attempts)) saveAttempts(bundle.attempts);
  if (bundle.mistakes) saveMistakes(bundle.mistakes);
  if (bundle.plan) savePlan(bundle.plan);
  if (Array.isArray(bundle.pausedQuizzes)) savePausedQuizzes(bundle.pausedQuizzes);
  if (bundle.fsrsCards) saveFsrsCards(bundle.fsrsCards);
}
