package com.anonyoumss.gatver.data

import kotlinx.serialization.Serializable

@Serializable
enum class QuestionType { mcq, comparison }

@Serializable
data class Choice(val label: String, val text: String)

@Serializable
data class Question(
    val id: String,
    val number: Int = 0,
    val moduleId: String = "",
    val moduleNumber: Int = 0,
    val moduleTitle: String = "",
    val type: QuestionType,
    val passageId: String? = null,
    val promptText: String = "",
    val promptHtml: String = "",
    val choices: List<Choice> = emptyList(),
    val correctLabel: String = "",
    val answerSource: String? = null,
    val note: String? = null,
    val confidence: String? = null,
    /** True when the source material itself was uncertain about this item. */
    val flagged: Boolean = false,
    val flagLevel: Int = 0,
    val relationship: String? = null,
    val generatedOptions: List<String> = emptyList(),
    /** Raw LaTeX explanation (may contain $...$ / $$...$$ blocks). */
    val explanation: String? = null,
    /** Explanation pre-split into display steps for the step player. */
    val explanationSteps: List<String> = emptyList(),
    /** Local path to a diagram image (e.g. /quant-images/xyz.png). */
    val imageUrl: String? = null,
    /** Local path to the original source photo or page (Module 8 reference). */
    val referenceImageUrl: String? = null,
    /** Quant chapter key (foundations|algebra|geometry|data_analysis|logic). */
    val topic: String? = null,
    /** Normalized problem type tags (comparison, multiple_choice, graph_table). */
    val problemTypes: List<String> = emptyList(),
    /** For comparison questions: stem before Quantity A / Quantity B. */
    val comparisonStem: String? = null,
    val comparisonValue1: String? = null,
    val comparisonValue2: String? = null,
    /** Initial status imported from acedit_progress.json. */
    val initialStatus: String? = null,
    /** Sub-topic id used by the diagnostic test. */
    val lesson: String? = null,
    val lessonTitle: String? = null,
    val difficulty: String? = null,
    val timeLimitSeconds: Int? = null,
)

@Serializable
data class Passage(
    val id: String,
    val title: String = "",
    val bodyHtml: String = "",
    val underlinedWords: List<String> = emptyList(),
    val generated: Boolean = false,
    val partlyGenerated: Boolean = false,
)

@Serializable
data class Takeaway(val title: String = "", val text: String = "")

@Serializable
data class LessonInfo(val id: String, val title: String = "", val count: Int = 0)

@Serializable
data class GatModule(
    val id: String,
    val number: Int,
    val title: String,
    val nickname: String? = null,
    val memoryStory: String? = null,
    val score: String? = null,
    val flaggedCount: Int = 0,
    val passages: List<Passage> = emptyList(),
    val questions: List<Question> = emptyList(),
    val takeaways: List<Takeaway> = emptyList(),
    /** Quant sub-topics for chapter-scoped practice and diagnostics. */
    val lessons: List<LessonInfo> = emptyList(),
)

@Serializable
data class GatBank(val modules: List<GatModule>)

@Serializable
enum class QuizModeKind { module, module_type, part22, mock44, mistakes, review, diagnostic, lesson }

@Serializable
data class QuizSession(
    val id: String,
    val title: String,
    val subtitle: String = "",
    val kind: QuizModeKind,
    val moduleId: String? = null,
    val typeFilter: QuestionType? = null,
    val lessonId: String? = null,
    val partIndex: Int? = null,
    val mockIndex: Int? = null,
    val timed: Boolean = false,
    val secondsPerQuestion: Int = 60,
    val questions: List<Question> = emptyList(),
    // passages needed by this session, keyed by id
    val passages: Map<String, Passage> = emptyMap(),
)

@Serializable
data class PausedQuizState(
    val session: QuizSession,
    val currentIdx: Int = 0,
    val answers: Map<String, String> = emptyMap(),
    val flagged: Map<String, Boolean> = emptyMap(),
    val elapsedSeconds: Int = 0,
    val pausedAt: String = "",
)

@Serializable
data class QuizAttempt(
    val id: String,
    val sessionId: String,
    val title: String,
    val kind: QuizModeKind,
    val moduleId: String? = null,
    val typeFilter: QuestionType? = null,
    val lessonId: String? = null,
    val partIndex: Int? = null,
    val mockIndex: Int? = null,
    val timed: Boolean = false,
    val startedAt: String = "",
    val completedAt: String = "",
    val durationSeconds: Int = 0,
    val totalQuestions: Int = 0,
    val correctCount: Int = 0,
    val accuracy: Int = 0,
    val answers: Map<String, String> = emptyMap(),
)

@Serializable
data class MistakeRecord(
    val questionId: String,
    val missCount: Int = 1,
    val lastMissedAt: String = "",
    val lastSelectedLabel: String = "",
)

@Serializable
data class StudyTask(
    val id: String,
    val dayIndex: Int,
    val dateISO: String = "",
    val title: String,
    val kind: String, // "module" | "part22" | "mock44" | "mistakes" | "flashcards" | "lesson"
    val targetId: String,
    val passNumber: Int? = null,
    val estimatedMinutes: Int = 30,
    val completed: Boolean = false,
)

@Serializable
data class StudyPlan(
    val examDate: String,
    /** Day the plan starts distributing tasks (YYYY-MM-DD). Defaults to today. */
    val startDate: String = "",
    val dailyHours: Int = 2,
    val createdAt: String = "",
    val generatedBy: String? = null,
    val tasks: List<StudyTask> = emptyList(),
)

@Serializable
data class Quote(val text: String = "", val source: String = "")

@Serializable
data class UserProfile(
    val createdAt: String = "",
    val streakDays: Int = 0,
    val lastActiveDate: String? = null,
    val displayName: String? = null,
    /** Every calendar day (YYYY-MM-DD) with at least one finished question. */
    val activeDates: List<String> = emptyList(),
    val longestStreak: Int = 0,
)

/** FSRS flashcard state for a single question or formula card. */
@Serializable
data class FsrsCard(
    val id: String = "",
    /** 1-10, lower = harder. */
    val difficulty: Float = 5f,
    /** Days-scale memory stability. */
    val stability: Float = 0.4f,
    /** Scheduled reviews count. */
    val reps: Int = 0,
    /** Times forgotten after being learned. */
    val lapses: Int = 0,
    /** ISO timestamp when the card is next due. */
    val due: String = "",
    /** ISO timestamp of last review. */
    val lastReview: String? = null,
)

@Serializable
data class FormulaCard(
    val id: String,
    val chapter: String = "",
    val title: String = "",
    val prompt: String = "",
    val formula: String = "",
    val example: String = "",
    val choices: List<String> = emptyList(),
    val correctIndex: Int = 0,
    val explanation: String = "",
)

@Serializable
data class FlashcardDeck(val cards: List<FormulaCard> = emptyList())

@Serializable
enum class ThemeMode { system, light, dark }
@Serializable
enum class ColorPalette { teal, ocean, slate }
@Serializable
enum class AiProvider { gemini, openai, anthropic, openrouter, groq, deepseek }

/** One configured AI provider + model + key. Entries are tried in order for fallback. */
@Serializable
data class AiKeyEntry(
    val id: String = "",
    val provider: AiProvider = AiProvider.gemini,
    val model: String = "",
    val apiKey: String = "",
    val label: String? = null,
)

/** One message in a persisted AI tutor chat. */
@Serializable
data class ChatMessage(
    val role: String = "user",
    val content: String = "",
    val at: String = "",
)

@Serializable
data class AppSettings(
    val theme: ThemeMode = ThemeMode.system,
    val palette: ColorPalette = ColorPalette.teal,
    val aiProvider: AiProvider = AiProvider.gemini,
    val aiModel: String = "gemini-3.1-flash-lite",
    val aiApiKey: String = "",
    /** Ordered fallback list of API keys/providers. First working entry is used. */
    val aiKeys: List<AiKeyEntry> = emptyList(),
    val firebaseEnabled: Boolean = false,
    val timedMode: Boolean = true,
    /** Auto-pause only stops the timer (default true) instead of leaving the quiz. */
    val autoPauseEnabled: Boolean = true,
    val remindersEnabled: Boolean = false,
    val readerUnlocked: Boolean = false,
)
