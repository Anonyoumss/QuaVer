import type {
  AiKeyEntry,
  AppSettings,
  ChatMessage,
  FsrsCard,
  MistakeRecord,
  PausedQuizState,
  QuizAttempt,
  StudyPlan,
  UserProfile,
  VisualVersion,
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
  aiChats: 'quaver_ai_chats_v1',
  aiVisuals: 'quaver_ai_visuals_v1',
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
  aiChats?: Record<string, ChatMessage[]>;
  aiVisuals?: Record<string, VisualVersion[]>;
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

const ENV_GEMINI_KEY = import.meta.env.VITE_GEMINI_API_KEY ?? '';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  palette: 'teal',
  aiProvider: 'gemini',
  aiModel: DEFAULT_GEMINI_MODEL,
  // VITE_GEMINI_API_KEY lets a self-hosted build ship a preconfigured key;
  // anything saved in Settings always wins over this fallback.
  aiApiKey: ENV_GEMINI_KEY,
  aiKeys: ENV_GEMINI_KEY
    ? [{ id: 'env-primary', provider: 'gemini', model: DEFAULT_GEMINI_MODEL, apiKey: ENV_GEMINI_KEY }]
    : [],
  firebaseEnabled: false,
  remindersEnabled: false,
  autoPauseEnabled: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.settings);
    if (!raw) return { ...DEFAULT_SETTINGS, aiKeys: [...(DEFAULT_SETTINGS.aiKeys ?? [])] };
    const parsed = { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
    if (!parsed.aiModel || parsed.aiModel === 'gemini-1.5-flash') {
      parsed.aiModel =
        parsed.aiProvider === 'openai' ? DEFAULT_OPENAI_MODEL : DEFAULT_GEMINI_MODEL;
    }
    // Migrate older installs: a single legacy key becomes the first fallback entry.
    const rawKeys = Array.isArray(parsed.aiKeys) ? parsed.aiKeys : [];
    parsed.aiKeys = rawKeys
      .filter((k): k is AiKeyEntry => Boolean(k && typeof k.id === 'string' && typeof k.apiKey === 'string'))
      .map((k) => ({
        ...k,
        model: k.model || (k.provider === 'gemini' ? DEFAULT_GEMINI_MODEL : DEFAULT_OPENAI_MODEL),
      }));
    if (parsed.aiKeys.length === 0 && parsed.aiApiKey && parsed.aiApiKey.trim()) {
      parsed.aiKeys = [
        { id: 'primary', provider: parsed.aiProvider, model: parsed.aiModel, apiKey: parsed.aiApiKey },
      ];
    }
    if (parsed.aiKeys.length > 0) {
      const primary = parsed.aiKeys.find((k) => k.apiKey.trim()) ?? parsed.aiKeys[0];
      parsed.aiProvider = primary.provider;
      parsed.aiModel = primary.model;
      parsed.aiApiKey = primary.apiKey;
    }
    return parsed;
  } catch {
    return { ...DEFAULT_SETTINGS, aiKeys: [...(DEFAULT_SETTINGS.aiKeys ?? [])] };
  }
}

export function saveSettings(settings: AppSettings): void {
  const next: AppSettings = { ...settings, aiKeys: settings.aiKeys ? [...settings.aiKeys] : [] };
  const primary = next.aiKeys?.find((k) => k.apiKey.trim()) ?? next.aiKeys?.[0];
  if (primary) {
    next.aiProvider = primary.provider;
    next.aiModel = primary.model;
    next.aiApiKey = primary.apiKey;
  }
  localStorage.setItem(KEYS.settings, JSON.stringify(next));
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

/** Persisted AI tutor chat threads, keyed by question id. */
export function loadAiChats(): Record<string, ChatMessage[]> {
  try {
    const raw = localStorage.getItem(KEYS.aiChats);
    return raw ? (JSON.parse(raw) as Record<string, ChatMessage[]>) : {};
  } catch {
    return {};
  }
}

export function saveAiChats(chats: Record<string, ChatMessage[]>): void {
  localStorage.setItem(KEYS.aiChats, JSON.stringify(chats));
}

export function clearAiChat(questionId: string): void {
  const all = loadAiChats();
  delete all[questionId];
  saveAiChats(all);
}

/** Saved AI animated visuals, keyed by question id. */
export function loadAiVisuals(): Record<string, VisualVersion[]> {
  try {
    const raw = localStorage.getItem(KEYS.aiVisuals);
    const parsed = raw ? (JSON.parse(raw) as Record<string, VisualVersion[]>) : {};
    const clean: Record<string, VisualVersion[]> = {};
    for (const [qid, list] of Object.entries(parsed)) {
      if (Array.isArray(list)) {
        clean[qid] = list.filter((v) => v && typeof v.id === 'string' && typeof v.html === 'string');
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveAiVisuals(all: Record<string, VisualVersion[]>): void {
  localStorage.setItem(KEYS.aiVisuals, JSON.stringify(all));
}

export function getQuestionVisuals(questionId: string): VisualVersion[] {
  const list = loadAiVisuals()[questionId] ?? [];
  return [...list].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export function addAiVisual(version: VisualVersion): VisualVersion[] {
  const all = loadAiVisuals();
  const list = [version, ...(all[version.questionId] ?? []).filter((v) => v.id !== version.id)].slice(0, 25);
  all[version.questionId] = list;
  saveAiVisuals(all);
  return list;
}

/** Merge shared visuals into the local cache; newest first, no duplicates. */
export function mergeAiVisuals(questionId: string, incoming: VisualVersion[]): VisualVersion[] {
  const all = loadAiVisuals();
  const map = new Map<string, VisualVersion>();
  for (const v of all[questionId] ?? []) map.set(v.id, v);
  for (const v of incoming) {
    if (v && typeof v.id === 'string' && typeof v.html === 'string' && !map.has(v.id)) {
      map.set(v.id, v);
    }
  }
  const list = [...map.values()]
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
    .slice(0, 40);
  if (list.length > 0) {
    all[questionId] = list;
    saveAiVisuals(all);
  }
  return list;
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
    aiChats: loadAiChats(),
    aiVisuals: loadAiVisuals(),
  };
}

export function importAllData(bundle: ExportBundle): void {
  if (bundle.profile) saveProfile(bundle.profile);
  if (Array.isArray(bundle.attempts)) saveAttempts(bundle.attempts);
  if (bundle.mistakes) saveMistakes(bundle.mistakes);
  if (bundle.plan) savePlan(bundle.plan);
  if (Array.isArray(bundle.pausedQuizzes)) savePausedQuizzes(bundle.pausedQuizzes);
  if (bundle.fsrsCards) saveFsrsCards(bundle.fsrsCards);
  if (bundle.aiChats) saveAiChats(bundle.aiChats);
  if (bundle.aiVisuals) saveAiVisuals(bundle.aiVisuals);
}
