import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type {
  AiKeyEntry,
  AiProvider,
  AppSettings,
  FsrsCard,
  ColorPalette,
  GatModule,
  MistakeRecord,
  PausedQuizState,
  Question,
  QuestionType,
  QuizAttempt,
  QuizSession,
  StudyPlan,
  StudyTask,
  ThemeMode,
  UserProfile,
} from './types/gat';
import {
  buildDiagnosticQuiz,
  buildFsrsQuiz,
  buildLessonQuiz,
  buildMistakeQuiz,
  buildMock44,
  buildFreePracticeQuiz,
  buildModuleQuiz,
  buildPart22,
  buildReviewQuiz,
  buildRetakeSession,
  allQuestions,
  gatBank,
  questionsById,
  TYPE_LABELS,
} from './utils/quizGenerator';
import { FlashcardsView } from './components/FlashcardsView';
import { reviewCard, gradeFromResult, type Grade } from './utils/fsrs';
import {
  computeModuleAnalytics,
  computeModuleStats,
  computeQuestionStats,
  computeReadiness,
  computeTopicStats,
  computeTrend,
  computeTypeStats,
  statusColor,
  statusLabel,
} from './utils/stats';
import { ModuleDetail } from './components/ModuleDetail';
import { PdfReader } from './components/PdfReader';
import {
  exportAllData,
  importAllData,
  loadAttempts,
  loadMistakes,
  loadPausedQuiz,
  loadPausedQuizzes,
  loadPlan,
  loadProfile,
  loadSettings,
  removePausedQuiz,
  saveAttempts,
  saveMistakes,
  savePausedQuiz,
  savePausedQuizzes,
  savePlan,
  saveProfile,
  saveSettings,
  loadFsrsCards,
  saveFsrsCards,
  upsertPausedQuiz,
  type ExportBundle,
} from './utils/storage';
import {
  backendEnabled,
  firebaseConfigured,
  pullAll,
  pushAll,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  subscribeAuth,
  syncAttempt,
  syncMistakes,
  syncPlan,
  syncProfile,
  track,
  type AuthUserInfo,
} from './utils/backend';
import initialProgressRaw from './data/initialProgress.json';
import { FreePracticeView } from './components/FreePracticeView';
import {
  autoCheckPlanTasks,
  generateAiStudyPlan,
  generateStudyPlan,
} from './utils/studyPlan';
import { QuizRunner, type QuizComparison } from './components/QuizRunner';
import { maybeNotify } from './utils/reminders';
import { allActiveDates, currentStreak, longestStreak, recordActiveDay } from './utils/streak';
import { MaterialIcon } from './components/common/MaterialIcon';
import { HistoryPanel } from './components/HistoryPanel';
import { BarChart, DonutChart, HBars, TrendChart } from './components/StatsCharts';
import { ProgressRing } from './components/ProgressRing';
import {
  AI_PROVIDERS,
  AI_PROVIDER_INFO,
  DEFAULT_GEMINI_MODEL,
  defaultModelFor,
  testAiConnection,
  aiMistakeStory,
  aiText,
  hasAiKey,
} from './utils/ai';
import { M3Select } from './components/common/M3Select';
import { MathText } from './components/MathText';

type TabId = 'home' | 'modules' | 'free_practice' | 'parts' | 'mocks' | 'flashcards' | 'diagnostic' | 'mistakes' | 'plan' | 'stats' | 'history' | 'settings' | 'reader';

const NAV_ITEMS: { id: TabId; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'modules', label: 'Modules', icon: 'menu_book' },
  { id: 'free_practice', label: 'Free Practice', icon: 'tune' },
  { id: 'parts', label: 'GAT Sections', icon: 'list' },
  { id: 'mocks', label: 'Mock Tests', icon: 'sports_score' },
  { id: 'flashcards', label: 'Flashcards', icon: 'style' },
  { id: 'diagnostic', label: 'Diagnostic', icon: 'biotech' },
  { id: 'plan', label: 'Study Plan', icon: 'checklist' },
  { id: 'mistakes', label: 'Mistakes', icon: 'error' },
  { id: 'history', label: 'Previous Tests', icon: 'history_edu' },
  { id: 'stats', label: 'Statistics', icon: 'bar_chart' },
];

function TaskCheckbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <motion.button
      type="button"
      className="task-check"
      onClick={onToggle}
      aria-pressed={checked}
      aria-label={label}
      whileTap={{ scale: 0.82 }}
    >
      <motion.span
        className="task-check-box"
        animate={{
          backgroundColor: checked ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-surface-container-highest)',
          borderColor: checked ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline-variant)',
        }}
        transition={{ type: 'spring', stiffness: 500, damping: 28 }}
      >
        <motion.span
          className="task-check-mark"
          initial={false}
          animate={{ scale: checked ? 1 : 0, opacity: checked ? 1 : 0 }}
          transition={{ type: 'spring', stiffness: 600, damping: 22 }}
        >
          <MaterialIcon name="check" size={14} filled />
        </motion.span>
      </motion.span>
    </motion.button>
  );
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tab, setTab] = useState<TabId>('home');
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [timedMode, setTimedMode] = useState(true);
  const [activeSession, setActiveSession] = useState<QuizSession | null>(null);
  const [resumeState, setResumeState] = useState<PausedQuizState | null>(null);
  const [pausedList, setPausedList] = useState<PausedQuizState[]>([]);

  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [mistakes, setMistakes] = useState<Record<string, MistakeRecord>>({});
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);
  const initialCorrectIds = useMemo(() => new Set<string>(initialProgressRaw.correctIds), []);
  const initialWrongIds = useMemo(() => new Set<string>(initialProgressRaw.wrongIds), []);

  const [examDateInput, setExamDateInput] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 45);
    return d.toISOString().slice(0, 10);
  });
  const [startDateInput, setStartDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [fsrsCards, setFsrsCards] = useState<Record<string, FsrsCard>>(() => loadFsrsCards());
  const [dailyHoursInput, setDailyHoursInput] = useState(2);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [mistakeModuleFilter, setMistakeModuleFilter] = useState<string>('all');
  const [mistakeCountFilter, setMistakeCountFilter] = useState<'all' | 'once' | 'repeat'>('all');
  const [mistakePicks, setMistakePicks] = useState<Record<string, string>>({});
  const [mistakeChecked, setMistakeChecked] = useState<Set<string>>(new Set());
  const [statsPeriod, setStatsPeriod] = useState<'all' | 'day' | 'week' | 'month'>('all');
  const [statsView, setStatsView] = useState<'trend' | 'bars' | 'donut'>('trend');

  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [openPlanDay, setOpenPlanDay] = useState<number | null | undefined>(undefined);
  const [showStreakInfo, setShowStreakInfo] = useState(false);
  const [settingsSection, setSettingsSection] = useState<string | null>(null);
  const [readerCode, setReaderCode] = useState('');
  const [readerMsg, setReaderMsg] = useState('');
  const [mistakeStory, setMistakeStory] = useState<string | null>(null);
  const [mistakeStoryLoading, setMistakeStoryLoading] = useState(false);
  const [mistakeStoryErr, setMistakeStoryErr] = useState<string | null>(null);
  const [mistakeHints, setMistakeHints] = useState<Record<string, string>>({});
  const [mistakeHintLoading, setMistakeHintLoading] = useState<string | null>(null);
  // Desktop (sidebar layout) shows every settings section on one page.
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 861px)').matches
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 861px)');
    const fn = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  const settingsAll = isDesktop && settingsSection === null;
  const [legalModal, setLegalModal] = useState<'tos' | 'privacy' | null>(null);
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [aiTestStatus, setAiTestStatus] = useState<string | null>(null);
  const [aiTesting, setAiTesting] = useState(false);

  useEffect(() => {
    const resolveTheme = () => {
      if (settings.theme === 'system') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
      }
      return settings.theme;
    };
    document.documentElement.setAttribute('data-theme', resolveTheme());
    document.documentElement.setAttribute('data-palette', settings.palette);
    saveSettings(settings);

    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        document.documentElement.setAttribute('data-theme', mq.matches ? 'dark' : 'light');
      };
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
  }, [settings]);

  useEffect(() => {
    const existing = loadProfile();
    const next: UserProfile = existing ?? {
      createdAt: new Date().toISOString(),
      streakDays: 0,
      lastActiveDate: null,
    };
    if (!existing) saveProfile(next);
    setProfile(next);
    setAttempts(loadAttempts());
    setMistakes(loadMistakes());
    setFsrsCards(loadFsrsCards());
    setPlan(loadPlan());
    setPausedList(loadPausedQuizzes());
    const t = window.setTimeout(() => setLoading(false), 200);
    return () => window.clearTimeout(t);
  }, []);

  // PWA install prompt capture
  const [installEvt, setInstallEvt] = useState<{ prompt: () => Promise<void>; userChoice: Promise<unknown> } | null>(null);
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvt(e as unknown as { prompt: () => Promise<void>; userChoice: Promise<unknown> });
    };
    const onInstalled = () => setInstallEvt(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // Reset settings sub-page when switching tabs.
  useEffect(() => {
    setSettingsSection(null);
  }, [tab]);

  // Study reminders: re-check state periodically while the app is open.
  useEffect(() => {
    if (!settings.remindersEnabled) return;
    const fire = () =>
      maybeNotify(true, { pausedQuizzes: pausedList, attempts, profile, plan });
    fire();
    const id = window.setInterval(fire, 30 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [settings.remindersEnabled, pausedList, attempts, profile, plan]);

  // Firebase Auth listener + pull remote sync once signed in.
  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setAuthUser(u);
      if (u) {
        setCloudStatus(`Signed in as ${u.email ?? u.displayName ?? u.uid}`);
        void handleCloudPull(true);
      }
    });
    return unsub;
  }, []);

  // Backend: track open + pull remote sync if already signed in.
  const syncedRef = useRef(false);
  useEffect(() => {
    if (syncedRef.current) return;
    syncedRef.current = true;
    track(settings, 'app_open');
    if (!backendEnabled(settings)) return;
    void pullAll(settings).then((snap) => {
      if (!snap) return;
      if (snap.attempts.length > 0) {
        setAttempts((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const merged = [...prev, ...snap.attempts.filter((a) => !seen.has(a.id))];
          merged.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
          saveAttempts(merged);
          return merged;
        });
      }
      setMistakes((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const [qid, m] of Object.entries(snap.mistakes)) {
          const cur = next[qid];
          if (!cur || m.missCount > cur.missCount ||
              (m.missCount === cur.missCount && m.lastMissedAt > cur.lastMissedAt)) {
            next[qid] = m;
            changed = true;
          }
        }
        if (changed) saveMistakes(next);
        return changed ? next : prev;
      });
      setPlan((prev) => {
        if (!snap.plan) return prev;
        if (!prev || (snap.plan.createdAt ?? '') > (prev.createdAt ?? '')) {
          savePlan(snap.plan);
          return snap.plan;
        }
        return prev;
      });
      setProfile((prev) => {
        if (!snap.profile || prev) return prev;
        saveProfile(snap.profile);
        return snap.profile;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeSession) {
      track(settings, 'quiz_start', { kind: activeSession.kind, title: activeSession.title });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession]);

  function handlePauseQuiz(state: PausedQuizState) {
    const list = upsertPausedQuiz(state);
    setPausedList(list);
    setActiveSession(null);
    setResumeState(null);
  }

  /** Keeps the quiz open and only saves progress to the paused list. */
  function handleAutosaveQuiz(state: PausedQuizState) {
    upsertPausedQuiz(state);
  }

  function handleResumePaused(p: PausedQuizState) {
    setResumeState(p);
    setActiveSession(p.session);
  }

  function handleDiscardPaused(sessionId: string) {
    setPausedList(removePausedQuiz(sessionId));
  }

  function handleQuizFinish(attempt: QuizAttempt) {
    if (activeSession) {
      setPausedList(removePausedQuiz(activeSession.id));
    }
    setResumeState(null);

    const nextAttempts = [attempt, ...attempts];
    setAttempts(nextAttempts);
    saveAttempts(nextAttempts);
    syncAttempt(settings, attempt);
    track(settings, 'quiz_finish', {
      kind: attempt.kind,
      accuracy: attempt.accuracy,
      total: attempt.totalQuestions,
      correct: attempt.correctCount,
    });

    const nextMistakes = { ...mistakes };
    const sessionQuestions = activeSession?.questions ?? [];
    for (const q of sessionQuestions) {
      const chosen = attempt.answers[q.id];
      if (chosen !== q.correctLabel) {
        const prev = nextMistakes[q.id];
        nextMistakes[q.id] = {
          questionId: q.id,
          missCount: (prev?.missCount ?? 0) + 1,
          lastMissedAt: attempt.completedAt,
          lastSelectedLabel: chosen ?? 'Unanswered',
        };
      }
    }
    setMistakes(nextMistakes);
    saveMistakes(nextMistakes);
    syncMistakes(settings, nextMistakes);

    if (profile) {
      const nextProf = recordActiveDay(profile);
      setProfile(nextProf);
      saveProfile(nextProf);
      syncProfile(settings, nextProf);
    }

    // FSRS: every answered question updates its card (correct -> Good, wrong -> Again).
    {
      const nextCards = { ...fsrsCards };
      let changed = false;
      for (const [qid, chosen] of Object.entries(attempt.answers ?? {})) {
        const q = questionsById[qid];
        if (!q) continue;
        const prev = nextCards[qid];
        const correct = chosen === q.correctLabel;
        const grade: Grade = gradeFromResult(correct, (prev?.reps ?? 0) > 0);
        const next = reviewCard(prev ?? null, grade);
        next.id = qid;
        nextCards[qid] = next;
        changed = true;
      }
      if (changed) {
        setFsrsCards(nextCards);
        saveFsrsCards(nextCards);
      }
    }

    const nextPlan = autoCheckPlanTasks(plan, attempt);
    if (nextPlan) {
      setPlan(nextPlan);
      savePlan(nextPlan);
      syncPlan(settings, nextPlan);
    }
  }

  function handleStartPlanTask(task: StudyTask) {
    if (task.kind === 'module') {
      setActiveSession(buildModuleQuiz(task.targetId, timedMode));
    } else if (task.kind === 'part22') {
      const idx = Math.max(0, Number(task.targetId) - 1);
      setActiveSession(buildPart22(idx, timedMode));
    } else if (task.kind === 'mock44') {
      const idx = Math.max(0, Number(task.targetId) - 1);
      setActiveSession(buildMock44(idx, timedMode));
    } else if (task.kind === 'lesson') {
      const [modId, lessonId] = task.targetId.split(':');
      setActiveSession(buildLessonQuiz(modId, lessonId, timedMode));
    } else if (task.kind === 'flashcards') {
      setTab('flashcards');
    } else if (task.kind === 'mistakes') {
      const ids = Object.keys(mistakes);
      if (ids.length > 0) {
        setActiveSession(buildMistakeQuiz(ids, timedMode, false));
      }
    }
  }

  function updateAiKeys(next: AiKeyEntry[]) {
    setSettings((s) => {
      const primary = next.find((k) => k.apiKey.trim()) ?? next[0];
      return {
        ...s,
        aiKeys: next,
        ...(primary
          ? { aiProvider: primary.provider, aiModel: primary.model, aiApiKey: primary.apiKey }
          : {}),
      };
    });
  }

  function patchAiKey(id: string, patch: Partial<AiKeyEntry>) {
    updateAiKeys((settings.aiKeys ?? []).map((k) => (k.id === id ? { ...k, ...patch } : k)));
  }

  function addAiKey() {
    updateAiKeys([
      ...(settings.aiKeys ?? []),
      {
        id: `key-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        provider: 'gemini',
        model: DEFAULT_GEMINI_MODEL,
        apiKey: '',
      },
    ]);
  }

  function moveAiKeyUp(id: string) {
    const list = [...(settings.aiKeys ?? [])];
    const i = list.findIndex((k) => k.id === id);
    if (i <= 0) return;
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    updateAiKeys(list);
  }

  async function handleTestAi() {
    const keys = (settings.aiKeys ?? []).filter((k) => k.apiKey.trim());
    if (keys.length === 0) return;
    setAiTesting(true);
    setAiTestStatus('Testing…');
    const errors: string[] = [];
    let okMsg: string | null = null;
    for (const k of keys) {
      const err = await testAiConnection(k.provider, k.model, k.apiKey);
      const label = AI_PROVIDER_INFO[k.provider]?.label ?? k.provider;
      if (!err) {
        okMsg = `Connected · ${label} / ${k.model} OK`;
        break;
      }
      errors.push(`${label}: ${err}`);
    }
    setAiTestStatus(okMsg ?? `All keys failed — ${errors.join(' | ')}`);
    setAiTesting(false);
  }

  function handleToggleTask(taskId: string) {
    if (!plan) return;
    const nextPlan: StudyPlan = {
      ...plan,
      tasks: plan.tasks.map((t) =>
        t.id === taskId ? { ...t, completed: !t.completed } : t
      ),
    };
    setPlan(nextPlan);
    savePlan(nextPlan);
    syncPlan(settings, nextPlan);
  }

  async function handleGenerateAiPlan() {
    if (!hasAiKey(settings)) {
      setAiError('Add an AI API key in Settings first (saved locally only).');
      return;
    }
    setAiError(null);
    setAiLoading(true);
    try {
      const next = await generateAiStudyPlan(
        settings,
        examDateInput,
        dailyHoursInput,
        attempts,
        mistakes,
        startDateInput
      );
      setPlan(next);
      savePlan(next);
      syncPlan(settings, next);
      track(settings, 'ai_plan');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI plan generation failed.');
    } finally {
      setAiLoading(false);
    }
  }

  async function handleCloudPush() {
    if (!authUser) {
      setCloudStatus('Sign in with Google first.');
      return;
    }
    setCloudStatus('Syncing to Firestore...');
    try {
      await pushAll({
        attempts,
        mistakes,
        plan,
        profile,
        fsrsCards,
      });
      setCloudStatus(`Synced to cloud at ${new Date().toLocaleTimeString()}.`);
    } catch (err) {
      setCloudStatus(err instanceof Error ? err.message : 'Cloud sync failed.');
    }
  }

  async function handleCloudPull(silent = false) {
    if (!silent) setCloudStatus('Pulling from Firestore...');
    const snap = await pullAll(settings);
    if (!snap) {
      if (!silent) setCloudStatus('No cloud backup found yet for this account.');
      return;
    }
    if (snap.attempts.length > 0) {
      setAttempts((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const merged = [...prev, ...snap.attempts.filter((a) => !seen.has(a.id))];
        merged.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
        saveAttempts(merged);
        return merged;
      });
    }
    setMistakes((prev) => {
      const next = { ...prev, ...snap.mistakes };
      saveMistakes(next);
      return next;
    });
    if (snap.plan) {
      savePlan(snap.plan);
      setPlan(snap.plan);
    }
    if (snap.profile) {
      saveProfile(snap.profile);
      setProfile(snap.profile);
    }
    if (snap.fsrsCards && Object.keys(snap.fsrsCards).length > 0) {
      setFsrsCards((prev) => {
        const next = { ...prev, ...snap.fsrsCards };
        saveFsrsCards(next);
        return next;
      });
    }
    if (!silent) setCloudStatus('Pulled latest progress from Firestore.');
  }

  // Auto-push to Firestore whenever any user action updates progress (debounced).
  const autoPushReadyRef = useRef(false);
  useEffect(() => {
    if (!authUser) return;
    if (!autoPushReadyRef.current) {
      autoPushReadyRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      void pushAll({
        attempts,
        mistakes,
        plan,
        profile,
        fsrsCards,
      }).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authUser, attempts, mistakes, plan, profile, fsrsCards]);

  // Auto-pull from Firestore when returning to the app/tab.
  useEffect(() => {
    if (!authUser) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void handleCloudPull(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [authUser]);

  async function handleGoogleSignIn() {
    setCloudStatus('Opening Google Sign-In...');
    try {
      const user = await signInWithGoogle();
      setAuthUser(user);
      setCloudStatus(`Signed in as ${user.email ?? user.displayName ?? user.uid}.`);
    } catch (err) {
      setCloudStatus(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  }

  async function handleEmailAuth(mode: 'signin' | 'signup') {
    if (!authEmail.trim() || !authPassword) {
      setCloudStatus('Enter email and password.');
      return;
    }
    setCloudStatus(mode === 'signup' ? 'Creating account...' : 'Signing in...');
    try {
      const user =
        mode === 'signup'
          ? await signUpWithEmail(authEmail, authPassword)
          : await signInWithEmail(authEmail, authPassword);
      setAuthUser(user);
      setAuthPassword('');
      setCloudStatus(`Signed in as ${user.email ?? user.uid}.`);
    } catch (err) {
      setCloudStatus(err instanceof Error ? err.message : 'Authentication failed.');
    }
  }

  async function handleImportInitialMistakes() {
    const now = new Date().toISOString();
    const next = { ...mistakes };
    for (const id of initialProgressRaw.wrongIds) {
      if (!next[id]) {
        next[id] = { questionId: id, missCount: 1, lastMissedAt: now, lastSelectedLabel: '' };
      }
    }
    setMistakes(next);
    saveMistakes(next);
    syncMistakes(settings, next);
    setCloudStatus(`Imported ${initialProgressRaw.wrongIds.length} initial mistakes${authUser ? ' and synced to Firestore' : ' locally'}.`);
  }

  // Automatic debounced cloud push whenever user data changes while signed in.
  const autoPushTimer = useRef<number | null>(null);
  const autoPushReady = useRef(false);
  useEffect(() => {
    if (!authUser) {
      autoPushReady.current = false;
      return;
    }
    if (!autoPushReady.current) {
      autoPushReady.current = true;
      return;
    }
    if (autoPushTimer.current) window.clearTimeout(autoPushTimer.current);
    autoPushTimer.current = window.setTimeout(() => {
      void pushAll({ attempts, mistakes, plan, profile, fsrsCards })
        .then(() => setCloudStatus(`Auto-synced at ${new Date().toLocaleTimeString()}`))
        .catch(() => {});
    }, 1500);
    return () => {
      if (autoPushTimer.current) window.clearTimeout(autoPushTimer.current);
    };
  }, [authUser, attempts, mistakes, plan, profile, fsrsCards]);

  async function handleSignOut() {
    await signOutUser();
    setAuthUser(null);
    setCloudStatus('Signed out.');
  }

  function handleExportJson() {
    const bundle = exportAllData();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quaver-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    track(settings, 'export');
  }

  function handleImportJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const bundle = JSON.parse(String(reader.result)) as ExportBundle;
        importAllData(bundle);
        setProfile(loadProfile());
        setAttempts(loadAttempts());
        setMistakes(loadMistakes());
        setPlan(loadPlan());
        setPausedList(loadPausedQuizzes());
        track(settings, 'import');
      } catch {
        alert('Invalid backup JSON file.');
      }
    };
    reader.readAsText(file);
  }

  const mistakeList = useMemo(
    () => Object.values(mistakes).sort((a, b) => b.missCount - a.missCount),
    [mistakes]
  );

  const filteredMistakes = useMemo(() => {
    return mistakeList.filter((m) => {
      const q = questionsById[m.questionId];
      if (!q) return false;
      if (mistakeModuleFilter !== 'all' && q.moduleId !== mistakeModuleFilter) {
        return false;
      }
      if (mistakeCountFilter === 'once' && m.missCount !== 1) return false;
      if (mistakeCountFilter === 'repeat' && m.missCount < 2) return false;
      return true;
    });
  }, [mistakeList, mistakeModuleFilter, mistakeCountFilter]);

  async function handleMistakeStory() {
    setMistakeStoryLoading(true);
    setMistakeStoryErr(null);
    try {
      const items = mistakeList.slice(0, 25).map((m) => {
        const q = questionsById[m.questionId];
        return {
          question: q?.promptText ?? m.questionId,
          type: q?.type ?? 'question',
          picked: m.lastSelectedLabel,
          correct: q?.correctLabel ?? '—',
          misses: m.missCount,
        };
      });
      setMistakeStory(await aiMistakeStory(settings, items));
    } catch (err) {
      setMistakeStoryErr(err instanceof Error ? err.message : 'Could not generate story.');
    } finally {
      setMistakeStoryLoading(false);
    }
  }

  async function handleMistakeHint(questionId: string) {
    const q = questionsById[questionId];
    if (!q) return;
    setMistakeHintLoading(questionId);
    try {
      const prompt = `You are tutoring a student preparing for the Saudi GAT Quantitative test. Explain this problem step by step, clearly and concisely, using plain text (LaTeX with $...$ is fine). Do not use markdown headers.\n\nQuestion: ${q.promptText}\nChoices: ${q.choices.map((c) => `${c.label}. ${c.text}`).join(' | ')}\nCorrect answer: ${q.correctLabel}`;
      const out = await aiText(settings, prompt);
      setMistakeHints((prev) => ({ ...prev, [questionId]: out }));
    } catch (err) {
      setMistakeHints((prev) => ({ ...prev, [questionId]: `Error: ${err instanceof Error ? err.message : 'AI hint failed'}` }));
    } finally {
      setMistakeHintLoading(null);
    }
  }

  function exportMistakes(mode: 'html' | 'pdf') {
    const items = mistakeList.map((m) => {
      const q = questionsById[m.questionId];
      if (!q) return null;
      const mod = gatBank.modules.find((mm) => mm.id === q.moduleId);
      return { m, q, mod };
    }).filter(Boolean) as { m: MistakeRecord; q: Question; mod?: GatModule }[];

    const esc = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = items.map(({ m, q, mod }, i) => `
      <section class="mistake">
        <h3>${i + 1}. ${esc(mod ? `Module ${mod.number} — ${mod.title}` : q.moduleId)} <span class="tag">${TYPE_LABELS[q.type]}</span> <span class="tag warn">Missed ${m.missCount}x</span> <span class="tag">Last pick: ${esc(m.lastSelectedLabel)}</span></h3>
        <div class="prompt">${q.promptHtml || esc(q.promptText)}</div>
        ${q.imageUrl ? `<img src="${q.imageUrl}" alt="diagram" style="max-width:100%;margin:8px 0"/>` : ''}
        <ul class="choices">
          ${q.choices.map((c) => `<li class="${c.label === q.correctLabel ? 'correct' : ''}"><b>${c.label}.</b> ${esc(c.text)}</li>`).join('')}
        </ul>
        ${q.explanation ? `<div class="expl"><b>Explanation:</b> ${esc(q.explanation)}</div>` : ''}
      </section>`).join('\n');

    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>QuaVer — Mistake Notebook</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css"/>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:'\\\\[',right:'\\\\]',display:true},{left:'$',right:'$',display:false},{left:'\\\\(',right:'\\\\)',display:false}]})"></script>
<style>
body{font-family:system-ui,sans-serif;max-width:820px;margin:24px auto;padding:0 16px;color:#1a1a1a;line-height:1.6}
h1{font-size:1.4rem}.mistake{border:1px solid #ddd;border-radius:12px;padding:14px 18px;margin:14px 0;page-break-inside:avoid}
h3{margin:0 0 8px;font-size:1rem}.tag{display:inline-block;background:#eee;border-radius:999px;padding:1px 10px;font-size:.75rem;margin-left:6px}
.tag.warn{background:#fde8e8;color:#a33}.prompt{margin:6px 0}.choices{list-style:none;padding:0;margin:8px 0}
.choices li{padding:4px 8px;border-radius:6px}.choices li.correct{background:#e6f4ea;font-weight:600}
.expl{margin-top:8px;font-size:.9rem;color:#333}.footer{color:#888;font-size:.8rem;margin-top:24px}
@media print{.mistake{border-color:#bbb}}
</style></head><body>
<h1>QuaVer — Mistake Notebook (${items.length} questions)</h1>
<p class="footer">Exported ${new Date().toLocaleString()}</p>
${body}
<script>window.addEventListener('load',()=>{setTimeout(()=>window.print(),400)})</script>
</body></html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    if (mode === 'html') {
      const a = document.createElement('a');
      a.href = url;
      a.download = 'quaver-mistakes.html';
      a.click();
      URL.revokeObjectURL(url);
    } else {
      const w = window.open(url, '_blank');
      if (!w) {
        const a = document.createElement('a');
        a.href = url;
        a.download = 'quaver-mistakes-print.html';
        a.click();
      }
    }
  }

  const moduleCompletionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const att of attempts) {
      if (att.kind === 'module' && att.moduleId) {
        counts[att.moduleId] = (counts[att.moduleId] ?? 0) + 1;
      }
    }
    return counts;
  }, [attempts]);

  const periodAttempts = useMemo(() => {
    if (statsPeriod === 'all') return attempts;
    const days = statsPeriod === 'day' ? 1 : statsPeriod === 'week' ? 7 : 30;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return attempts.filter((a) => new Date(a.completedAt).getTime() >= cutoff);
  }, [attempts, statsPeriod]);

  const weekActivity = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const key = d.toISOString().slice(0, 10);
      const questions = attempts
        .filter((a) => a.completedAt.slice(0, 10) === key)
        .reduce((s, a) => s + a.totalQuestions, 0);
      return {
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        questions,
        active: questions > 0,
      };
    });
  }, [attempts]);

  const statsSummary = useMemo(() => {
    const totalQuestions = periodAttempts.reduce((acc, a) => acc + a.totalQuestions, 0);
    const totalCorrect = periodAttempts.reduce((acc, a) => acc + a.correctCount, 0);
    const totalSeconds = periodAttempts.reduce((acc, a) => acc + a.durationSeconds, 0);
    const avgAccuracy =
      totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
    return {
      totalQuestions,
      totalCorrect,
      totalSeconds,
      avgAccuracy,
    };
  }, [periodAttempts]);

  const formatDuration = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${s}s`;
  };

  const moduleStats = useMemo(
    () => computeModuleStats(periodAttempts, mistakes),
    [periodAttempts, mistakes]
  );
  const typeStats = useMemo(
    () => computeTypeStats(periodAttempts, mistakes),
    [periodAttempts, mistakes]
  );
  const topicStats = useMemo(() => computeTopicStats(periodAttempts), [periodAttempts]);
  const trendData = useMemo(() => computeTrend(periodAttempts), [periodAttempts]);
  const readiness = useMemo(() => computeReadiness(moduleStats), [moduleStats]);
  const questionStats = useMemo(() => computeQuestionStats(attempts), [attempts]);

  const periodCorrectIncorrect = useMemo(() => {
    const correct = periodAttempts.reduce((s, a) => s + a.correctCount, 0);
    const total = periodAttempts.reduce((s, a) => s + a.totalQuestions, 0);
    return { correct, incorrect: Math.max(0, total - correct) };
  }, [periodAttempts]);

  const masterySummary = useMemo(() => {
    return {
      mastered: moduleStats.filter((s) => s.status === 'mastered').length,
      good: moduleStats.filter((s) => s.status === 'good').length,
      review: moduleStats.filter((s) => s.status === 'needs-review' || s.status === 'retake').length,
      unseen: moduleStats.filter((s) => s.status === 'unseen').length,
    };
  }, [moduleStats]);

  // Best/last scores per part22 and mock44 for card badges (attempts are newest-first).
  const partMockScores = useMemo(() => {
    const parts = new Map<number, { best: number; last: number; count: number }>();
    const mocks = new Map<number, { best: number; last: number; count: number }>();
    for (const a of attempts) {
      const target = a.kind === 'part22' ? parts : a.kind === 'mock44' ? mocks : null;
      const idx = a.kind === 'part22' ? a.partIndex : a.mockIndex;
      if (!target || idx == null) continue;
      const cur = target.get(idx);
      if (!cur) target.set(idx, { best: a.accuracy, last: a.accuracy, count: 1 });
      else target.set(idx, { best: Math.max(cur.best, a.accuracy), last: cur.last, count: cur.count + 1 });
    }
    return { parts, mocks };
  }, [attempts]);

  const sessionComparison = useMemo((): QuizComparison | null => {
    if (!activeSession) return null;
    const matches = attempts.filter(
      (a) =>
        a.kind === activeSession.kind &&
        a.moduleId === activeSession.moduleId &&
        a.typeFilter === activeSession.typeFilter &&
        a.partIndex === activeSession.partIndex &&
        a.mockIndex === activeSession.mockIndex
    );
    if (matches.length === 0) {
      return { previousAttempts: 0, lastAccuracy: null, bestAccuracy: null };
    }
    return {
      previousAttempts: matches.length,
      lastAccuracy: matches[0].accuracy,
      bestAccuracy: Math.max(...matches.map((m) => m.accuracy)),
    };
  }, [activeSession, attempts]);

  const PRIMARY_TABS: TabId[] = ['home', 'modules', 'mocks', 'plan', 'mistakes'];
  const moreIsActive = NAV_ITEMS.some((i) => !PRIMARY_TABS.includes(i.id) && i.id === tab);
  const navItems = useMemo(
    () =>
      settings.readerUnlocked
        ? [...NAV_ITEMS, { id: 'reader' as TabId, label: 'Reader', icon: 'menu_book' }]
        : NAV_ITEMS,
    [settings.readerUnlocked]
  );

  if (loading) {
    return (
      <div className="app-shell">
        <div className="container" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="skeleton" style={{ height: 64, width: '100%' }} />
          <div className="grid-2">
            <div className="skeleton" style={{ height: 160 }} />
            <div className="skeleton" style={{ height: 160 }} />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="app-shell">
        <div className="container" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="skeleton" style={{ height: 64, width: '100%' }} />
          <div className="grid-2">
            <div className="skeleton" style={{ height: 160 }} />
            <div className="skeleton" style={{ height: 160 }} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="layout-with-sidebar">
      <aside className="sidebar">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <a
              href="https://github.com/Anonyoumss/QuaVer"
              target="_blank"
              rel="noreferrer"
              className="display-font"
              style={{ fontWeight: 800, fontSize: '1.25rem', textDecoration: 'none', color: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              data-tip="QuaVer on GitHub"
            >
              <span style={{ color: 'var(--md-sys-color-primary)' }}>Qua</span>
              <span style={{ color: 'var(--md-sys-color-tertiary)' }}>Ver</span>
              <MaterialIcon name="open_in_new" size={14} />
            </a>
            <button
              className="chip chip-primary"
              onClick={() => setShowStreakInfo(true)}
              style={{ border: 'none', cursor: 'pointer', color: 'var(--md-sys-color-primary)' }}
              data-tip="View streak details"
            >
              <MaterialIcon name="local_fire_department" size={14} filled /> {profile.streakDays}d
            </button>
          </div>

          {!activeSession && (
            <nav className="nav-tabs">
              {navItems.map((item) => {
                const active = tab === item.id;
                const count =
                  item.id === 'mistakes'
                    ? ` (${mistakeList.length})`
                    : item.id === 'history'
                      ? ` (${attempts.length})`
                      : '';
                return (
                  <button
                    key={item.id}
                    className={`nav-tab ${active ? 'active' : ''}`}
                    onClick={() => setTab(item.id)}
                    aria-current={active ? 'page' : undefined}
                    data-tip={item.label}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebar-nav-pill"
                        className="nav-pill"
                        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                      />
                    )}
                    <MaterialIcon name={item.icon} size={20} filled={active} />
                    <span className="nav-tab-label">
                      {item.label}
                      {count}
                    </span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {!activeSession && (
            <button
              className={`btn ${timedMode ? 'btn-tonal' : ''}`}
              onClick={() => setTimedMode((t) => !t)}
              style={{ width: '100%' }}
              data-tip={timedMode ? 'Timed mode: 1 minute per question' : 'Untimed practice mode'}
            >
              <MaterialIcon name="timer" size={16} filled={timedMode} /> {timedMode ? 'Timed (1m/Q)' : 'Untimed'}
            </button>
          )}
          <button
            className={`btn ${tab === 'settings' ? 'btn-tonal' : ''}`}
            onClick={() => setTab('settings')}
            style={{ width: '100%', justifyContent: 'flex-start' }}
            data-tip="App settings, AI key, theme, sync"
          >
            <MaterialIcon name="settings" size={16} filled={tab === 'settings'} /> Settings
          </button>
          <button
            className="btn btn-ghost"
            onClick={() =>
              setSettings((s) => ({
                ...s,
                theme:
                  s.theme === 'system' ? 'light' : s.theme === 'light' ? 'dark' : 'system',
              }))
            }
            style={{ width: '100%', justifyContent: 'flex-start' }}
            data-tip="Quick theme: System → Light → Dark"
          >
            <MaterialIcon
              name={
                settings.theme === 'system'
                  ? 'brightness_auto'
                  : settings.theme === 'light'
                    ? 'light_mode'
                    : 'dark_mode'
              }
              size={16}
            />
            Theme: {settings.theme === 'system' ? 'Auto' : settings.theme === 'light' ? 'Light' : 'Dark'}
          </button>
        </div>
      </aside>

      <div className="main-area">
      <main className="container">
        {activeSession ? (
          <QuizRunner
            session={activeSession}
            settings={settings}
            initialPausedState={resumeState}
            comparison={sessionComparison}
            questionStats={questionStats}
            onPause={handlePauseQuiz}
            onAutosave={handleAutosaveQuiz}
            onFinish={handleQuizFinish}
            studentName={profile.displayName}
            onToggleAutoPause={() =>
              setSettings((s) => ({
                ...s,
                autoPauseEnabled: !(s.autoPauseEnabled !== false),
              }))
            }
            onExit={() => {
              setActiveSession(null);
              setResumeState(null);
            }}
          />
        ) : (
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
              {tab === 'home' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Big streak bar */}
                  <motion.button
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="card"
                    onClick={() => setShowStreakInfo(true)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 18, padding: '20px 22px',
                      border: 'none', cursor: 'pointer', textAlign: 'left', width: '100%',
                      background: 'linear-gradient(135deg, var(--md-sys-color-primary-container), var(--md-sys-color-tertiary-container))',
                    }}
                  >
                    <MaterialIcon name="local_fire_department" size={56} filled style={{ color: 'var(--md-sys-color-primary)' } as React.CSSProperties} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '2.6rem', fontWeight: 800, lineHeight: 1, color: 'var(--md-sys-color-on-primary-container)' }}>
                        {profile?.streakDays ?? 0}
                      </div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--md-sys-color-on-primary-container)' }}>
                        day streak{(profile?.streakDays ?? 0) === 1 ? '' : 's'}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-primary-container)', opacity: 0.75, marginTop: 2 }}>
                        Tap for streak details · longest {Math.max(profile?.longestStreak ?? 0, longestStreak(allActiveDates(profile, attempts)))}d
                      </div>
                    </div>
                    <MaterialIcon name="chevron_right" size={26} />
                  </motion.button>

                  {/* Paused tests */}
                  {pausedList.length > 0 && (
                    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                        <h3 style={{ margin: 0 }}>Paused Tests ({pausedList.length})</h3>
                        <button
                          className="btn"
                          onClick={() => {
                            const blob = new Blob([JSON.stringify(pausedList, null, 2)], { type: 'application/json' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `quaver-paused-tests-${new Date().toISOString().slice(0, 10)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          data-tip="Download paused tests as JSON"
                        >
                          Export
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {pausedList.map((p) => (
                          <div
                            key={p.session.id}
                            style={{
                              display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center',
                              gap: 10, padding: '10px 14px', borderRadius: 14,
                              backgroundColor: 'var(--md-sys-color-secondary-container)',
                              color: 'var(--md-sys-color-on-secondary-container)',
                            }}
                          >
                            <div>
                              <strong>{p.session.title}</strong>
                              <div style={{ fontSize: '0.82rem' }}>
                                Paused {new Date(p.pausedAt).toLocaleString()} · Question {p.currentIdx + 1} of{' '}
                                {p.session.questions.length} · {Object.keys(p.answers).length} answered
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button className="btn btn-primary" onClick={() => handleResumePaused(p)}>
                                <MaterialIcon name="play_arrow" size={13} filled /> Resume
                              </button>
                              <button className="btn" onClick={() => handleDiscardPaused(p.session.id)}>
                                Discard
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {/* Today's plan tasks (missed first, then today) */}
                  {plan && (() => {
                    const todayISO = new Date().toISOString().slice(0, 10);
                    const missed = plan.tasks.filter((t) => !t.completed && t.dateISO.slice(0, 10) < todayISO);
                    const todayTasks = plan.tasks.filter((t) => t.dateISO.slice(0, 10) === todayISO);
                    const due = [...missed, ...todayTasks.filter((t) => !t.completed)];
                    const doneToday = todayTasks.filter((t) => t.completed).length;
                    return (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card" style={{ padding: '14px 16px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                          <MaterialIcon name="today" size={22} />
                          <strong style={{ flex: 1 }}>Today's Tasks</strong>
                          {missed.length > 0 && (
                            <span className="chip chip-danger">{missed.length} missed</span>
                          )}
                          <span className="chip" style={{ color: 'var(--md-sys-color-primary)' }}>
                            {doneToday}/{todayTasks.length}
                          </span>
                        </div>
                        {due.length === 0 ? (
                          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            {todayTasks.length === 0
                              ? 'Nothing scheduled today — check the Study Plan.'
                              : 'All caught up for today. Nice work.'}
                          </p>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {due.slice(0, 6).map((t) => (
                              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <TaskCheckbox checked={t.completed} onToggle={() => handleToggleTask(t.id)} label={`Toggle ${t.title}`} />
                                <span style={{ flex: 1, fontSize: '0.88rem', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.completed ? 'line-through' : 'none', color: t.completed ? 'var(--md-sys-color-on-surface-variant)' : 'inherit' }}>
                                  {t.title}
                                </span>
                                <button className="btn btn-tonal" style={{ padding: '4px 10px', fontSize: '0.78rem' }} onClick={() => handleStartPlanTask(t)}>
                                  <MaterialIcon name="play_arrow" size={13} filled /> Start
                                </button>
                              </div>
                            ))}
                            {due.length > 6 && (
                              <button className="btn btn-ghost" style={{ alignSelf: 'flex-start', padding: '4px 8px', fontSize: '0.8rem' }} onClick={() => setTab('plan')}>
                                …and {due.length - 6} more in Study Plan
                              </button>
                            )}
                          </div>
                        )}
                      </motion.div>
                    );
                  })()}

                  {/* Modules to revisit (weak spots) */}
                  {(() => {
                    const weak = gatBank.modules
                      .map((m) => ({ mod: m, stat: moduleStats.find((s) => s.moduleId === m.id) }))
                      .filter((x) => x.stat && (x.stat.status === 'needs-review' || x.stat.status === 'retake'));
                    if (weak.length === 0) return null;
                    return (
                      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card">
                        <h3 style={{ margin: '0 0 10px' }}>Modules to Revisit</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {weak.slice(0, 5).map(({ mod, stat }) => (
                            <div key={mod.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <MaterialIcon name="error" size={18} />
                              <span style={{ flex: 1, fontSize: '0.9rem', minWidth: 0 }}>
                                <strong>Module {mod.number}: {mod.title}</strong>
                                <span style={{ marginLeft: 8, fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                  {stat!.lastAccuracy ?? stat!.bestAccuracy ?? 0}% accuracy
                                </span>
                              </span>
                              <button className="btn btn-tonal" style={{ padding: '4px 12px', fontSize: '0.8rem' }} onClick={() => setActiveSession(buildModuleQuiz(mod.id, timedMode))}>
                                <MaterialIcon name="play_arrow" size={13} filled /> Take it
                              </button>
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    );
                  })()}

                  {/* Quick actions */}
                  <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="grid-2">
                    <button className="card" style={{ border: 'none', cursor: 'pointer', textAlign: 'left', padding: '16px' }} onClick={() => setTab('flashcards')}>
                      <MaterialIcon name="style" size={28} />
                      <div style={{ fontWeight: 700, marginTop: 6 }}>Formula Flashcards</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>FSRS-spaced formula recall</div>
                    </button>
                    <button className="card" style={{ border: 'none', cursor: 'pointer', textAlign: 'left', padding: '16px' }} onClick={() => setTab('diagnostic')}>
                      <MaterialIcon name="biotech" size={28} />
                      <div style={{ fontWeight: 700, marginTop: 6 }}>Diagnostic Test</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>Find weak lessons fast</div>
                    </button>
                  </motion.div>
                </div>
              )}

              {tab === 'modules' ? (
                selectedModuleId ? (
                  (() => {
                    const mod = gatBank.modules.find((m) => m.id === selectedModuleId);
                    if (!mod) return null;
                    return (
                      <ModuleDetail
                        module={mod}
                        analytics={computeModuleAnalytics(mod.id, attempts, questionStats)}
                        timedMode={timedMode}
                        onBack={() => setSelectedModuleId(null)}
                        onStart={(typeFilter) =>
                          setActiveSession(buildModuleQuiz(mod.id, timedMode, typeFilter))
                        }
                        onLesson={(modId, lessonId) =>
                          setActiveSession(buildLessonQuiz(modId, lessonId, timedMode))
                        }
                        onDiagnostic={(modId) =>
                          setActiveSession(buildDiagnosticQuiz(modId, 5))
                        }
                      />
                    );
                  })()
                ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="card"
                    style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 14 }}
                  >
                    <div>
                      <h2 style={{ margin: 0 }}>Module Mastery</h2>
                      <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
                        {masterySummary.mastered}/{gatBank.modules.length} mastered · {masterySummary.review} need retakes · {masterySummary.unseen} not started — retake anything under 70%.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <span className="chip" style={{ color: 'var(--md-sys-color-success)' }}>{masterySummary.mastered} Mastered</span>
                      <span className="chip" style={{ color: 'var(--md-sys-color-primary)' }}>{masterySummary.good} Good</span>
                      <span className="chip chip-danger">{masterySummary.review} Need Work</span>
                      <span className="chip">{masterySummary.unseen} Unseen</span>
                    </div>
                  </motion.div>
                <div className="grid-2">
                  {gatBank.modules.map((mod) => {
                    const stat = moduleStats.find((s) => s.moduleId === mod.id);
                    const passes = moduleCompletionCounts[mod.id] ?? 0;
                    return (
                      <motion.div
                        key={mod.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25 }}
                        className="card"
                        style={{ display: 'flex', flexDirection: 'column', gap: 12, cursor: 'pointer' }}
                        onClick={() => setSelectedModuleId(mod.id)}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                          <div>
                            <span className="chip">Module {mod.number}</span>
                            {stat && stat.status !== 'unseen' && (
                              <span
                                className="chip"
                                style={{ marginLeft: 6, color: statusColor(stat.status), borderColor: statusColor(stat.status) }}
                              >
                                {statusLabel(stat.status)}
                              </span>
                            )}
                            {mod.nickname && (
                              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--md-sys-color-primary)', marginTop: 6 }}>
                                {mod.nickname}
                              </div>
                            )}
                            <h3 style={{ margin: '4px 0 2px' }}>{mod.title}</h3>
                            <span style={{ fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                              {mod.questions.length} questions · Completed {passes}/3 times
                              {stat?.lastAccuracy != null && ` · Last ${stat.lastAccuracy}% · Best ${stat.bestAccuracy}%`}
                              {stat && stat.mistakes > 0 && ` · ${stat.mistakes} mistakes`}
                            </span>
                          </div>
                          <button
                            className="btn btn-primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedModuleId(mod.id);
                            }}
                          >
                            <MaterialIcon name="menu_book" size={14} filled /> Open
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {(
                            [
                              'mcq',
                              'comparison',
                            ] as QuestionType[]
                          ).map((qt) => {
                            const count = mod.questions.filter((q) => q.type === qt).length;
                            if (count === 0) return null;
                            return (
                              <button
                                key={qt}
                                className="btn"
                                style={{ fontSize: '0.8rem', padding: '6px 10px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveSession(buildModuleQuiz(mod.id, timedMode, qt));
                                }}
                              >
                                {TYPE_LABELS[qt]} ({count})
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                </div>
              )) : null}

              {tab === 'parts' && (
                <div className="grid-2">
                  {Array.from({ length: 14 }, (_, i) => (
                    <div key={i} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span className="chip">Official GAT Format</span>
                        <h3 style={{ margin: '8px 0 4px' }}>GAT Quantitative Section {i + 1}</h3>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                          22 questions · MCQ + Quantitative Comparison · {timedMode ? '25 min' : 'Untimed'}
                          {partMockScores.parts.get(i) && (
                            <span style={{ color: 'var(--md-sys-color-primary)', fontWeight: 600 }}>
                              {' '}· Best {partMockScores.parts.get(i)!.best}% · Last {partMockScores.parts.get(i)!.last}%
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        className="btn btn-primary"
                        onClick={() => setActiveSession(buildPart22(i, timedMode))}
                      >
                        <MaterialIcon name="play_arrow" size={14} filled /> Start
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'mocks' && (
                <div className="grid-2">
                  {Array.from({ length: 8 }, (_, i) => (
                    <div key={i} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <span className="chip">Full Quantitative Mock</span>
                        <h3 style={{ margin: '8px 0 4px' }}>Mock Exam {i + 1}</h3>
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                          44 questions · {timedMode ? '50 min' : 'Untimed'}
                          {partMockScores.mocks.get(i) && (
                            <span style={{ color: 'var(--md-sys-color-primary)', fontWeight: 600 }}>
                              {' '}· Best {partMockScores.mocks.get(i)!.best}% · Last {partMockScores.mocks.get(i)!.last}%
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        className="btn btn-primary"
                        onClick={() => setActiveSession(buildMock44(i, timedMode))}
                      >
                        <MaterialIcon name="play_arrow" size={14} filled /> Start
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'free_practice' && (
                <FreePracticeView
                  questions={allQuestions}
                  mistakes={mistakes}
                  initialCorrectIds={initialCorrectIds}
                  initialWrongIds={initialWrongIds}
                  onRecordAnswer={(q, selectedLabel, isCorrect) => {
                    const now = new Date().toISOString();
                    setMistakes((prev) => {
                      const next = { ...prev };
                      if (!isCorrect) {
                        const existing = next[q.id];
                        next[q.id] = {
                          questionId: q.id,
                          missCount: (existing?.missCount ?? 0) + 1,
                          lastMissedAt: now,
                          lastSelectedLabel: selectedLabel,
                        };
                      } else if (next[q.id]) {
                        delete next[q.id];
                      }
                      saveMistakes(next);
                      syncMistakes(settings, next);
                      return next;
                    });
                  }}
                  onStartQuiz={(filtered, label) => {
                    setActiveSession(buildFreePracticeQuiz(filtered, label));
                  }}
                />
              )}

              {tab === 'flashcards' && (
                <FlashcardsView
                  fsrsCards={fsrsCards}
                  onFsrsChange={(cards) => {
                    setFsrsCards(cards);
                    saveFsrsCards(cards);
                  }}
                  onPracticeDue={(ids) => setActiveSession(buildFsrsQuiz(ids, timedMode))}
                />
              )}

              {tab === 'diagnostic' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card">
                    <h2 style={{ margin: 0 }}>Diagnostic Test</h2>
                    <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
                      5 questions per lesson so every topic is tested fairly. Run the full test once, or target a single chapter or lesson.
                    </p>
                  </div>
                  <div className="grid-2">
                    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <span className="chip">Full Coverage</span>
                      <h3 style={{ margin: 0 }}>All Chapters</h3>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {allQuestions.length ? Math.ceil(allQuestions.length / 5) : 0}+ questions across every lesson in the bank.
                      </p>
                      <button className="btn btn-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setActiveSession(buildDiagnosticQuiz('all', 5))}>
                        <MaterialIcon name="play_arrow" size={14} filled /> Start Full Diagnostic
                      </button>
                    </div>
                    {gatBank.modules.map((m) => (
                      <div key={m.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div>
                            <span className="chip">Chapter {m.number}</span>
                            <h3 style={{ margin: '6px 0 2px' }}>{m.title}</h3>
                            <span style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                              {m.lessons?.length ?? 0} lessons · {m.questions.length} questions
                            </span>
                          </div>
                          <button className="btn btn-tonal" onClick={() => setActiveSession(buildDiagnosticQuiz(m.id, 5))}>
                            Diagnostic
                          </button>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {(m.lessons ?? []).map((l) => (
                            <button
                              key={l.id}
                              className="btn"
                              style={{ fontSize: '0.74rem', padding: '4px 8px' }}
                              onClick={() => setActiveSession(buildDiagnosticQuiz(`${m.id}:${l.id}`, 5))}
                              data-tip={`Diagnostic: ${l.title}`}
                            >
                              {l.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'mistakes' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>Mistake Notebook</h2>
                      <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        Filter by module or repeat count and launch a targeted review quiz.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <M3Select
                        value={mistakeModuleFilter}
                        onChange={(v) => setMistakeModuleFilter(v)}
                        icon="menu_book"
                        ariaLabel="Filter by module"
                        options={[
                          { value: 'all', label: 'All Modules' },
                          ...gatBank.modules.map((m) => ({
                            value: m.id,
                            label: `Module ${m.number}: ${m.title}`,
                          })),
                        ]}
                      />
                      <M3Select
                        value={mistakeCountFilter}
                        onChange={(v) => setMistakeCountFilter(v as 'all' | 'once' | 'repeat')}
                        icon="filter_list"
                        ariaLabel="Filter by mistake count"
                        options={[
                          { value: 'all', label: 'All Mistakes' },
                          { value: 'once', label: 'Missed Once (1x)' },
                          { value: 'repeat', label: 'Repeat Mistakes (2+)' },
                        ]}
                      />
                      <button
                        className="btn"
                        disabled={mistakeList.length === 0}
                        onClick={() => exportMistakes('html')}
                        data-tip="Download mistakes as an HTML file"
                      >
                        <MaterialIcon name="download" size={14} /> HTML
                      </button>
                      <button
                        className="btn"
                        disabled={mistakeList.length === 0}
                        onClick={() => exportMistakes('pdf')}
                        data-tip="Open a print-ready page — use your browser's Print → Save as PDF"
                      >
                        <MaterialIcon name="picture_as_pdf" size={14} /> PDF
                      </button>
                      <button
                        className="btn btn-tonal"
                        disabled={attempts.length === 0}
                        onClick={() => setActiveSession(buildReviewQuiz(attempts, mistakes, timedMode))}
                        data-tip="24 questions weighted to your weakest and least-practiced items"
                      >
                        <MaterialIcon name="bedtime" size={14} filled /> Test Night Review
                      </button>
                      <button
                        className="btn btn-tonal"
                        disabled={mistakeChecked.size === 0}
                        onClick={() =>
                          setActiveSession(
                            buildMistakeQuiz([...mistakeChecked], timedMode, false)
                          )
                        }
                      >
                        <MaterialIcon name="playlist_add" size={14} filled /> Quiz Selected ({mistakeChecked.size})
                      </button>
                      <button
                        className="btn btn-primary"
                        disabled={filteredMistakes.length === 0}
                        onClick={() =>
                          setActiveSession(
                            buildMistakeQuiz(
                              filteredMistakes.map((m) => m.questionId),
                              timedMode,
                              mistakeCountFilter === 'repeat'
                            )
                          )
                        }
                      >
                        <MaterialIcon name="play_arrow" size={14} filled /> Quiz Filtered ({filteredMistakes.length})
                      </button>
                    </div>
                  </div>

                  {mistakeList.length > 0 && (
                    <div className="card">
                      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div>
                          <h3 style={{ margin: 0 }}>Your Mistake Story</h3>
                          <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            AI turns your most-missed questions into a short story about your weak patterns.
                          </p>
                        </div>
                        <button className="btn btn-tonal" onClick={handleMistakeStory} disabled={mistakeStoryLoading}>
                          <MaterialIcon name="auto_stories" size={15} />{mistakeStoryLoading ? ' Writing…' : mistakeStory ? ' Regenerate' : 'Generate story'}
                        </button>
                      </div>
                      {mistakeStoryErr && <div style={{ marginTop: 8, fontSize: '0.82rem', color: 'var(--md-sys-color-error)' }}>{mistakeStoryErr}</div>}
                      {mistakeStory && (
                        <p style={{ margin: '10px 0 0', fontSize: '0.9rem', lineHeight: 1.65, whiteSpace: 'pre-wrap' }}>{mistakeStory}</p>
                      )}
                    </div>
                  )}

                  {filteredMistakes.length === 0 ? (
                    <div className="card">
                      <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
                        No mistakes match this filter.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {filteredMistakes.map((m) => {
                        const q = questionsById[m.questionId];
                        if (!q) return null;
                        const pick = mistakePicks[m.questionId];
                        const checked = mistakeChecked.has(m.questionId);
                        return (
                          <div key={m.questionId} className="card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setMistakeChecked((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(m.questionId)) next.delete(m.questionId);
                                      else next.add(m.questionId);
                                      return next;
                                    })
                                  }
                                  aria-label={`Select ${m.questionId} for quiz`}
                                />
                                <span className={m.missCount >= 2 ? 'chip chip-danger' : 'chip'}>
                                  Missed {m.missCount}x
                                </span>
                                <span className="chip">{TYPE_LABELS[q.type]}</span>
                                <span className="chip">Module {q.moduleNumber}</span>
                                {pick && (
                                  <span className={pick === q.correctLabel ? 'chip' : 'chip chip-danger'}>
                                    {pick === q.correctLabel ? 'Correct!' : `Wrong (ans: ${q.correctLabel})`}
                                  </span>
                                )}
                              </div>
                              <button
                                className="btn"
                                style={{ marginLeft: 'auto', flexShrink: 0 }}
                                disabled={mistakeHintLoading === m.questionId}
                                onClick={() => handleMistakeHint(m.questionId)}
                                data-tip="Ask the AI to explain this question step by step"
                              >
                                <MaterialIcon name="lightbulb" size={14} />
                                {mistakeHintLoading === m.questionId ? ' Thinking…' : 'AI Hint'}
                              </button>
                            </div>
                            <div className="q-prompt">
                              <MathText text={q.promptHtml || q.promptText} />
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                              {q.choices.map((ch) => {
                                const isCorrect = ch.label === q.correctLabel;
                                const isPicked = pick === ch.label;
                                const revealed = pick !== undefined;
                                return (
                                  <button
                                    key={ch.label}
                                    onClick={() =>
                                      setMistakePicks((prev) =>
                                        prev[m.questionId] ? prev : { ...prev, [m.questionId]: ch.label }
                                      )
                                    }
                                    disabled={revealed}
                                    style={{
                                      textAlign: 'left',
                                      padding: '10px 12px',
                                      borderRadius: 12,
                                      border: 'none',
                                      backgroundColor: revealed && isCorrect
                                        ? 'var(--md-sys-color-success-container)'
                                        : revealed && isPicked
                                        ? 'var(--md-sys-color-error-container)'
                                        : isPicked
                                        ? 'var(--md-sys-color-primary-container)'
                                        : 'var(--md-sys-color-surface-container-high)',
                                      color: 'var(--md-sys-color-on-surface)',
                                      cursor: revealed ? 'default' : 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: 10,
                                      fontSize: '0.9rem',
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 26,
                                        height: 26,
                                        borderRadius: 8,
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        fontWeight: 700,
                                        fontSize: '0.8rem',
                                        background: 'var(--md-sys-color-surface-container-highest)',
                                        flexShrink: 0,
                                      }}
                                    >
                                      {ch.label}
                                    </span>
                                    <span style={{ flex: 1 }}><MathText text={ch.text} /></span>
                                  </button>
                                );
                              })}
                            </div>
                            {mistakeHints[m.questionId] && (
                              <div
                                style={{
                                  marginTop: 10,
                                  padding: '10px 12px',
                                  borderRadius: 12,
                                  background: 'var(--md-sys-color-tertiary-container)',
                                  color: 'var(--md-sys-color-on-tertiary-container)',
                                  fontSize: '0.88rem',
                                  lineHeight: 1.6,
                                  whiteSpace: 'pre-wrap',
                                }}
                              >
                                <strong style={{ display: 'block', marginBottom: 4 }}>
                                  <MaterialIcon name="lightbulb" size={14} /> AI Hint
                                </strong>
                                <MathText text={mistakeHints[m.questionId]} />
                              </div>
                            )}
                            {pick === undefined && (
                              <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                Answer it yourself first — the correct choice is revealed after you pick.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'plan' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
                    <div>
                      <h2 style={{ margin: 0 }}>Adaptive Spaced-Repetition Plan</h2>
                      <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        Spaces 3 passes of every chapter across your timeline, interleaves official sections, mocks, flashcard reviews, and mistake reviews.
                      </p>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      <label style={{ fontSize: '0.85rem' }}>
                        Start Date:{' '}
                        <input
                          type="date"
                          value={startDateInput}
                          onChange={(e) => setStartDateInput(e.target.value)}
                          style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                        />
                      </label>
                      <label style={{ fontSize: '0.85rem' }}>
                        Exam Date:{' '}
                        <input
                          type="date"
                          value={examDateInput}
                          onChange={(e) => setExamDateInput(e.target.value)}
                          style={{ padding: '6px 8px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                        />
                      </label>
                      <label style={{ fontSize: '0.85rem' }}>
                        Hours/Day:{' '}
                        <input
                          type="number"
                          min={1}
                          max={12}
                          value={dailyHoursInput}
                          onChange={(e) => setDailyHoursInput(Number(e.target.value))}
                          style={{ width: 60, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                        />
                      </label>
                      <button
                        className="btn btn-primary"
                        onClick={() => {
                          const next = generateStudyPlan(
                            examDateInput,
                            dailyHoursInput,
                            attempts,
                            mistakes,
                            startDateInput
                          );
                          setPlan(next);
                          savePlan(next);
                          syncPlan(settings, next);
                        }}
                      >
                        Generate Spaced Plan
                      </button>
                      <button
                        className="btn btn-tonal"
                        disabled={aiLoading}
                        onClick={handleGenerateAiPlan}
                      >
                        {aiLoading ? 'Generating...' : 'Generate with AI'}
                      </button>
                    </div>
                    {aiError && (
                      <div style={{ width: '100%', color: 'var(--md-sys-color-error)', fontSize: '0.85rem' }}>
                        {aiError}
                      </div>
                    )}
                  </div>

                  {plan && (
                    <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                      <div>
                        <h3 style={{ margin: 0 }}>
                          Plan Progress ({plan.generatedBy === 'ai' ? 'AI Tailored' : 'Spaced Repetition'})
                        </h3>
                        <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)' }}>
                          {plan.tasks.filter((t) => t.completed).length} of {plan.tasks.length} tasks completed · {plan.startDate ?? 'Today'} → Exam: {plan.examDate}
                        </p>
                      </div>
                      <ProgressRing
                        percent={
                          plan.tasks.length > 0
                            ? (plan.tasks.filter((t) => t.completed).length / plan.tasks.length) * 100
                            : 0
                        }
                      />
                    </div>
                  )}

                  {plan && (() => {
                    const todayISO = new Date().toISOString().slice(0, 10);
                    const missedTasks = plan.tasks
                      .filter((t) => !t.completed && t.dateISO.slice(0, 10) < todayISO)
                      .sort((a, b) => a.dateISO.localeCompare(b.dateISO));
                    const dayGroups = Array.from(
                      plan.tasks.reduce((map, task) => {
                        const list = map.get(task.dayIndex) ?? [];
                        list.push(task);
                        map.set(task.dayIndex, list);
                        return map;
                      }, new Map<number, StudyTask[]>())
                    ).sort((a, b) => a[0] - b[0]);
                    // Expand only the day matching today's date (fallback: first day with incomplete tasks).
                    const todayGroupIdx = dayGroups.findIndex(([, ts]) => ts.some((t) => t.dateISO.slice(0, 10) === todayISO));
                    const fallbackIdx = dayGroups.findIndex(([, ts]) => ts.some((t) => !t.completed && t.dateISO.slice(0, 10) >= todayISO));
                    const defaultOpen = todayGroupIdx >= 0 ? todayGroupIdx : fallbackIdx >= 0 ? fallbackIdx : 0;
                    const effectiveOpen = openPlanDay === undefined ? defaultOpen : openPlanDay;
                    const missedByDate = missedTasks.reduce((map, t) => {
                      const list = map.get(t.dateISO.slice(0, 10)) ?? [];
                      list.push(t);
                      map.set(t.dateISO.slice(0, 10), list);
                      return map;
                    }, new Map<string, StudyTask[]>());
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        {missedTasks.length > 0 && (
                          <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="card"
                            style={{ border: '1px solid var(--md-sys-color-error)' }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                              <MaterialIcon name="event_busy" size={22} />
                              <h3 style={{ margin: 0, flex: 1 }}>Missed Parts ({missedTasks.length})</h3>
                              <span className="chip chip-danger">Do these first</span>
                            </div>
                            <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                              Tasks from previous days you haven't completed — clear them before today's work.
                            </p>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                              {Array.from(missedByDate.entries()).map(([date, ts]) => (
                                <div key={date}>
                                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--md-sys-color-error)', marginBottom: 6 }}>
                                    {new Date(date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                    {ts.map((t) => (
                                      <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 10, border: '1px solid var(--md-sys-color-outline-variant)' }}>
                                        <TaskCheckbox checked={t.completed} onToggle={() => handleToggleTask(t.id)} label={`Toggle ${t.title}`} />
                                        <span style={{ flex: 1, fontSize: '0.88rem', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.completed ? 'line-through' : 'none', color: t.completed ? 'var(--md-sys-color-on-surface-variant)' : 'inherit' }}>
                                          {t.title}
                                        </span>
                                        <span className="chip">{t.estimatedMinutes}m</span>
                                        <button className="btn btn-primary" style={{ padding: '5px 11px', fontSize: '0.78rem' }} onClick={() => handleStartPlanTask(t)}>
                                          <MaterialIcon name="play_arrow" size={13} filled /> Start
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}

                        {dayGroups.map(([dayIdx, dayTasks], gi) => {
                          const dayDate = dayTasks[0]?.dateISO ?? '';
                          const isToday = dayDate.slice(0, 10) === todayISO;
                          const isPast = dayDate.slice(0, 10) < todayISO;
                          const label = isToday
                            ? `Today (Day ${dayIdx} · ${dayDate})`
                            : dayIdx === 2 && !isPast
                              ? `Tomorrow (Day ${dayIdx} · ${dayDate})`
                              : `Day ${dayIdx} · ${dayDate}`;
                          const open = effectiveOpen === dayIdx;
                          const incomplete = dayTasks.filter((t) => !t.completed).length;
                          return (
                            <motion.div
                              key={dayIdx}
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: Math.min(gi, 12) * 0.04, duration: 0.25 }}
                              className="card"
                              style={{ padding: 0, overflow: 'hidden' }}
                            >
                              <button
                                onClick={() => setOpenPlanDay(open ? null : dayIdx)}
                                style={{
                                  display: 'flex', width: '100%', alignItems: 'center', gap: 10,
                                  padding: '14px 16px', border: 'none', background: 'transparent',
                                  cursor: 'pointer', textAlign: 'left', color: 'var(--md-sys-color-on-surface)',
                                }}
                              >
                                <MaterialIcon name={open ? 'expand_less' : 'expand_more'} size={22} />
                                <span style={{ flex: 1, fontWeight: 700, fontSize: '0.98rem' }}>
                                  {label}
                                  {isToday && <span className="chip chip-primary" style={{ marginLeft: 8 }}>TODAY</span>}
                                  {isPast && incomplete > 0 && <span className="chip chip-danger" style={{ marginLeft: 8 }}>{incomplete} missed</span>}
                                </span>
                                <span className="chip">
                                  {dayTasks.filter((t) => t.completed).length}/{dayTasks.length} done
                                </span>
                              </button>
                              <AnimatePresence initial={false}>
                                {open && (
                                  <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    transition={{ duration: 0.22, ease: 'easeInOut' }}
                                    style={{ overflow: 'hidden' }}
                                  >
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 16px 14px' }}>
                                      {dayTasks.map((t) => (
                                        <div
                                          key={t.id}
                                          style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center',
                                            flexWrap: 'wrap',
                                            gap: 10,
                                            padding: '10px 12px',
                                            borderRadius: 10,
                                            border: '1px solid var(--md-sys-color-outline)',
                                            backgroundColor: t.completed
                                              ? 'var(--md-sys-color-success-container)'
                                              : 'var(--md-sys-color-surface)',
                                          }}
                                        >
                                          <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', flex: 1, minWidth: 0 }}>
                                            <TaskCheckbox checked={t.completed} onToggle={() => handleToggleTask(t.id)} label={`Toggle ${t.title}`} />
                                            <span
                                              onClick={() => handleToggleTask(t.id)}
                                              style={{ textDecoration: t.completed ? 'line-through' : 'none', fontWeight: 500, color: t.completed ? 'var(--md-sys-color-on-surface-variant)' : 'inherit' }}
                                            >
                                              {t.title}
                                            </span>
                                          </label>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <span className="chip">{t.estimatedMinutes}m</span>
                                            <button
                                              className="btn btn-primary"
                                              style={{ padding: '6px 12px', fontSize: '0.82rem' }}
                                              onClick={() => handleStartPlanTask(t)}
                                            >
                                              <MaterialIcon name="play_arrow" size={13} filled /> Start
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </motion.div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {tab === 'stats' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="card"
                    style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18, padding: '16px 20px' }}
                  >
                    <div style={{ position: 'relative', width: 84, height: 84, flexShrink: 0 }}>
                      <svg viewBox="0 0 84 84" width="84" height="84">
                        <circle cx="42" cy="42" r="34" fill="none" stroke="var(--md-sys-color-surface-container-high)" strokeWidth="9" />
                        <circle
                          cx="42" cy="42" r="34" fill="none"
                          stroke={readiness.score >= 75 ? 'var(--md-sys-color-primary)' : readiness.score >= 50 ? 'var(--md-sys-color-tertiary, #7a5800)' : 'var(--md-sys-color-error)'}
                          strokeWidth="9" strokeLinecap="round"
                          strokeDasharray={`${(readiness.score / 100) * 213.6} 213.6`}
                          transform="rotate(-90 42 42)"
                        />
                      </svg>
                      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                        <strong style={{ fontSize: '1.25rem' }}>{readiness.score}</strong>
                      </div>
                    </div>
                    <div style={{ flex: 1, minWidth: 200 }}>
                      <h3 style={{ margin: '0 0 4px' }}>Exam Readiness</h3>
                      <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        {readiness.label} · based on {readiness.attemptedModules}/{readiness.totalModules} modules attempted,
                        weighted by your logged mistakes per topic.
                      </p>
                      {readiness.weakest.length > 0 && (
                        <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {readiness.weakest.map((w) => (
                            <span key={w.moduleId} className="chip" style={{ fontSize: '0.75rem' }}>
                              Focus: M{w.moduleNumber} {w.title.length > 22 ? `${w.title.slice(0, 22)}…` : w.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                  <div className="grid-4">
                    <div className="card">
                      <span className="chip">Questions Answered</span>
                      <h2 style={{ margin: '10px 0 0', fontSize: '1.8rem' }}>
                        {statsSummary.totalQuestions}
                      </h2>
                    </div>
                    <div className="card">
                      <span className="chip">Average Accuracy</span>
                      <h2 style={{ margin: '10px 0 0', fontSize: '1.8rem' }}>
                        {statsSummary.avgAccuracy}%
                      </h2>
                    </div>
                    <div className="card">
                      <span className="chip">Active Study Time</span>
                      <h2 style={{ margin: '10px 0 0', fontSize: '1.8rem' }}>
                        {formatDuration(statsSummary.totalSeconds)}
                      </h2>
                    </div>
                    <div className="card">
                      <span className="chip">Logged Mistakes</span>
                      <h2 style={{ margin: '10px 0 0', fontSize: '1.8rem' }}>
                        {mistakeList.length}
                      </h2>
                    </div>
                  </div>

                  <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--md-sys-color-on-surface-variant)', marginBottom: 4 }}>Period</div>
                        <div className="segmented">
                          {(['day', 'week', 'month', 'all'] as const).map((p) => (
                            <button key={p} className={statsPeriod === p ? 'active' : ''} onClick={() => setStatsPeriod(p)}>
                              {p === 'all' ? 'All Time' : p[0].toUpperCase() + p.slice(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--md-sys-color-on-surface-variant)', marginBottom: 4 }}>Chart View</div>
                        <div className="segmented">
                          {(['trend', 'bars', 'donut'] as const).map((v) => (
                            <button key={v} className={statsView === v ? 'active' : ''} onClick={() => setStatsView(v)}>
                              {v === 'trend' ? 'Trend' : v === 'bars' ? 'Bars' : 'Donut'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="pulse-dot" style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--md-sys-color-success)' }} />
                      Saved locally on this device
                      <button
                        className="btn"
                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                        data-tip="Your anonymous device ID — same ID syncs your data across devices"
                        onClick={() => {
                          void navigator.clipboard?.writeText(authUser?.uid ?? 'local');
                        }}
                      >
                        ID: {authUser ? `${authUser.uid.slice(0, 8)}…` : 'Local'}
                      </button>
                    </div>
                  </div>

                  <div className="card">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 6 }}>
                      <h3 style={{ margin: 0 }}>Last 7 Days</h3>
                      <span style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                        Questions answered per day
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
                      {weekActivity.map((day, i) => (
                        <motion.div
                          key={day.label + i}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.05 }}
                          style={{
                            padding: '10px 4px',
                            borderRadius: 14,
                            textAlign: 'center',
                            backgroundColor: day.active
                              ? 'var(--md-sys-color-primary-container)'
                              : 'var(--md-sys-color-surface-container-low, var(--md-sys-color-surface-container))',
                            color: day.active
                              ? 'var(--md-sys-color-on-primary-container)'
                              : 'var(--md-sys-color-on-surface-variant)',
                          }}
                        >
                          <div style={{ fontSize: '0.7rem', fontWeight: 700 }}>{day.label}</div>
                          <MaterialIcon
                            name={day.active ? 'check_circle' : 'circle'}
                            size={18}
                            filled={day.active}
                            style={{ color: day.active ? 'var(--md-sys-color-primary)' : 'var(--md-sys-color-outline)', margin: '4px 0' }}
                          />
                          <div style={{ fontSize: '0.72rem', fontWeight: 700 }}>{day.questions}</div>
                        </motion.div>
                      ))}
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>
                        {statsView === 'trend' ? 'Accuracy Trend' : statsView === 'bars' ? 'Accuracy per Session' : 'Correct vs Incorrect'}
                      </h3>
                      {statsView === 'trend' && <TrendChart data={trendData} />}
                      {statsView === 'bars' && (
                        <BarChart
                          data={periodAttempts.slice(0, 14).reverse().map((a) => ({
                            label: a.title.length > 14 ? `${a.title.slice(0, 14)}…` : a.title,
                            value: a.accuracy,
                            hint: `${a.title}: ${a.accuracy}%`,
                          }))}
                        />
                      )}
                      {statsView === 'donut' && (
                        <DonutChart
                          data={[
                            { label: 'Correct', value: periodCorrectIncorrect.correct, color: 'var(--md-sys-color-success)' },
                            { label: 'Incorrect', value: periodCorrectIncorrect.incorrect, color: 'var(--md-sys-color-error)' },
                          ]}
                        />
                      )}
                    </div>
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>Performance by Question Type</h3>
                      <BarChart
                        data={typeStats.map((t) => ({
                          label: t.label,
                          value: t.accuracy ?? 0,
                          hint: `${t.label}: ${t.accuracy ?? '—'}% · ${t.answered} answered · ${t.mistakes} mistakes`,
                        }))}
                      />
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>Last Score per Module</h3>
                      <BarChart
                        data={moduleStats.map((s) => ({
                          label: `M${s.moduleNumber}`,
                          value: s.lastAccuracy ?? 0,
                          hint: `${s.title}: last ${s.lastAccuracy ?? '—'}% · best ${s.bestAccuracy ?? '—'}% · ${s.mistakes} mistakes`,
                        }))}
                      />
                    </div>
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>Questions Practiced by Topic</h3>
                      <HBars
                        data={topicStats.slice(0, 12).map((t) => ({ label: t.label, value: t.count }))}
                        color="var(--md-sys-color-primary)"
                      />
                    </div>
                  </div>

                  <div className="grid-2">
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>Answer Distribution by Type</h3>
                      <DonutChart
                        data={typeStats.map((t) => ({ label: t.label, value: t.answered }))}
                      />
                    </div>
                    <div className="card">
                      <h3 style={{ marginTop: 0 }}>Mistakes per Module</h3>
                      <HBars
                        data={moduleStats
                          .filter((s) => s.mistakes > 0)
                          .sort((a, b) => b.mistakes - a.mistakes)
                          .slice(0, 12)
                          .map((s) => ({
                            label: `M${s.moduleNumber} ${s.title}`,
                            value: s.mistakes,
                            color: 'var(--md-sys-color-error)',
                          }))}
                      />
                      {moduleStats.every((s) => s.mistakes === 0) && (
                        <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.85rem' }}>
                          No mistakes logged yet — nice.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="card">
                    <h3 style={{ marginTop: 0 }}>Session History</h3>
                    {attempts.length === 0 ? (
                      <p style={{ margin: 0, color: 'var(--md-sys-color-on-surface-variant)' }}>
                        No completed sessions yet.
                      </p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {attempts.slice(0, 25).map((att) => (
                          <div
                            key={att.id}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '10px 12px',
                              borderRadius: 8,
                              border: '1px solid var(--md-sys-color-outline)',
                            }}
                          >
                            <div>
                              <strong>{att.title}</strong>
                              <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                {new Date(att.completedAt).toLocaleString()} · Time: {formatDuration(att.durationSeconds)}
                              </div>
                            </div>
                            <span className="chip">
                              <MaterialIcon name="task_alt" size={13} /> {att.correctCount}/{att.totalQuestions} ({att.accuracy}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'history' && (
                <HistoryPanel
                  attempts={attempts}
                  mistakes={mistakes}
                  pausedList={pausedList}
                  onResumePaused={handleResumePaused}
                  onDiscardPaused={handleDiscardPaused}
                  onDeleteAttempt={(id) => {
                    const next = attempts.filter((a) => a.id !== id);
                    setAttempts(next);
                    saveAttempts(next);
                  }}
                  onRetake={(att) => {
                    try {
                      setActiveSession(buildRetakeSession(att, timedMode));
                    } catch {
                      // unknown/empty session — ignore
                    }
                  }}
                />
              )}

              {tab === 'reader' && settings.readerUnlocked && <PdfReader />}

              {tab === 'settings' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {settingsSection === null && !settingsAll ? (
                    <div className="card settings-menu">
                      <div style={{ padding: '10px 14px 6px' }}>
                        <h2 style={{ margin: 0 }}>Settings</h2>
                        <p style={{ margin: '4px 0 0', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.85rem' }}>
                          Appearance, profile, AI, reminders, sync, and backups.
                        </p>
                      </div>
                      {(
                        [
                          ['appearance', 'palette', 'Appearance', 'Theme and color palette'],
                          ['quiz', 'timer', 'Quiz Defaults', 'Timed or untimed practice'],
                          ['profile', 'edit', 'Profile', 'Display name and device ID'],
                          ['ai', 'auto_awesome', 'AI Features', 'Multiple keys, provider fallback, hints & plans'],
                          ['reminders', 'notifications', 'Reminders', 'Daily motivational study nudge'],
                          ['backup', 'download', 'Backup & Sync', 'Export, import, GitHub Gist'],
                          ['reader', 'lock', 'Reader Access', 'Code-locked interactive question reader'],
                          ['about', 'info', 'About', 'Version and app info'],
                        ] as [string, string, string, string][]
                      ).map(([id, icon, title, sub]) => (
                        <button
                          key={id}
                          className="settings-row"
                          onClick={() => setSettingsSection(id)}
                        >
                          <span className="settings-row-icon">
                            <MaterialIcon name={icon} size={20} />
                          </span>
                          <span className="settings-row-text">
                            <strong>{title}</strong>
                            <small>{sub}</small>
                          </span>
                          <MaterialIcon name="chevron_right" size={20} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="card"
                      style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 760, margin: '0 auto', width: '100%' }}
                    >
                      {!settingsAll && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <button className="btn btn-ghost" onClick={() => setSettingsSection(null)} style={{ padding: '6px 10px' }}>
                          <MaterialIcon name="arrow_back" size={16} /> Back
                        </button>
                        <h2 style={{ margin: 0 }}>
                          {settingsSection === 'appearance' && 'Appearance'}
                          {settingsSection === 'quiz' && 'Quiz Defaults'}
                          {settingsSection === 'profile' && 'Profile'}
                          {settingsSection === 'ai' && 'AI Features'}
                          {settingsSection === 'reminders' && 'Reminders'}
                          {settingsSection === 'backup' && 'Backup & Sync'}
                          {settingsSection === 'reader' && 'Reader Access'}
                          {settingsSection === 'about' && 'About'}
                        </h2>
                      </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Appearance</h3>}
                      {(settingsSection === 'appearance' || settingsAll) && (
                        <>
                          <div>
                            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                              <MaterialIcon name="brightness_auto" size={16} />Theme
                            </strong>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {(
                                [
                                  ['system', 'brightness_auto', 'Auto (System)'],
                                  ['light', 'light_mode', 'Light'],
                                  ['dark', 'dark_mode', 'Dark'],
                                ] as [ThemeMode, string, string][]
                              ).map(([id, icon, label]) => (
                                <button
                                  key={id}
                                  className={`btn ${settings.theme === id ? 'btn-primary' : ''}`}
                                  onClick={() => setSettings((s) => ({ ...s, theme: id }))}
                                >
                                  <MaterialIcon name={icon} size={15} filled={settings.theme === id} /> {label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                              <MaterialIcon name="palette" size={16} />Color Palette
                            </strong>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              {(
                                [
                                  ['teal', 'Teal / Cyan'],
                                  ['ocean', 'Deep Ocean'],
                                  ['slate', 'Forest Slate'],
                                ] as [ColorPalette, string][]
                              ).map(([id, label]) => (
                                <button
                                  key={id}
                                  className={`btn ${settings.palette === id ? 'btn-primary' : ''}`}
                                  onClick={() => setSettings((s) => ({ ...s, palette: id }))}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                              <MaterialIcon name="install_mobile" size={16} />Install App
                            </strong>
                            {installEvt ? (
                              <button
                                className="btn btn-tonal"
                                onClick={async () => {
                                  await installEvt.prompt();
                                  setInstallEvt(null);
                                }}
                              >
                                <MaterialIcon name="download" size={14} /> Install QuaVer
                              </button>
                            ) : (
                              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                Use your browser's install option (address bar icon → "Install app" / "Add to Home Screen") to install QuaVer as an app.
                              </p>
                            )}
                          </div>
                        </>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Quiz Defaults</h3>}
                      {(settingsSection === 'quiz' || settingsAll) && (
                        <>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <MaterialIcon name="timer" size={20} />
                            <div style={{ flex: 1 }}>
                              <strong>Timed mode</strong>
                              <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                1 minute per question
                              </div>
                            </div>
                            <button
                              className={`btn ${timedMode ? 'btn-tonal' : ''}`}
                              onClick={() => setTimedMode((t) => !t)}
                            >
                              {timedMode ? 'Timed (1m/Q)' : 'Untimed'}
                            </button>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <MaterialIcon name="pause_circle" size={20} />
                            <div style={{ flex: 1 }}>
                              <strong>Auto-pause</strong>
                              <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                Only stops the timer when you switch tabs or go idle. Your quiz stays open and progress saves automatically.
                              </div>
                            </div>
                            <button
                              className={`btn ${settings.autoPauseEnabled !== false ? 'btn-tonal' : ''}`}
                              onClick={() =>
                                setSettings((s) => ({
                                  ...s,
                                  autoPauseEnabled: !(s.autoPauseEnabled !== false),
                                }))
                              }
                            >
                              {settings.autoPauseEnabled !== false ? 'On' : 'Off'}
                            </button>
                          </div>
                        </>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Profile</h3>}
                      {(settingsSection === 'profile' || settingsAll) && (
                        <div>
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <MaterialIcon name="edit" size={16} />Profile
                          </strong>
                          <input
                            type="text"
                            placeholder="Display name (optional — never required)"
                            value={profile.displayName ?? ''}
                            onChange={(e) => {
                              if (!profile) return;
                              const next = { ...profile, displayName: e.target.value || undefined };
                              setProfile(next);
                              saveProfile(next);
                              syncProfile(settings, next);
                            }}
                            style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                          />
                          <div style={{ fontSize: '0.78rem', marginTop: 6, color: 'var(--md-sys-color-on-surface-variant)' }}>
                            {authUser ? <>Signed in as <code>{authUser.email ?? authUser.uid}</code> — synced with Firebase.</> : 'Not signed in — progress is saved locally on this device.'}
                          </div>
                        </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>AI Features</h3>}
                      {(settingsSection === 'ai' || settingsAll) && (
                        <div>
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <MaterialIcon name="vpn_key" size={16} />AI Keys &amp; Providers (Saved Locally Only)
                          </strong>
                          <p style={{ margin: '0 0 8px', fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            Add one or more keys. Keys are tried from top to bottom; if a key hits its limit or fails, QuaVer switches to the next one automatically.
                          </p>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {(settings.aiKeys ?? []).length === 0 && (
                              <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                No AI keys yet. Add one to use AI Explain, animated visuals, hints and the AI study plan.
                              </div>
                            )}
                            {(settings.aiKeys ?? []).map((k, idx) => {
                              const info = AI_PROVIDER_INFO[k.provider] ?? AI_PROVIDER_INFO.gemini;
                              const modelOptions = info.models.map((m) => ({ value: m.id, label: m.label }));
                              if (!info.models.some((m) => m.id === k.model)) {
                                modelOptions.push({ value: k.model, label: k.model || 'Custom model' });
                              }
                              return (
                                <div
                                  key={k.id}
                                  style={{
                                    display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center',
                                    padding: '10px', borderRadius: 14,
                                    backgroundColor: 'var(--md-sys-color-surface-container-low)',
                                  }}
                                >
                                  <span className="chip chip-primary" style={{ minWidth: 58, justifyContent: 'center' }}>
                                    {idx === 0 ? 'Try 1st' : `Try #${idx + 1}`}
                                  </span>
                                  <M3Select
                                    value={k.provider}
                                    onChange={(v) => {
                                      const prov = v as AiProvider;
                                      patchAiKey(k.id, { provider: prov, model: defaultModelFor(prov) });
                                    }}
                                    options={AI_PROVIDERS.map((p) => ({ value: p.id, label: p.label }))}
                                    ariaLabel="AI provider"
                                  />
                                  {info.modelEditable ? (
                                    <>
                                      <input
                                        type="text"
                                        list={`ai-models-${k.id}`}
                                        value={k.model}
                                        onChange={(e) => patchAiKey(k.id, { model: e.target.value })}
                                        placeholder={info.defaultModel}
                                        aria-label="AI model"
                                        style={{ width: 200, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                                      />
                                      <datalist id={`ai-models-${k.id}`}>
                                        {info.models.map((m) => (
                                          <option key={m.id} value={m.id}>{m.label}</option>
                                        ))}
                                      </datalist>
                                    </>
                                  ) : (
                                    <M3Select
                                      value={k.model}
                                      onChange={(v) => patchAiKey(k.id, { model: v })}
                                      options={modelOptions}
                                      ariaLabel="AI model"
                                    />
                                  )}
                                  <input
                                    type="password"
                                    placeholder={`${info.label} API key (${info.keyHint})`}
                                    value={k.apiKey}
                                    onChange={(e) => patchAiKey(k.id, { apiKey: e.target.value })}
                                    autoComplete="off"
                                    style={{ flex: 1, minWidth: 190, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                                  />
                                  {idx > 0 && (
                                    <button
                                      className="btn btn-ghost"
                                      title="Try this key earlier"
                                      onClick={() => moveAiKeyUp(k.id)}
                                    >
                                      <MaterialIcon name="keyboard_arrow_up" size={16} />
                                    </button>
                                  )}
                                  <button
                                    className="btn btn-ghost"
                                    title="Remove key"
                                    onClick={() => updateAiKeys((settings.aiKeys ?? []).filter((x) => x.id !== k.id))}
                                  >
                                    <MaterialIcon name="delete" size={16} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                            <button className="btn btn-tonal" onClick={addAiKey}>
                              <MaterialIcon name="add" size={16} /> Add key / provider
                            </button>
                            <button
                              className="btn"
                              disabled={aiTesting || !hasAiKey(settings)}
                              onClick={() => void handleTestAi()}
                            >
                              {aiTesting ? 'Testing…' : 'Test Connection'}
                            </button>
                          </div>
                          {aiTestStatus && (
                            <div style={{ fontSize: '0.82rem', marginTop: 6, color: aiTestStatus.startsWith('Connected') ? 'var(--md-sys-color-success)' : 'var(--md-sys-color-error)' }}>
                              {aiTestStatus}
                            </div>
                          )}
                          <p style={{ margin: '8px 0 0', fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            Supported: Google Gemini, OpenAI, Anthropic Claude, OpenRouter, Groq and DeepSeek. Keys stay in this browser only.
                          </p>
                        </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Reminders</h3>}
                      {(settingsSection === 'reminders' || settingsAll) && (
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <MaterialIcon name="notifications" size={22} />
                            <div style={{ flex: 1 }}>
                              <strong>Daily study reminder</strong>
                              <div style={{ fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                                A motivational nudge while the app is open — paused tests, streaks, and study plans
                              </div>
                            </div>
                            <button
                              className={`btn ${settings.remindersEnabled ? 'btn-tonal' : ''}`}
                              onClick={async () => {
                                if (settings.remindersEnabled) {
                                  setSettings((s) => ({ ...s, remindersEnabled: false }));
                                  return;
                                }
                                if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                                  const perm = await Notification.requestPermission();
                                  if (perm !== 'granted') {
                                    window.alert('Notifications are blocked. Allow them in your browser site settings to enable reminders.');
                                    return;
                                  }
                                }
                                setSettings((s) => ({ ...s, remindersEnabled: true }));
                              }}
                            >
                              {settings.remindersEnabled ? 'On' : 'Off'}
                            </button>
                          </div>
                          <p style={{ margin: '10px 0 0', fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                            Browsers only allow notifications from an installed app or open tab — the reminder fires while QuaVer is open, and the Android app delivers a real system notification daily at 7 PM.
                          </p>
                        </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Backup & Sync</h3>}
                      {(settingsSection === 'backup' || settingsAll) && (
                        <div>
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <MaterialIcon name="download" size={16} />Backup &amp; Sync
                          </strong>
                          <p style={{ margin: '0 0 8px', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
                            Your progress is saved locally on this device and synced with Firebase Auth (Google Sign-In) + Cloud Firestore when configured.
                          </p>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                            <button className="btn" onClick={handleExportJson}>Export JSON</button>
                            <label className="btn">
                              Import JSON
                              <input
                                type="file"
                                accept="application/json"
                                onChange={handleImportJson}
                                style={{ display: 'none' }}
                              />
                            </label>
                          </div>
                          {!firebaseConfigured() ? (
                            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                              Firebase is not configured yet. Add your <code>VITE_FIREBASE_*</code> keys to <code>.env.local</code> to enable Google Sign-In &amp; Firestore cloud sync.
                            </p>
                          ) : authUser ? (
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                                {authUser.displayName ?? authUser.email}
                              </span>
                              <button className="btn btn-tonal" onClick={handleCloudPush}>Push to Cloud</button>
                              <button className="btn" onClick={() => void handleCloudPull(false)}>Pull from Cloud</button>
                              <button className="btn" onClick={() => void handleImportInitialMistakes()}>Import All {initialProgressRaw.wrongIds.length} Mistakes</button>
                              <button className="btn" onClick={() => void handleSignOut()}>Sign Out</button>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <input
                                  type="email"
                                  placeholder="Email"
                                  value={authEmail}
                                  onChange={(e) => setAuthEmail(e.target.value)}
                                  style={{ flex: 1, minWidth: 160, padding: '8px 12px', borderRadius: 999, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                                />
                                <input
                                  type="password"
                                  placeholder="Password"
                                  value={authPassword}
                                  onChange={(e) => setAuthPassword(e.target.value)}
                                  style={{ flex: 1, minWidth: 140, padding: '8px 12px', borderRadius: 999, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                                />
                              </div>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <button className="btn btn-primary" onClick={() => void handleEmailAuth('signin')}>
                                  Sign In
                                </button>
                                <button className="btn btn-tonal" onClick={() => void handleEmailAuth('signup')}>
                                  Create Account
                                </button>
                                <button className="btn" onClick={() => void handleGoogleSignIn()}>
                                  Sign in with Google
                                </button>
                                <button className="btn" onClick={() => void handleImportInitialMistakes()}>
                                  Seed All {initialProgressRaw.wrongIds.length} Mistakes
                                </button>
                              </div>
                            </div>
                          )}
                          {cloudStatus && (
                            <div style={{ fontSize: '0.82rem', marginTop: 6, color: 'var(--md-sys-color-on-surface-variant)' }}>
                              {cloudStatus}
                            </div>
                          )}
                        </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>Reader Access</h3>}
                      {(settingsSection === 'reader' || settingsAll) && (
                        <div>
                          <strong style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <MaterialIcon name="lock" size={16} />Interactive Reader
                          </strong>
                          {settings.readerUnlocked ? (
                            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                              Unlocked — the Reader tab is available in the navigation.
                            </p>
                          ) : (
                            <>
                              <p style={{ margin: '0 0 8px', color: 'var(--md-sys-color-on-surface-variant)', fontSize: '0.88rem' }}>
                                Enter the access code to unlock the interactive question reader.
                              </p>
                              <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                  type="password"
                                  placeholder="Access code"
                                  value={readerCode}
                                  onChange={(e) => setReaderCode(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const ok = readerCode.trim().toLowerCase() === 'quaver is the king of quant';
                                      setReaderMsg(ok ? '' : 'Incorrect code.');
                                      if (ok) {
                                        setSettings((s) => ({ ...s, readerUnlocked: true }));
                                        setReaderCode('');
                                      }
                                    }
                                  }}
                                  style={{ flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--md-sys-color-outline)', background: 'var(--md-sys-color-background)', color: 'var(--md-sys-color-on-surface)' }}
                                />
                                <button
                                  className="btn btn-tonal"
                                  onClick={() => {
                                    const ok = readerCode.trim().toLowerCase() === 'quaver is the king of quant';
                                    setReaderMsg(ok ? '' : 'Incorrect code.');
                                    if (ok) {
                                      setSettings((s) => ({ ...s, readerUnlocked: true }));
                                      setReaderCode('');
                                    }
                                  }}
                                >
                                  Unlock
                                </button>
                              </div>
                              {readerMsg && (
                                <div style={{ fontSize: '0.82rem', marginTop: 6, color: 'var(--md-sys-color-error)' }}>{readerMsg}</div>
                              )}
                            </>
                          )}
                        </div>
                      )}

                      {settingsAll && <h3 style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--md-sys-color-outline-variant)' }}>About</h3>}
                      {(settingsSection === 'about' || settingsAll) && (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, padding: '12px 0', width: '100%' }}>
                          <span className="display-font" style={{ fontWeight: 800, fontSize: '2rem' }}>QuaVer</span>
                          <span style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>v2.0.1 · GAT Quantitative Studio</span>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, width: '100%', marginTop: 12 }}>
                            <div className="card" style={{ textAlign: 'center', padding: 14 }}>
                              <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{gatBank.modules.length} modules</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>{gatBank.modules.reduce((s, m) => s + m.questions.length, 0)} questions</div>
                            </div>
                            <div className="card" style={{ textAlign: 'center', padding: 14 }}>
                              <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{attempts.length}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>tests completed</div>
                            </div>
                            <div className="card" style={{ textAlign: 'center', padding: 14 }}>
                              <div style={{ fontSize: '1.4rem', fontWeight: 800 }}>{profile?.streakDays ?? 0}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>day streak</div>
                            </div>
                          </div>
                          <p style={{ margin: '12px 0 0', fontSize: '0.85rem', color: 'var(--md-sys-color-on-surface-variant)', textAlign: 'center' }}>
                            100% offline — all progress stays on this device unless you enable sync.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
          </motion.div>
        )}
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>QuaVer · GAT Quantitative Studio · {gatBank.modules.length} Modules · {allQuestions.length.toLocaleString()} Questions</span>
          <div style={{ display: 'flex', gap: 12 }}>
            <button
              className="btn"
              style={{ padding: '4px 10px', fontSize: '0.8rem' }}
              onClick={() => setLegalModal('tos')}
            >
              Terms of Service
            </button>
            <button
              className="btn"
              style={{ padding: '4px 10px', fontSize: '0.8rem' }}
              onClick={() => setLegalModal('privacy')}
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>
      </div>

      {/* Streak detail dialog */}
      {showStreakInfo && (() => {
        const dates = allActiveDates(profile, attempts);
        const longest = Math.max(profile?.longestStreak ?? 0, longestStreak(dates));
        const cur = currentStreak(dates);
        // last 30 days grid
        const cells: { iso: string; active: boolean; future: boolean }[] = [];
        for (let i = 29; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          cells.push({ iso, active: dates.has(iso), future: false });
        }
        return (
          <div
            style={{
              position: 'fixed', inset: 0, zIndex: 60,
              backgroundColor: 'rgba(0,0,0,0.45)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
            }}
            onClick={() => setShowStreakInfo(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
              className="card"
              style={{ width: '100%', maxWidth: 420, padding: 20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <MaterialIcon name="local_fire_department" size={22} filled /> Your Streak
                </h3>
                <button className="btn btn-ghost" onClick={() => setShowStreakInfo(false)} aria-label="Close">
                  <MaterialIcon name="close" size={18} />
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 16 }}>
                {[
                  ['Current', `${cur}d`],
                  ['Longest', `${longest}d`],
                  ['Active days', `${dates.size}`],
                ].map(([label, value]) => (
                  <div key={label} style={{ textAlign: 'center', padding: '10px 6px', borderRadius: 12, backgroundColor: 'var(--md-sys-color-surface-container)' }}>
                    <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>{value}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--md-sys-color-on-surface-variant)' }}>{label}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--md-sys-color-on-surface-variant)', marginBottom: 8 }}>
                LAST 30 DAYS
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 6 }}>
                {cells.map((c) => (
                  <div
                    key={c.iso}
                    title={c.iso}
                    style={{
                      aspectRatio: '1', borderRadius: 6,
                      backgroundColor: c.active
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-surface-container-high)',
                    }}
                  />
                ))}
              </div>
              <p style={{ margin: '14px 0 0', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Finish any quiz on a day to keep the chain alive.
              </p>
            </motion.div>
          </div>
        );
      })()}

      {/* Mobile bottom navigation (M3 expressive pill bar) */}
      {!activeSession && (
        <>
          <nav className="bottom-nav">
            {(
              [
                ['home', 'Home', 'home'],
                ['modules', 'Practice', 'menu_book'],
                ['mocks', 'Mocks', 'sports_score'],
                ['plan', 'Plan', 'checklist'],
                ['mistakes', 'Mistakes', 'error'],
              ] as [TabId, string, string][]
            ).map(([id, label, icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  className={`bottom-nav-item ${active ? 'active' : ''}`}
                  onClick={() => setTab(id)}
                  aria-current={active ? 'page' : undefined}
                >
                  <span style={{ position: 'relative', display: 'inline-flex' }}>
                    {active && (
                      <motion.span
                        layoutId="bottomnav-pill"
                        className="bottom-nav-pill"
                        transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                      />
                    )}
                    <motion.span whileTap={{ scale: 0.85 }} style={{ display: 'flex', position: 'relative', zIndex: 1 }}>
                      <MaterialIcon name={icon} size={20} filled={active} />
                    </motion.span>
                  </span>
                  <span className="bottom-nav-label">{label}</span>
                </button>
              );
            })}
            <button
              className={`bottom-nav-item ${moreIsActive ? 'active' : ''}`}
              onClick={() => setShowMoreSheet(true)}
              aria-haspopup="dialog"
              aria-expanded={showMoreSheet}
            >
              <span style={{ position: 'relative', display: 'inline-flex' }}>
                {moreIsActive && (
                  <motion.span
                    layoutId="bottomnav-pill"
                    className="bottom-nav-pill"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
                <motion.span whileTap={{ scale: 0.85 }} style={{ display: 'flex', position: 'relative', zIndex: 1 }}>
                  <MaterialIcon name={moreIsActive ? 'menu_open' : 'menu'} size={20} filled={moreIsActive} />
                </motion.span>
              </span>
              <span className="bottom-nav-label">More</span>
            </button>
          </nav>

          {/* Mobile "More" bottom sheet */}
          {showMoreSheet && (
            <div
              className="bottom-sheet-backdrop"
              onClick={() => setShowMoreSheet(false)}
            >
              <motion.div
                className="bottom-sheet"
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 34 }}
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label="More destinations"
              >
                <div className="bottom-sheet-handle" />
                {navItems.filter((i) => !PRIMARY_TABS.includes(i.id)).map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      className={`bottom-sheet-item ${active ? 'active' : ''}`}
                      onClick={() => {
                        setTab(item.id);
                        setShowMoreSheet(false);
                      }}
                      aria-current={active ? 'page' : undefined}
                    >
                      <MaterialIcon name={item.icon} size={22} filled={active} />
                      <span>
                        {item.label}
                        {item.id === 'mistakes' ? ` (${mistakeList.length})` : ''}
                      </span>
                    </button>
                  );
                })}
                <div className="bottom-sheet-divider" />
                <button
                  className="bottom-sheet-item"
                  onClick={() => setTimedMode(!timedMode)}
                  aria-pressed={timedMode}
                >
                  <MaterialIcon name="timer" size={22} filled={timedMode} />
                  <span>
                    Timed mode
                    <small style={{ display: 'block', fontSize: '0.72rem', opacity: 0.7 }}>
                      {timedMode ? '1 min per question' : 'Untimed practice'}
                    </small>
                  </span>
                  <span
                    style={{
                      marginLeft: 'auto',
                      width: 40,
                      height: 22,
                      borderRadius: 11,
                      background: timedMode
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-surface-container-highest)',
                      position: 'relative',
                      transition: 'background 200ms ease',
                      flexShrink: 0,
                    }}
                  >
                    <motion.span
                      animate={{ x: timedMode ? 18 : 2 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                      style={{
                        position: 'absolute',
                        top: 2,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: timedMode
                          ? 'var(--md-sys-color-on-primary)'
                          : 'var(--md-sys-color-on-surface-variant)',
                      }}
                    />
                  </span>
                </button>
                <div className="bottom-sheet-divider" />
                <button
                  className={`bottom-sheet-item ${tab === 'settings' ? 'active' : ''}`}
                  onClick={() => {
                    setTab('settings');
                    setShowMoreSheet(false);
                  }}
                >
                  <MaterialIcon name="settings" size={22} filled={tab === 'settings'} />
                  <span>Settings</span>
                </button>
              </motion.div>
            </div>
          )}
        </>
      )}

      {legalModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(13, 21, 22, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setLegalModal(null)}
        >
          <div
            className="card"
            style={{ maxWidth: 500, width: '100%' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ marginTop: 0 }}>
              {legalModal === 'tos' ? 'Terms of Service' : 'Privacy Policy'}
            </h3>
            <p style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
              {legalModal === 'tos'
                ? 'QuaVer is an educational practice tool. All quiz content is provided for personal study and exam preparation.'
                : 'All progress — streak, quiz attempts, mistake logs, study plans, and settings — is stored locally in your browser localStorage as a single exportable file. No data is transmitted to any external server unless you explicitly trigger AI features or GitHub Gist sync.'}
            </p>
            <button className="btn btn-primary" onClick={() => setLegalModal(null)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
