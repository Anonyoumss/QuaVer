package com.anonyoumss.gatver.plan

import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.data.Bank
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.UUID

private val DATE_FMT = DateTimeFormatter.ISO_LOCAL_DATE

fun generateStudyPlan(
    examDateISO: String,
    dailyHours: Int,
    attempts: List<QuizAttempt> = emptyList(),
    mistakes: Map<String, MistakeRecord> = emptyMap(),
    startDateISO: String? = null,
): StudyPlan {
    val today = startDateISO?.let { runCatching { LocalDate.parse(it, DATE_FMT) }.getOrNull() } ?: LocalDate.now()
    val exam = LocalDate.parse(examDateISO, DATE_FMT)
    val totalDays = maxOf(3, java.time.temporal.ChronoUnit.DAYS.between(today, exam).toInt() + 1)

    val completedModuleCounts = mutableMapOf<String, Int>()
    for (att in attempts) {
        if (att.kind == QuizModeKind.module && att.moduleId != null) {
            completedModuleCounts[att.moduleId] = (completedModuleCounts[att.moduleId] ?: 0) + 1
        }
    }

    val tasks = mutableListOf<StudyTask>()
    fun assignDay(dayIdx: Int, item: StudyTask) {
        val clamped = dayIdx.coerceIn(0, totalDays - 1)
        tasks.add(item.copy(dayIndex = clamped + 1, dateISO = today.plusDays(clamped.toLong()).format(DATE_FMT)))
    }

    // Space Pass 1/2/3 evenly, never same module twice in a day
    val bandSize = maxOf(1, totalDays / 3)
    for (pass in 1..3) {
        val bandStart = (pass - 1) * bandSize
        Bank.modules.forEachIndexed { idx, mod ->
            val alreadyDone = (completedModuleCounts[mod.id] ?: 0) >= pass
            val dayOffset = (idx * bandSize) / Bank.modules.size
            assignDay(bandStart + dayOffset, StudyTask(
                id = "plan-mod-${mod.number}-p$pass",
                dayIndex = 0,
                title = "Chapter ${mod.number}: ${mod.title} (Pass $pass/3)",
                kind = "module",
                targetId = mod.id,
                passNumber = pass,
                estimatedMinutes = 45,
                completed = alreadyDone,
            ))
        }
    }

    for (i in 1..14) {
        val dayIdx = ((i - 1) * totalDays) / 14
        assignDay(dayIdx, StudyTask(
            id = "plan-part-$i", dayIndex = 0,
            title = "Official GAT Quant Section $i (22 Questions)",
            kind = "part22", targetId = i.toString(), estimatedMinutes = 25,
        ))
    }

    for (i in 1..8) {
        val dayIdx = ((i - 1) * totalDays) / 8
        assignDay(dayIdx, StudyTask(
            id = "plan-mock-$i", dayIndex = 0,
            title = "Full Quantitative Mock $i (44 Questions)",
            kind = "mock44", targetId = i.toString(), estimatedMinutes = 50,
        ))
    }

    val flashSlots = maxOf(1, totalDays / 7)
    for (f in 1..flashSlots) {
        val dayIdx = ((f - 1) * totalDays) / flashSlots
        assignDay(dayIdx, StudyTask(
            id = "plan-flash-$f", dayIndex = 0,
            title = "Formula Flashcard Review (FSRS)",
            kind = "flashcards", targetId = "all", estimatedMinutes = 15,
        ))
    }

    val mistakeCount = mistakes.size
    if (mistakeCount > 0) {
        val reviewSlots = minOf(5, maxOf(1, (mistakeCount + 14) / 15))
        for (r in 1..reviewSlots) {
            val dayIdx = (r * totalDays) / (reviewSlots + 1)
            assignDay(dayIdx, StudyTask(
                id = "plan-mistakes-$r", dayIndex = 0,
                title = "Adaptive Mistake Review ($mistakeCount missed Qs)",
                kind = "mistakes", targetId = "all", estimatedMinutes = 20,
            ))
        }
    }

    return StudyPlan(
        examDate = examDateISO,
        startDate = today.format(DATE_FMT),
        dailyHours = dailyHours,
        createdAt = java.time.Instant.now().toString(),
        generatedBy = "spaced",
        tasks = tasks.sortedBy { it.dayIndex },
    )
}

private val AI_TASK_KINDS = setOf("module", "part22", "mock44", "mistakes", "flashcards", "lesson", "diagnostic")

/** Extracts a JSON array from an LLM response, tolerating prose and truncation. */
fun extractJsonArray(raw: String): String? {
    val text = raw.replace(Regex("```(?:json)?"), "").trim()
    try {
        kotlinx.serialization.json.Json.parseToJsonElement(text)
        return text
    } catch (_: Exception) { }
    val start = text.indexOf('[')
    val end = text.lastIndexOf(']')
    if (start != -1 && end > start) {
        val slice = text.substring(start, end + 1)
        try {
            kotlinx.serialization.json.Json.parseToJsonElement(slice)
            return slice
        } catch (_: Exception) { }
        val lastBrace = slice.lastIndexOf('}')
        if (lastBrace > start) {
            val repaired = slice.substring(0, lastBrace + 1) + "]"
            try {
                kotlinx.serialization.json.Json.parseToJsonElement(repaired)
                return repaired
            } catch (_: Exception) { }
        }
    }
    return null
}

fun autoCheckPlanTasks(plan: StudyPlan?, attempt: QuizAttempt): StudyPlan? {
    if (plan == null) return null
    var updated = false
    val tasks = plan.tasks.map { t ->
        if (t.completed || updated) return@map t
        val match = when (attempt.kind) {
            QuizModeKind.module -> t.kind == "module" && t.targetId == attempt.moduleId
            QuizModeKind.part22 -> t.kind == "part22" && t.targetId == (attempt.partIndex?.toString() ?: "")
            QuizModeKind.mock44 -> t.kind == "mock44" && t.targetId == (attempt.mockIndex?.toString() ?: "")
            QuizModeKind.mistakes -> t.kind == "mistakes"
            QuizModeKind.lesson -> t.kind == "lesson" &&
                t.targetId == "${attempt.moduleId}:${attempt.lessonId}"
            QuizModeKind.module_type, QuizModeKind.review, QuizModeKind.diagnostic -> false
        }
        if (match) {
            updated = true
            t.copy(completed = true)
        } else t
    }
    return if (updated) plan.copy(tasks = tasks) else plan
}
