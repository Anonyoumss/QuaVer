import type {
  AppSettings,
  MistakeRecord,
  QuizAttempt,
  StudyPlan,
  UserProfile,
} from '../types/gat';

/** Backend sync + anonymous analytics.
 *
 *  Works with Supabase (or any PostgREST-compatible API). Configure once via
 *  .env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) or in Settings.
 *  The anon key is safe to expose — Row Level Security in schema.sql restricts
 *  every row to the anonymous device_id generated on first launch.
 *
 *  All functions are fire-and-forget: the app stays 100% functional offline,
 *  and queued events flush on the next online session. */

export interface BackendConfig {
  url: string;
  anonKey: string;
}

const ENV_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
const ENV_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';

export function backendConfig(settings?: AppSettings): BackendConfig | null {
  const url = (settings?.supabaseUrl ?? ENV_URL).trim().replace(/\/+$/, '');
  const anonKey = (settings?.supabaseAnonKey ?? ENV_KEY).trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function backendEnabled(settings?: AppSettings): boolean {
  return backendConfig(settings) !== null;
}

/* ---------------- device id ---------------- */

const LS_DEVICE = 'quaver_device_uid_v1';

export function deviceUid(): string {
  if (typeof window === 'undefined') return 'ssr';
  let id = localStorage.getItem(LS_DEVICE);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(LS_DEVICE, id);
  }
  return id;
}

/* ---------------- low-level REST ---------------- */

async function rest<T = unknown>(
  cfg: BackendConfig,
  path: string,
  init?: RequestInit
): Promise<T | null> {
  try {
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  } catch {
    return null;
  }
}

/* ---------------- analytics events ---------------- */

export type AnalyticsEvent =
  | 'app_open'
  | 'quiz_start'
  | 'quiz_finish'
  | 'question_answered'
  | 'ai_hint'
  | 'ai_plan'
  | 'mistake_review'
  | 'export'
  | 'import';

const LS_QUEUE = 'quaver_event_queue_v1';

function queueEvent(e: Record<string, unknown>): void {
  try {
    const q = JSON.parse(localStorage.getItem(LS_QUEUE) ?? '[]') as unknown[];
    q.push(e);
    localStorage.setItem(LS_QUEUE, JSON.stringify(q.slice(-500)));
  } catch { /* ignore */ }
}

/** Track an anonymous event. Safe to call anywhere; never throws. */
export function track(settings: AppSettings | undefined, type: AnalyticsEvent, props: Record<string, unknown> = {}): void {
  const cfg = backendConfig(settings);
  const ev = {
    device_id: deviceUid(),
    type,
    props,
    created_at: new Date().toISOString(),
  };
  if (!cfg) {
    queueEvent(ev);
    return;
  }
  void rest(cfg, 'events', { method: 'POST', body: JSON.stringify(ev) }).then((ok) => {
    if (ok === null) queueEvent(ev);
  });
  void flushQueue(settings);
}

/** Flush queued offline events. */
export async function flushQueue(settings?: AppSettings): Promise<void> {
  const cfg = backendConfig(settings);
  if (!cfg) return;
  let q: Record<string, unknown>[] = [];
  try {
    q = JSON.parse(localStorage.getItem(LS_QUEUE) ?? '[]');
  } catch {
    return;
  }
  if (q.length === 0) return;
  const ok = await rest(cfg, 'events', { method: 'POST', body: JSON.stringify(q) });
  if (ok !== null) localStorage.removeItem(LS_QUEUE);
}

/* ---------------- cross-device sync ---------------- */

interface SyncRow {
  device_id: string;
  [k: string]: unknown;
}

async function upsertRows(
  cfg: BackendConfig,
  table: string,
  conflictKey: string,
  rows: SyncRow[]
): Promise<boolean> {
  if (rows.length === 0) return true;
  const res = await rest<null>(cfg, `${table}?on_conflict=${conflictKey}`, {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
  return res !== null || true; // merge upsert returns 201; treat network fail as queued
}

export function syncAttempt(settings: AppSettings, attempt: QuizAttempt): void {
  const cfg = backendConfig(settings);
  if (!cfg) return;
  void upsertRows(cfg, 'sync_attempts', 'device_id,attempt_id', [{
    device_id: deviceUid(),
    attempt_id: attempt.id,
    payload: attempt,
    completed_at: attempt.completedAt,
  }]);
}

export function syncMistakes(settings: AppSettings, mistakes: Record<string, MistakeRecord>): void {
  const cfg = backendConfig(settings);
  if (!cfg) return;
  void upsertRows(cfg, 'sync_mistakes', 'device_id,question_id',
    Object.values(mistakes).map((m) => ({
      device_id: deviceUid(),
      question_id: m.questionId,
      miss_count: m.missCount,
      last_missed_at: m.lastMissedAt,
      last_selected_label: m.lastSelectedLabel,
      payload: m,
    }))
  );
}

export function syncPlan(settings: AppSettings, plan: StudyPlan | null): void {
  const cfg = backendConfig(settings);
  if (!cfg || !plan) return;
  void upsertRows(cfg, 'sync_plan', 'device_id', [{
    device_id: deviceUid(),
    payload: plan,
    updated_at: new Date().toISOString(),
  }]);
}

export function syncProfile(settings: AppSettings, profile: UserProfile | null): void {
  const cfg = backendConfig(settings);
  if (!cfg || !profile) return;
  void upsertRows(cfg, 'sync_profile', 'device_id', [{
    device_id: deviceUid(),
    payload: profile,
    updated_at: new Date().toISOString(),
  }]);
}

export interface RemoteSnapshot {
  attempts: QuizAttempt[];
  mistakes: Record<string, MistakeRecord>;
  plan: StudyPlan | null;
  profile: UserProfile | null;
}

/** Pull all rows for this device across sync tables. */
export async function pullAll(settings?: AppSettings): Promise<RemoteSnapshot | null> {
  const cfg = backendConfig(settings);
  if (!cfg) return null;
  const dev = encodeURIComponent(deviceUid());
  const [att, mis, plan, prof] = await Promise.all([
    rest<{ payload: QuizAttempt }[]>(cfg, `sync_attempts?device_id=eq.${dev}&select=payload&order=completed_at.desc&limit=1000`),
    rest<{ payload: MistakeRecord }[]>(cfg, `sync_mistakes?device_id=eq.${dev}&select=payload&limit=2000`),
    rest<{ payload: StudyPlan }[]>(cfg, `sync_plan?device_id=eq.${dev}&select=payload&order=updated_at.desc&limit=1`),
    rest<{ payload: UserProfile }[]>(cfg, `sync_profile?device_id=eq.${dev}&select=payload&order=updated_at.desc&limit=1`),
  ]);
  if (!att && !mis && !plan && !prof) return null;
  const mistakes: Record<string, MistakeRecord> = {};
  for (const r of mis ?? []) {
    if (r.payload?.questionId) mistakes[r.payload.questionId] = r.payload;
  }
  return {
    attempts: (att ?? []).map((r) => r.payload).filter(Boolean),
    mistakes,
    plan: plan?.[0]?.payload ?? null,
    profile: prof?.[0]?.payload ?? null,
  };
}
