export type QuestionType =
  | 'mcq'
  | 'comparison';

export interface Choice {
  label: string;
  text: string;
}

export interface Question {
  id: string;
  number: number;
  moduleId: string;
  moduleNumber: number;
  moduleTitle: string;
  type: QuestionType;
  passageId: string | null;
  promptText: string;
  promptHtml: string;
  choices: Choice[];
  correctLabel: string;
  answerSource: 'review-box' | 'inferred_fallback' | 'manual_review' | null;
  note?: string;
  confidence?: string;
  /** True when the source material itself was uncertain about this item. */
  flagged?: boolean;
  /** 1 = odd, 2 = very out of place. */
  flagLevel?: number;
  /** Analogy items: the relationship being tested. */
  relationship?: string;
  /** Option texts that were AI-generated distractors in the source. */
  generatedOptions?: string[];
  /** Raw LaTeX explanation (may contain $...$ / $$...$$ blocks). */
  explanation?: string;
  /** Explanation pre-split into display steps for the step player. */
  explanationSteps?: string[];
  /** Local path to a diagram image (e.g. /quant-images/xyz.png). */
  imageUrl?: string | null;
  /** Local path to the original leaked/reference screenshot for this item. */
  referenceImageUrl?: string | null;
  /** Quant chapter key (foundations|algebra|geometry|data_analysis|logic). */
  topic?: string;
  /** Normalized problem type tags (e.g. comparison, multiple_choice, graph_table). */
  problemTypes?: string[];
  /** For comparison questions: stem text before Quantity A / Quantity B. */
  comparisonStem?: string | null;
  /** For comparison questions: Quantity A expression/value. */
  comparisonValue1?: string | null;
  /** For comparison questions: Quantity B expression/value. */
  comparisonValue2?: string | null;
  /** Initial status imported from acedit_progress.json. */
  initialStatus?: 'wrong' | 'correct' | 'unsolved';
  /** Sub-topic id used by the diagnostic test. */
  lesson?: string;
  lessonTitle?: string;
  difficulty?: 'easy' | 'medium' | 'hard' | string;
  timeLimitSeconds?: number;
}

export interface Passage {
  id: string;
  title: string;
  bodyHtml: string;
  /** Words underlined in the source passage (reference targets). */
  underlinedWords?: string[];
  generated?: boolean;
  partlyGenerated?: boolean;
}

export interface Takeaway {
  title: string;
  text: string;
}

export interface LessonInfo {
  id: string;
  title: string;
  count: number;
}

export interface GatModule {
  id: string;
  number: number;
  title: string;
  /** Short evocative name shown before the official title, e.g. "The Climb". */
  nickname?: string;
  /** Mnemonic story that encodes this module's answers. */
  memoryStory?: string;
  /** Source-test score reported for this module's source test. */
  score?: string;
  flaggedCount?: number;
  passages: Passage[];
  questions: Question[];
  takeaways: Takeaway[];
  /** Quant sub-topics for chapter-scoped practice and diagnostics. */
  lessons?: LessonInfo[];
}

/** Per-question exposure stats: how often seen and how often answered right. */
export interface QuestionStats {
  seen: number;
  correct: number;
}

export interface GatBank {
  modules: GatModule[];
}

export type QuizModeKind =
  | 'module'
  | 'module_type'
  | 'part22'
  | 'mock44'
  | 'mistakes'
  | 'review'
  | 'diagnostic'
  | 'lesson'
  | 'free_practice';

export interface QuizSession {
  id: string;
  title: string;
  subtitle: string;
  kind: QuizModeKind;
  moduleId?: string;
  typeFilter?: QuestionType;
  lessonId?: string;
  partIndex?: number;
  mockIndex?: number;
  timed: boolean;
  secondsPerQuestion: number;
  questions: Question[];
  passagesById: Record<string, Passage>;
}

export interface PausedQuizState {
  session: QuizSession;
  currentIdx: number;
  answers: Record<string, string>;
  flagged: Record<string, boolean>;
  elapsedSeconds: number;
  pausedAt: string;
  /** Questions whose answer was revealed before saving. */
  revealed?: Record<string, boolean>;
}

/** One message in an AI tutor chat thread. */
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: string;
}

export interface QuizAttempt {
  id: string;
  sessionId: string;
  title: string;
  kind: QuizModeKind;
  moduleId?: string;
  typeFilter?: QuestionType;
  lessonId?: string;
  partIndex?: number;
  mockIndex?: number;
  timed: boolean;
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  answers: Record<string, string>;
}

export interface MistakeRecord {
  questionId: string;
  missCount: number;
  lastMissedAt: string;
  lastSelectedLabel: string;
}

export interface StudyTask {
  id: string;
  dayIndex: number;
  dateISO: string;
  title: string;
  kind: 'module' | 'part22' | 'mock44' | 'mistakes' | 'flashcards' | 'lesson';
  targetId: string;
  passNumber?: number;
  estimatedMinutes: number;
  completed: boolean;
}

export interface StudyPlan {
  examDate: string;
  /** Day the plan starts distributing tasks (YYYY-MM-DD). Defaults to today. */
  startDate?: string;
  dailyHours: number;
  createdAt: string;
  generatedBy?: 'spaced' | 'ai';
  tasks: StudyTask[];
}

export interface UserProfile {
  createdAt: string;
  streakDays: number;
  lastActiveDate: string | null;
  displayName?: string;
  /** Every calendar day (YYYY-MM-DD) the user completed at least one question. */
  activeDates?: string[];
  longestStreak?: number;
}

/** FSRS flashcard state for a single question or formula card. */
export interface FsrsCard {
  /** Question id or flashcard id this state belongs to. */
  id: string;
  /** 1-10, lower = harder. */
  difficulty: number;
  /** Days-scale memory stability. */
  stability: number;
  /** Scheduled reviews count. */
  reps: number;
  /** Times forgotten after being learned. */
  lapses: number;
  /** ISO timestamp when the card is next due. */
  due: string;
  /** ISO timestamp of last review. */
  lastReview: string | null;
}

export interface FormulaCard {
  id: string;
  chapter: string;
  /** Sub-topic within the chapter (e.g. "Number Skills", "Speed Tricks"). */
  topic?: string;
  title: string;
  prompt: string;
  formula: string;
  example: string;
  choices: string[];
  correctIndex: number;
  explanation: string;
}

export interface FlashcardDeck {
  cards: FormulaCard[];
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorPalette = 'teal' | 'ocean' | 'slate';

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'groq' | 'deepseek';

/** One configured AI provider + model + key. Entries are tried in order for fallback. */
export interface AiKeyEntry {
  id: string;
  provider: AiProvider;
  model: string;
  apiKey: string;
  label?: string;
}

/** One saved AI-generated animated visual for a question. */
export interface VisualVersion {
  id: string;
  questionId: string;
  html: string;
  title?: string;
  createdAt: string;
  authorName?: string;
  authorUid?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  palette: ColorPalette;
  aiProvider: AiProvider;
  aiModel: string;
  aiApiKey: string;
  /** Ordered fallback list of API keys/providers. First working entry is used. */
  aiKeys?: AiKeyEntry[];
  firebaseEnabled?: boolean;
  remindersEnabled?: boolean;
  /** Auto-pause only stops the timer (default true) instead of leaving the quiz. */
  autoPauseEnabled?: boolean;
  /** Unlocked by entering the reader code in Settings. */
  readerUnlocked?: boolean;
}
