package com.anonyoumss.gatver.quiz

import com.anonyoumss.gatver.data.*

private fun nowId(prefix: String) = "$prefix-${System.currentTimeMillis()}"

private fun passageMapFor(mod: GatModule): Map<String, Passage> =
    mod.passages.associateBy { it.id }

/** Only passages actually referenced by the session's questions. */
private fun passageMapForQuestions(questions: List<Question>): Map<String, Passage> {
    val ids = questions.mapNotNull { it.passageId }.toSet()
    return Bank.allPassagesById.filterKeys { it in ids }
}

private val allPassagesForSession: Map<String, Passage> get() = Bank.allPassagesById

fun buildModuleQuiz(moduleId: String, timed: Boolean, typeFilter: QuestionType? = null): QuizSession {
    val mod = Bank.moduleById(moduleId)
        ?: throw IllegalArgumentException("Module not found: $moduleId")
    val questions = if (typeFilter != null) mod.questions.filter { it.type == typeFilter } else mod.questions
    return QuizSession(
        id = "mod-${mod.number}-${typeFilter ?: "all"}-${System.currentTimeMillis()}",
        title = if (typeFilter != null)
            "Chapter ${mod.number}: ${Bank.typeLabel(typeFilter)}"
        else "Chapter ${mod.number}: ${mod.title}",
        subtitle = "${questions.size} questions · ${if (timed) "Timed" else "Untimed"}",
        kind = if (typeFilter != null) QuizModeKind.module_type else QuizModeKind.module,
        moduleId = mod.id,
        typeFilter = typeFilter,
        timed = timed,
        secondsPerQuestion = 60,
        questions = questions,
        passages = passageMapFor(mod),
    )
}

/** Practice a single lesson (sub-topic) inside a chapter. */
fun buildLessonQuiz(moduleId: String, lessonId: String, timed: Boolean): QuizSession {
    val mod = Bank.moduleById(moduleId)
    val lessonTitle = mod?.lessons?.firstOrNull { it.id == lessonId }?.title ?: lessonId
    val questions = (mod?.questions ?: emptyList()).filter { it.lesson == lessonId }
    return QuizSession(
        id = "lesson-$moduleId-$lessonId-${System.currentTimeMillis()}",
        title = "${mod?.let { "Ch ${it.number} · " } ?: ""}$lessonTitle",
        subtitle = "${questions.size} questions · ${if (timed) "Timed" else "Untimed"}",
        kind = QuizModeKind.lesson,
        moduleId = moduleId,
        lessonId = lessonId,
        timed = timed,
        secondsPerQuestion = 60,
        questions = questions,
        passages = emptyMap(),
    )
}

private fun seededShuffle(arr: List<Question>, seed: Long): List<Question> {
    val out = arr.toMutableList()
    var s = (seed % 233280).toInt().let { if (it <= 0) it + 233279 else it }
    for (i in out.size - 1 downTo 1) {
        s = (s * 9301 + 49297) % 233280
        val j = (s / 233280.0 * (i + 1)).toInt().coerceIn(0, i)
        val tmp = out[i]; out[i] = out[j]; out[j] = tmp
    }
    return out
}

private fun takeSpread(arr: List<Question>, count: Int, offset: Int): List<Question> {
    val out = mutableListOf<Question>()
    if (arr.isEmpty()) return out
    for (i in 0 until count) out.add(arr[(offset + i * 7) % arr.size])
    return out
}

/**
 * Official GAT Quantitative section: 22 questions in 25 minutes,
 * mixing MCQ and quantitative comparison items.
 */
fun buildPart22(partIndex: Int, timed: Boolean): QuizSession {
    val all = Bank.allQuestions
    val mcqs = all.filter { it.type == QuestionType.mcq }
    val comps = all.filter { it.type == QuestionType.comparison }

    // Official mix: mostly MCQ with a handful of comparison items.
    val questions = takeSpread(mcqs, 18, partIndex * 18) +
        takeSpread(comps, 4, partIndex * 4)

    return QuizSession(
        id = "part22-${partIndex + 1}-${System.currentTimeMillis()}",
        title = "GAT Quantitative Section ${partIndex + 1}",
        subtitle = "22 questions · Official format · ${if (timed) "25 min" else "Untimed"}",
        kind = QuizModeKind.part22,
        partIndex = partIndex + 1,
        timed = timed,
        secondsPerQuestion = Math.round(1500.0 / 22).toInt(), // ~68s per question over 25 min
        questions = questions,
        passages = allPassagesForSession,
    )
}

/** Full Quantitative mock: two official sections worth (44 questions). */
fun buildMock44(mockIndex: Int, timed: Boolean): QuizSession {
    val partA = buildPart22(mockIndex * 2, timed)
    val partB = buildPart22(mockIndex * 2 + 1, timed)
    val seen = mutableSetOf<String>()
    val questions = (partA.questions + partB.questions).filter { seen.add(it.id) }
    return QuizSession(
        id = "mock44-${mockIndex + 1}-${System.currentTimeMillis()}",
        title = "Full Quantitative Mock ${mockIndex + 1}",
        subtitle = "${questions.size} questions · ${if (timed) "50 min" else "Untimed"}",
        kind = QuizModeKind.mock44,
        mockIndex = mockIndex + 1,
        timed = timed,
        secondsPerQuestion = Math.round(3000.0 / maxOf(1, questions.size)).toInt(),
        questions = questions,
        passages = allPassagesForSession,
    )
}

/**
 * Diagnostic test: up to `perLesson` questions from EVERY lesson in scope.
 * scope: "all" | chapter moduleId | "$moduleId:$lessonId"
 */
fun buildDiagnosticQuiz(scope: String, perLesson: Int = 5, seed: Long = System.currentTimeMillis()): QuizSession {
    var pool = Bank.allQuestions
    var scopeLabel = "Full Diagnostic"
    if (scope.contains(':')) {
        val parts = scope.split(':', limit = 2)
        val modId = parts[0]; val lessonId = parts[1]
        pool = Bank.allQuestions.filter { it.moduleId == modId && it.lesson == lessonId }
        val mod = Bank.moduleById(modId)
        val les = mod?.lessons?.firstOrNull { it.id == lessonId }
        scopeLabel = "${mod?.let { "Ch ${it.number} · " } ?: ""}${les?.title ?: lessonId}"
    } else if (scope != "all") {
        pool = Bank.allQuestions.filter { it.moduleId == scope }
        val mod = Bank.moduleById(scope)
        scopeLabel = "Diagnostic: ${mod?.let { "Chapter ${it.number} ${it.title}" } ?: scope}"
    }

    // Group by lesson, sample up to perLesson each.
    val byLesson = LinkedHashMap<String, MutableList<Question>>()
    for (q in pool) {
        val key = "${q.moduleId}::${q.lesson ?: "general"}"
        byLesson.getOrPut(key) { mutableListOf() }.add(q)
    }
    val questions = mutableListOf<Question>()
    for (group in byLesson.values) {
        questions.addAll(seededShuffle(group, seed).take(perLesson))
    }
    val ordered = seededShuffle(questions, seed + 1)

    return QuizSession(
        id = "diagnostic-$scope-${System.currentTimeMillis()}",
        title = scopeLabel,
        subtitle = "${ordered.size} questions · $perLesson per lesson · Untimed",
        kind = QuizModeKind.diagnostic,
        timed = false,
        secondsPerQuestion = 60,
        questions = ordered,
        passages = allPassagesForSession,
    )
}

fun buildMistakeQuiz(questionIds: List<String>, timed: Boolean, repeatOnly: Boolean): QuizSession {
    val questions = questionIds.mapNotNull { Bank.questionsById[it] }
    return QuizSession(
        id = "mistakes-${if (repeatOnly) "repeat" else "all"}-${System.currentTimeMillis()}",
        title = if (repeatOnly) "Repeat Mistakes Review" else "Mistake Notebook Quiz",
        subtitle = "${questions.size} questions · ${if (timed) "Timed" else "Untimed"}",
        kind = QuizModeKind.mistakes,
        timed = timed,
        secondsPerQuestion = 60,
        questions = questions,
        passages = passageMapForQuestions(questions),
    )
}

/** FSRS review session: questions whose cards are currently due. */
fun buildFsrsQuiz(questionIds: List<String>, timed: Boolean): QuizSession {
    val questions = questionIds.mapNotNull { Bank.questionsById[it] }
    return QuizSession(
        id = "fsrs-${System.currentTimeMillis()}",
        title = "FSRS Review — Due Cards",
        subtitle = "${questions.size} questions due for review · ${if (timed) "Timed" else "Untimed"}",
        kind = QuizModeKind.review,
        timed = timed,
        secondsPerQuestion = 60,
        questions = questions,
        passages = passageMapForQuestions(questions),
    )
}

fun buildRetakeSession(attempt: QuizAttempt, timed: Boolean): QuizSession = when (attempt.kind) {
    QuizModeKind.module -> buildModuleQuiz(attempt.moduleId ?: "", timed)
    QuizModeKind.module_type -> buildModuleQuiz(attempt.moduleId ?: "", timed, attempt.typeFilter)
    QuizModeKind.lesson -> buildLessonQuiz(attempt.moduleId ?: "", attempt.lessonId ?: "", timed)
    QuizModeKind.part22 -> buildPart22(maxOf(0, (attempt.partIndex ?: 1) - 1), timed)
    QuizModeKind.mock44 -> buildMock44(maxOf(0, (attempt.mockIndex ?: 1) - 1), timed)
    QuizModeKind.diagnostic -> buildDiagnosticQuiz("all", 5)
    QuizModeKind.mistakes, QuizModeKind.review -> buildMistakeQuiz(attempt.answers.keys.toList(), timed, false)
}

/** Test Night Review: weakest + least-practiced questions, 24 max. */
fun buildReviewQuiz(
    attempts: List<QuizAttempt>,
    mistakes: Map<String, MistakeRecord>,
    timed: Boolean,
): QuizSession {
    val stats = mutableMapOf<String, Pair<Int, Int>>() // id -> (seen, correct)
    for (attempt in attempts) {
        for ((qid, label) in attempt.answers) {
            val q = Bank.questionsById[qid] ?: continue
            val (seen, correct) = stats[qid] ?: (0 to 0)
            stats[qid] = (seen + 1) to (correct + if (label == q.correctLabel) 1 else 0)
        }
    }
    val scored = Bank.allQuestions.map { q ->
        val (seen, correct) = stats[q.id] ?: (0 to 0)
        val miss = mistakes[q.id]?.missCount ?: 0
        val accuracy = if (seen > 0) correct.toDouble() / seen else 0.0
        val score = miss * 3.0 +
            (if (seen > 0) (1 - accuracy) * 2 else 0.0) +
            maxOf(0, 3 - seen) * 0.8 +
            (if (q.flagged) 0.5 else 0.0)
        Triple(q, score, seen)
    }.sortedWith(compareByDescending<Triple<Question, Double, Int>> { it.second }.thenBy { it.first.number })
    val picked = scored.take(24).map { it.first }
    return QuizSession(
        id = "review-${System.currentTimeMillis()}",
        title = "Test Night Review",
        subtitle = "${picked.size} questions · weakest + least practiced · ${if (timed) "Timed" else "Untimed"}",
        kind = QuizModeKind.review,
        timed = timed,
        secondsPerQuestion = 60,
        questions = picked,
        passages = passageMapForQuestions(picked),
    )
}
