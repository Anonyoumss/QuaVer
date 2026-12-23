package com.anonyoumss.gatver.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.fsrs.Grade
import com.anonyoumss.gatver.fsrs.dueCards
import com.anonyoumss.gatver.fsrs.reviewCard
import com.anonyoumss.gatver.quiz.buildFsrsQuiz
import java.time.Instant

private val CARD_CHAPTERS = listOf(
    "Core Formulas", "Arithmetic & Number Sense", "Algebra", "Geometry", "Speed Tricks & Traps",
)

@Composable
fun FlashcardsScreen(app: GatAppState) {
    var chapter by remember { mutableStateOf("all") }
    var dueOnly by remember { mutableStateOf(false) }
    var idx by remember { mutableIntStateOf(0) }
    var picked by remember { mutableStateOf<Int?>(null) }
    var graded by remember { mutableStateOf(false) }
    var sessionKey by remember { mutableIntStateOf(0) }

    val deck = Bank.flashcards.cards
    val cards = remember(deck, chapter, dueOnly, app.fsrsCards) {
        var list = deck
        if (chapter != "all") list = list.filter { it.chapter == chapter }
        if (dueOnly) {
            val now = System.currentTimeMillis()
            list = list.filter { c ->
                val st = app.fsrsCards["card-${c.id}"]
                st == null || runCatching { Instant.parse(st.due).toEpochMilli() <= now }.getOrDefault(true)
            }
        }
        list
    }

    val dueQuestionIds = remember(app.fsrsCards) {
        dueCards(app.fsrsCards)
            .filter { !it.id.startsWith("card-") }
            .map { it.id }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Formula Flashcards", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(
                    "Pick the correct formula, then check the worked example. Grading schedules FSRS review.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        var expanded by remember { mutableStateOf(false) }
                        Box {
                            OutlinedButton(onClick = { expanded = true }) {
                                Text(if (chapter == "all") "All chapters (${deck.size})" else chapter)
                            }
                            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                                DropdownMenuItem(
                                    text = { Text("All chapters (${deck.size})") },
                                    onClick = { chapter = "all"; idx = 0; picked = null; graded = false; expanded = false },
                                )
                                CARD_CHAPTERS.forEach { c ->
                                    DropdownMenuItem(
                                        text = { Text("$c (${deck.count { it.chapter == c }})") },
                                        onClick = { chapter = c; idx = 0; picked = null; graded = false; expanded = false },
                                    )
                                }
                            }
                        }
                        Button(
                            onClick = { dueOnly = !dueOnly; idx = 0; picked = null; graded = false },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = if (dueOnly) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.surfaceContainerHigh,
                                contentColor = if (dueOnly) MaterialTheme.colorScheme.onPrimary
                                else MaterialTheme.colorScheme.onSurface,
                            ),
                        ) { Text("Due only") }
                    }
                }
            }
        }

        if (dueQuestionIds.isNotEmpty()) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Row(
                        Modifier.fillMaxWidth().padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        MaterialIcon(Icons.Schedule, sizeSp = 20)
                        Spacer(Modifier.width(10.dp))
                        Text(
                            "${dueQuestionIds.size} quiz questions are due for FSRS review.",
                            Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                        TextButton(onClick = {
                            app.startQuiz(buildFsrsQuiz(dueQuestionIds, app.settings.timedMode))
                        }) { Text("Practice due") }
                    }
                }
            }
        }

        if (cards.isEmpty()) {
            item {
                Card { Text("No flashcards in this filter.", Modifier.padding(20.dp)) }
            }
        } else {
            val card = cards[idx % cards.size]
            item(key = "card-$sessionKey-${card.id}") {
                AnimatedContent(
                    targetState = card,
                    transitionSpec = {
                        (slideInVertically { it / 4 } + fadeIn()) togetherWith
                            (slideOutVertically { -it / 4 } + fadeOut())
                    },
                    label = "flashcard",
                ) { c ->
                    FlashcardCard(app, c, picked, graded, cards.size, idx + 1,
                        onPick = { picked = it },
                        onGrade = { g ->
                            val key = "card-${c.id}"
                            val next = reviewCard(app.fsrsCards[key], g).copy(id = key)
                            app.fsrsCards = app.fsrsCards + (key to next)
                            app.store.fsrsCards = app.fsrsCards
                            graded = true
                        },
                        onNext = {
                            idx = (idx + 1) % cards.size
                            picked = null; graded = false; sessionKey++
                        },
                        onPrev = {
                            idx = (idx - 1 + cards.size) % cards.size
                            picked = null; graded = false; sessionKey++
                        })
                }
            }
        }
    }
}

@Composable
private fun FlashcardCard(
    app: GatAppState,
    card: FormulaCard,
    picked: Int?,
    graded: Boolean,
    total: Int,
    position: Int,
    onPick: (Int) -> Unit,
    onGrade: (Grade) -> Unit,
    onNext: () -> Unit,
    onPrev: () -> Unit,
) {
    val correct = picked == card.correctIndex
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AssistChip(onClick = {}, label = { Text(card.chapter, style = MaterialTheme.typography.labelSmall) })
                AssistChip(onClick = {}, label = { Text("Card $position of $total", style = MaterialTheme.typography.labelSmall) })
                app.fsrsCards["card-${card.id}"]?.let { st ->
                    AssistChip(
                        onClick = {},
                        label = { Text("Due ${runCatching { Instant.parse(st.due).toString().take(10) }.getOrDefault("")}", style = MaterialTheme.typography.labelSmall) },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = MaterialTheme.colorScheme.primaryContainer,
                            labelColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        ),
                    )
                }
            }

            Column {
                Text(card.title.uppercase(), style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(4.dp))
                MathText(card.prompt, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            }

            card.choices.forEachIndexed { i, choice ->
                val isPicked = picked == i
                val isCorrect = i == card.correctIndex
                val bg = when {
                    picked == null && isPicked -> MaterialTheme.colorScheme.primaryContainer
                    picked != null && isCorrect -> MaterialTheme.colorScheme.secondaryContainer
                    picked != null && isPicked -> MaterialTheme.colorScheme.errorContainer
                    else -> MaterialTheme.colorScheme.surfaceContainerHigh
                }
                Card(
                    modifier = Modifier.fillMaxWidth()
                        .clickable(enabled = picked == null) { onPick(i) },
                    colors = CardDefaults.cardColors(containerColor = bg),
                    border = androidx.compose.foundation.BorderStroke(
                        width = if (picked != null && (isPicked || isCorrect)) 2.dp else 1.dp,
                        color = when {
                            picked != null && isCorrect -> MaterialTheme.colorScheme.primary
                            picked != null && isPicked -> MaterialTheme.colorScheme.error
                            else -> MaterialTheme.colorScheme.outlineVariant
                        },
                    ),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("${'A' + i}) ", fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                        MathText(choice, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                    }
                }
            }

            if (picked != null) {
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = if (correct) MaterialTheme.colorScheme.secondaryContainer
                        else MaterialTheme.colorScheme.errorContainer,
                    ),
                ) {
                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            if (correct) "Correct!" else "Not quite — the formula is:",
                            fontWeight = FontWeight.Bold,
                            color = if (correct) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        )
                        MathText(card.formula, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
                        if (card.example.isNotBlank()) {
                            MathText(
                                "Example: ${card.example}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (card.title.contains("parallelogram", ignoreCase = true)) {
                            ParallelogramDemo()
                        }
                        if (!graded) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Grade.entries.forEach { g ->
                                    OutlinedButton(onClick = { onGrade(g) }, modifier = Modifier.weight(1f)) {
                                        Text(g.label, style = MaterialTheme.typography.labelMedium)
                                    }
                                }
                            }
                        } else {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Scheduled by FSRS", style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                TextButton(onClick = onNext) { Text("Next card →") }
                            }
                        }
                    }
                }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = onPrev) { Text("← Previous") }
                    TextButton(onClick = onNext) { Text("Skip →") }
                }
            }
        }
    }
}

/** Interactive parallelogram → triangle decomposition demo (area = base × height). */
@Composable
private fun ParallelogramDemo() {
    var split by remember { mutableIntStateOf(3) }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerLow)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text("Parallelogram = base × height. Drag to split it into triangles:",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        Slider(
            value = split.toFloat(),
            onValueChange = { split = it.toInt().coerceIn(1, 8) },
            valueRange = 1f..8f,
            steps = 6,
        )
        val primaryColor = MaterialTheme.colorScheme.primary
        val onSurfaceColor = MaterialTheme.colorScheme.onSurface
        androidx.compose.foundation.Canvas(Modifier.fillMaxWidth().height(140.dp)) {
            val w = size.width; val h = size.height
            val skew = w * 0.18f
            // parallelogram outline
            val path = androidx.compose.ui.graphics.Path().apply {
                moveTo(skew, h * 0.15f)
                lineTo(w - 8.dp.toPx(), h * 0.15f)
                lineTo(w - 8.dp.toPx() - skew, h * 0.85f)
                lineTo(8.dp.toPx(), h * 0.85f)
                close()
            }
            // vertical strips -> triangles
            val strips = split.coerceAtLeast(1)
            for (i in 0 until strips) {
                val x0 = skew + (w - skew - 16.dp.toPx()) * i / strips
                val x1 = skew + (w - skew - 16.dp.toPx()) * (i + 1) / strips
                val tri = androidx.compose.ui.graphics.Path().apply {
                    moveTo(x0, h * 0.15f)
                    lineTo(x1, h * 0.15f)
                    lineTo(x1 - skew / strips * (i + 1), h * 0.85f)
                    lineTo(x0 - skew / strips * i, h * 0.85f)
                    close()
                }
                drawPath(tri, color = primaryColor.copy(alpha = 0.25f + 0.5f * (i % 2)))
                drawPath(tri, color = primaryColor,
                    style = androidx.compose.ui.graphics.drawscope.Stroke(width = 1.5.dp.toPx()))
            }
            drawPath(path, color = onSurfaceColor,
                style = androidx.compose.ui.graphics.drawscope.Stroke(width = 2.dp.toPx()))
        }
        Text("Area = $split strips × base × height ÷ rearranged = base × height",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold)
    }
}
