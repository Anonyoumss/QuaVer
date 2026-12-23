package com.anonyoumss.gatver.fsrs

import com.anonyoumss.gatver.data.FsrsCard
import java.time.Instant
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow

/**
 * FSRS-5 spaced repetition (open-spaced-repetition/awesome-fsrs spec).
 * Ratings: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy.
 * Time unit: days. All weights are the published FSRS-5 defaults.
 */

val FSRS_W = doubleArrayOf(
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
    1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
    2.9898, 0.51655, 0.6621,
)

private const val S_MIN = 0.01
private const val S_MAX = 36500.0
private const val DECAY = -0.5
private const val FACTOR = 19.0 / 81.0 // so R(S, S) = 0.9
private const val DAY_MS = 24.0 * 60 * 60 * 1000

enum class Grade(val rating: Int, val label: String) {
    AGAIN(1, "Again"),
    HARD(2, "Hard"),
    GOOD(3, "Good"),
    EASY(4, "Easy");

    companion object {
        fun fromRating(r: Int): Grade = entries.firstOrNull { it.rating == r } ?: GOOD
    }
}

private fun clamp(v: Double, lo: Double, hi: Double) = min(hi, maxOf(lo, v))
private fun clampD(d: Double) = clamp(d, 1.0, 10.0)

/** Probability of recall `tDays` days after review at stability `s`. */
fun retrievability(tDays: Double, s: Double): Double {
    return (1 + (FACTOR * maxOf(0.0, tDays)) / maxOf(S_MIN, s)).pow(DECAY)
}

/** Days until retrievability drops to `retention`. */
fun intervalForRetention(s: Double, retention: Double): Double {
    return (s / FACTOR) * (retention.pow(1 / DECAY) - 1)
}

private fun initDifficulty(g: Int): Double {
    return clampD(FSRS_W[4] - exp(FSRS_W[5] * (g - 1)) + 1)
}

private fun nextDifficulty(d: Double, g: Int): Double {
    val delta = -FSRS_W[6] * (g - 3)
    val damped = d + (delta * (10 - d)) / 9
    return clampD(FSRS_W[7] * initDifficulty(4) + (1 - FSRS_W[7]) * damped)
}

private fun elapsedDays(card: FsrsCard?, nowMs: Long): Double {
    val lr = card?.lastReview ?: return 0.0
    return try {
        maxOf(0.0, (nowMs - Instant.parse(lr).toEpochMilli()) / DAY_MS)
    } catch (_: Exception) { 0.0 }
}

/** Apply one review grade to a card state; returns the next card. */
fun reviewCard(card: FsrsCard?, grade: Grade, nowMs: Long = System.currentTimeMillis()): FsrsCard {
    val elapsed = elapsedDays(card, nowMs)

    if (card == null || card.reps == 0) {
        // First review: seed from the grade.
        val s = maxOf(S_MIN, FSRS_W[grade.rating - 1])
        val d = initDifficulty(grade.rating)
        return finish(s, d, grade, card, nowMs)
    }

    val S = maxOf(S_MIN, card.stability.toDouble())
    val D = clampD(card.difficulty.toDouble())
    val R = retrievability(elapsed, S)
    val g = grade.rating

    val newS: Double = if (elapsed == 0.0) {
        // Same-day (short-term) update.
        S * exp(FSRS_W[17] * (g - 3 + FSRS_W[18]))
    } else if (g == 1) {
        // Post-lapse stability, capped near previous stability.
        val cap = S * exp(-FSRS_W[17] * FSRS_W[18])
        val sFail = FSRS_W[11] * D.pow(-FSRS_W[12]) *
            ((S + 1).pow(FSRS_W[13]) - 1) *
            exp(FSRS_W[14] * (1 - R))
        min(sFail, cap)
    } else {
        val hardPenalty = if (g == 2) FSRS_W[15] else 1.0
        val easyBonus = if (g == 4) FSRS_W[16] else 1.0
        S * (1 + exp(FSRS_W[8]) * (11 - D) * S.pow(-FSRS_W[9]) *
            (exp(FSRS_W[10] * (1 - R)) - 1) * hardPenalty * easyBonus)
    }.coerceIn(S_MIN, S_MAX)

    val newD = nextDifficulty(D, g)
    return finish(newS, newD, grade, card, nowMs)
}

private fun finish(
    s: Double,
    d: Double,
    grade: Grade,
    prev: FsrsCard?,
    nowMs: Long,
): FsrsCard {
    // Target retention per grade: Again relearns quickly, Easy aims lower.
    val retention = when (grade) {
        Grade.AGAIN -> 0.9
        Grade.HARD -> 0.92
        Grade.GOOD -> 0.9
        Grade.EASY -> 0.85
    }
    var days = intervalForRetention(s, retention)
    if (grade == Grade.AGAIN) days = min(days, 1.0 / 24.0) // ~1 hour relearn step
    days = days.coerceIn(if (grade == Grade.AGAIN) 10.0 / (24 * 60) else 0.5, 365.0)
    val dueMs = nowMs + (days * DAY_MS).toLong()
    return FsrsCard(
        id = prev?.id ?: "",
        difficulty = d.toFloat(),
        stability = s.toFloat(),
        reps = (prev?.reps ?: 0) + 1,
        lapses = (prev?.lapses ?: 0) + if (grade == Grade.AGAIN && (prev?.reps ?: 0) > 0) 1 else 0,
        due = Instant.ofEpochMilli(dueMs).toString(),
        lastReview = Instant.ofEpochMilli(nowMs).toString(),
    )
}

/** Derive a grade from quiz performance for automatic card updates. */
fun gradeFromResult(correct: Boolean, wasRepeat: Boolean): Grade = when {
    !correct -> Grade.AGAIN
    wasRepeat -> Grade.GOOD
    else -> Grade.EASY
}

/** Cards due for review right now. */
fun dueCards(cards: Map<String, FsrsCard>, nowMs: Long = System.currentTimeMillis()): List<FsrsCard> {
    return cards.values
        .filter { c ->
            try { Instant.parse(c.due).toEpochMilli() <= nowMs } catch (_: Exception) { false }
        }
        .sortedBy { c -> try { Instant.parse(c.due).toEpochMilli() } catch (_: Exception) { 0L } }
}
