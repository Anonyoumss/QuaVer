package com.anonyoumss.gatver.data

import android.content.Context
import android.content.SharedPreferences
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

/** localStorage-equivalent persistence via SharedPreferences + JSON. */
class Store(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("quaver_store", Context.MODE_PRIVATE)
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    private inline fun <reified T> read(key: String, default: T): T {
        val raw = prefs.getString(key, null) ?: return default
        return try {
            json.decodeFromString<T>(raw)
        } catch (_: Exception) {
            default
        }
    }

    private inline fun <reified T> write(key: String, value: T) {
        prefs.edit().putString(key, json.encodeToString(value)).apply()
    }

    // ---- device id ----
    fun deviceId(): String {
        var id = prefs.getString("device_id", null)
        if (id.isNullOrEmpty()) {
            id = "dev-${UUID.randomUUID().toString().replace("-", "").take(10)}"
            prefs.edit().putString("device_id", id).apply()
        }
        return id
    }

    // ---- settings ----
    var settings: AppSettings
        get() = read("settings", DEFAULT_SETTINGS)
        set(v) = write("settings", v)

    // ---- profile ----
    var profile: UserProfile?
        get() = read<UserProfile?>("profile", null)
        set(v) { if (v == null) prefs.edit().remove("profile").apply() else write("profile", v) }

    // ---- attempts ----
    var attempts: List<QuizAttempt>
        get() = read("attempts", emptyList())
        set(v) = write("attempts", v)

    fun addAttempt(a: QuizAttempt) {
        attempts = listOf(a) + attempts
    }

    // ---- mistakes ----
    var mistakes: Map<String, MistakeRecord>
        get() = read("mistakes", emptyMap())
        set(v) = write("mistakes", v)

    fun recordMistake(questionId: String, selectedLabel: String, now: String) {
        val cur = mistakes[questionId]
        val next = MistakeRecord(
            questionId = questionId,
            missCount = (cur?.missCount ?: 0) + 1,
            lastMissedAt = now,
            lastSelectedLabel = selectedLabel,
        )
        mistakes = mistakes + (questionId to next)
    }

    // ---- plan ----
    var plan: StudyPlan?
        get() = read<StudyPlan?>("plan", null)
        set(v) { if (v == null) prefs.edit().remove("plan").apply() else write("plan", v) }

    // ---- paused quizzes ----
    var pausedQuizzes: List<PausedQuizState>
        get() = read("paused_quizzes", emptyList())
        set(v) = write("paused_quizzes", v)

    fun upsertPaused(p: PausedQuizState): List<PausedQuizState> {
        val list = pausedQuizzes.filter { it.session.id != p.session.id }
        val next = listOf(p) + list
        pausedQuizzes = next
        return next
    }

    fun removePaused(sessionId: String): List<PausedQuizState> {
        val next = pausedQuizzes.filter { it.session.id != sessionId }
        pausedQuizzes = next
        return next
    }

    // ---- FSRS card states (questions + formula flashcards) ----
    var fsrsCards: Map<String, FsrsCard>
        get() = read("fsrs_cards", emptyMap())
        set(v) = write("fsrs_cards", v)

    // ---- persisted AI tutor chats, keyed by question id ----
    var aiChats: Map<String, List<ChatMessage>>
        get() = read("ai_chats", emptyMap())
        set(v) = write("ai_chats", v)

    companion object {
        val DEFAULT_SETTINGS = AppSettings()
    }
}
