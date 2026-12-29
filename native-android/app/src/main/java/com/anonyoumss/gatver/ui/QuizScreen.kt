package com.anonyoumss.gatver.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.anonyoumss.gatver.ai.ChatTurn
import com.anonyoumss.gatver.ai.MistakeStoryItem
import com.anonyoumss.gatver.ai.buildVisualDoc
import com.anonyoumss.gatver.ai.explainAnswer
import com.anonyoumss.gatver.ai.generateAnimatedVisual
import com.anonyoumss.gatver.ai.generateMistakeStory
import com.anonyoumss.gatver.ai.getQuestionHint
import com.anonyoumss.gatver.ai.hasAiKey
import com.anonyoumss.gatver.ai.tutorChat
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.quiz.buildRetakeSession
import com.anonyoumss.gatver.stats.computeQuestionStats
import com.anonyoumss.gatver.stats.formatDuration
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import kotlin.math.min

private const val IDLE_PAUSE_SECONDS = 45L

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun QuizScreen(app: GatAppState, qs: QuizRuntimeState) {
    val session = qs.session
    val question = session.questions.getOrNull(qs.currentIndex)
    val scope = rememberCoroutineScope()
    var lastInteraction by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var perQuestionLeft by remember { mutableIntStateOf(session.secondsPerQuestion) }
    var confirmFinish by remember { mutableStateOf(false) }
    var whiteboardOpen by remember { mutableStateOf(false) }
    val questionStats = remember(app.attempts) { computeQuestionStats(app.attempts) }

    // lifecycle auto-pause
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_STOP && !qs.finished && !qs.paused) {
                // Auto-pause only stops the timer; progress is already saved and the quiz stays open.
                qs.autoPaused = true
            }
        }
        lifecycleOwner.lifecycle.addObserver(obs)
        onDispose { lifecycleOwner.lifecycle.removeObserver(obs) }
    }

    // timers (stop on manual pause, auto-pause, or while the answer is revealed)
    LaunchedEffect(qs.paused, qs.finished, qs.autoPaused, qs.revealed) {
        while (!qs.paused && !qs.finished && !qs.autoPaused) {
            delay(1000)
            if (!qs.revealed) {
                qs.elapsedSeconds += 1
                if (session.timed) {
                    perQuestionLeft -= 1
                    if (perQuestionLeft <= 0) {
                        qs.currentIndex = min(qs.currentIndex + 1, session.questions.size - 1)
                        perQuestionLeft = session.secondsPerQuestion
                    }
                }
                // idle detection: pause only the timer
                if ((System.currentTimeMillis() - lastInteraction) / 1000 > IDLE_PAUSE_SECONDS) {
                    qs.autoPaused = true
                }
            }
        }
    }

    // persist progress on answer/flag/navigation changes (not every timer tick)
    LaunchedEffect(qs.answers, qs.flagged, qs.currentIndex) {
        if (!qs.finished && !qs.paused) {
            store_upsert(app, qs)
        }
    }

    val touch = {
        lastInteraction = System.currentTimeMillis()
        if (qs.autoPaused) qs.autoPaused = false
    }

    Box(
        Modifier
            .fillMaxSize()
            .pointerInput(Unit) {
                awaitEachGesture {
                    awaitFirstDown()
                    lastInteraction = System.currentTimeMillis()
                }
            },
    ) {
        if (qs.finished) {
            ResultScreen(app, qs)
        } else {
            Column(Modifier.fillMaxSize()) {
                // top bar
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    IconButton(onClick = { app.exitQuiz(qs, discard = false) }) {
                        MaterialIcon(Icons.byName("close") ?: 0)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(session.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            "Q ${qs.currentIndex + 1}/${session.questions.size} · ${formatDuration(qs.elapsedSeconds)}" +
                                if (session.timed) " · ${perQuestionLeft}s" else "",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (session.timed) {
                        Surface(
                            shape = CircleShape,
                            color = if (perQuestionLeft <= 10) MaterialTheme.colorScheme.errorContainer
                            else MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Text(
                                "${perQuestionLeft}s",
                                Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Bold,
                                color = if (perQuestionLeft <= 10) MaterialTheme.colorScheme.onErrorContainer
                                else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Spacer(Modifier.width(6.dp))
                    }
                    IconButton(onClick = { confirmFinish = true }) {
                        MaterialIcon(Icons.byName("check_circle") ?: 0,
                            tint = MaterialTheme.colorScheme.primary)
                    }
                    IconButton(onClick = { whiteboardOpen = true }) {
                        MaterialIcon(Icons.byName("draw") ?: 0)
                    }
                    IconButton(onClick = { app.pauseQuiz(qs) }) {
                        MaterialIcon(Icons.byName("pause") ?: 0)
                    }
                }
                LinearProgressIndicator(
                    progress = { (qs.currentIndex + 1).toFloat() / session.questions.size },
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                )

                if (qs.autoPaused && !qs.paused && !qs.finished) {
                    Surface(
                        color = MaterialTheme.colorScheme.tertiaryContainer,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            MaterialIcon(Icons.Timer, sizeSp = 18,
                                tint = MaterialTheme.colorScheme.onTertiaryContainer)
                            Spacer(Modifier.width(8.dp))
                            Text(
                                if (qs.revealed) "Timer paused while the answer is shown" else "Timer paused — your progress is saved",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onTertiaryContainer,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = {
                                qs.autoPaused = false
                                lastInteraction = System.currentTimeMillis()
                            }) { Text("Resume timer") }
                        }
                    }
                }

                if (question != null) {
                    AnimatedContent(
                        modifier = Modifier.weight(1f),
                        targetState = qs.currentIndex,
                        transitionSpec = {
                            val dir = if (targetState > initialState) 1 else -1
                            (slideInHorizontally { it * dir / 3 } + fadeIn()) togetherWith
                                (slideOutHorizontally { -it * dir / 3 } + fadeOut())
                        },
                        label = "questionTransition",
                    ) { idx ->
                        val q = session.questions.getOrNull(idx)
                        if (q != null) QuestionBody(app, qs, q, touch, questionStats)
                    }
                }

                // bottom controls
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    TextButton(onClick = {
                        touch()
                        qs.currentIndex = (qs.currentIndex - 1).coerceAtLeast(0)
                        perQuestionLeft = session.secondsPerQuestion
                        qs.revealed = false; qs.hintText = null; qs.explainText = null
                    }, enabled = qs.currentIndex > 0) {
                        MaterialIcon(Icons.byName("chevron_left") ?: 0, sizeSp = 20)
                        Text("Prev")
                    }
                    Spacer(Modifier.weight(1f))
                    val qid = question?.id
                    val isFlagged = qid != null && qs.flagged[qid] == true
                    FilledIconToggleButton(
                        checked = isFlagged,
                        onCheckedChange = {
                            touch()
                            if (qid != null) qs.flagged = qs.flagged + (qid to !isFlagged)
                        },
                    ) {
                        MaterialIcon(Icons.byName("flag") ?: 0, sizeSp = 20,
                            tint = if (isFlagged) MaterialTheme.colorScheme.error
                            else MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (qs.currentIndex == session.questions.size - 1) {
                        Button(onClick = {
                            touch()
                            app.finishQuiz(qs)
                        }) { Text("Submit") }
                    } else {
                        Button(onClick = {
                            touch()
                            qs.currentIndex += 1
                            perQuestionLeft = session.secondsPerQuestion
                            qs.revealed = false; qs.hintText = null; qs.explainText = null
                        }) {
                            Text("Next")
                            Spacer(Modifier.width(4.dp))
                            MaterialIcon(Icons.byName("chevron_right") ?: 0, sizeSp = 20)
                        }
                    }
                }
            }
        }

        // pause overlay
        if (qs.paused && !qs.finished) {
            PauseOverlay(app, qs)
        }

        // transparent drawing whiteboard over the quiz
        if (whiteboardOpen) {
            WhiteboardOverlay(onClose = { whiteboardOpen = false })
        }

        if (confirmFinish && !qs.finished) {
            AlertDialog(
                onDismissRequest = { confirmFinish = false },
                title = { Text("Submit quiz?") },
                text = { Text("You have answered ${qs.answers.size} of ${session.questions.size} questions. Unanswered questions count as incorrect.") },
                confirmButton = {
                    TextButton(onClick = { confirmFinish = false; app.finishQuiz(qs) }) {
                        Text("Submit", color = MaterialTheme.colorScheme.primary)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { confirmFinish = false }) { Text("Keep going") }
                },
            )
        }
    }
}

private fun store_upsert(app: GatAppState, qs: QuizRuntimeState) {
    app.store.upsertPaused(PausedQuizState(
        session = qs.session,
        currentIdx = qs.currentIndex,
        answers = qs.answers,
        flagged = qs.flagged,
        elapsedSeconds = qs.elapsedSeconds,
        pausedAt = Instant.now().toString(),
    ))
}

private var quoteCursor = 0

@Composable
private fun PauseOverlay(app: GatAppState, qs: QuizRuntimeState) {
    // Cycle through quotes in intensity order so repeated pauses escalate.
    val quote = remember {
        val list = Bank.motivation
        val q = list.getOrNull(quoteCursor % list.size.coerceAtLeast(1))
        quoteCursor += 1 + (0..2).random()
        q
    }
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background.copy(alpha = 0.97f),
    ) {
        Column(
            Modifier.fillMaxSize().padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            MaterialIcon(Icons.byName("self_improvement") ?: 0, sizeSp = 56,
                tint = MaterialTheme.colorScheme.primary)
            Spacer(Modifier.height(16.dp))
            Text("Do not stop now", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(
                "Your answers, flags, and timer are saved. Take a breath — you can continue exactly where you left off.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            if (quote != null) {
                Spacer(Modifier.height(24.dp))
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Column(Modifier.padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text("“${quote.text}”", style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
                        Spacer(Modifier.height(6.dp))
                        Text("— ${quote.source}", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            Spacer(Modifier.height(32.dp))
            Button(onClick = { app.resumeQuiz(qs) }, modifier = Modifier.fillMaxWidth()) {
                MaterialIcon(Icons.byName("play_arrow") ?: 0, sizeSp = 20)
                Spacer(Modifier.width(8.dp))
                Text("Resume Quiz")
            }
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { app.exitQuiz(qs, discard = false) }, modifier = Modifier.fillMaxWidth()) {
                Text("Save & Exit to Dashboard")
            }
            TextButton(onClick = { app.exitQuiz(qs, discard = true) }) {
                Text("Discard This Attempt", color = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun QuestionBody(app: GatAppState, qs: QuizRuntimeState, q: Question, touch: () -> Unit, questionStats: Map<String, com.anonyoumss.gatver.stats.QuestionStat>) {
    val session = qs.session
    val scope = rememberCoroutineScope()
    val passage = q.passageId?.let { session.passages[it] }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
    ) {
        if (passage != null) {
            item {
                Column {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Column(Modifier.padding(14.dp)) {
                        Text(passage.title, fontWeight = FontWeight.Bold,
                            style = MaterialTheme.typography.titleSmall)
                        Spacer(Modifier.height(6.dp))
                        androidx.compose.material3.Text(
                            htmlToAnnotated(
                                passage.bodyHtml,
                                highlightRefs = qs.revealed,
                                highlightColor = MaterialTheme.colorScheme.tertiaryContainer,
                            ),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                }
            }
        }
        item {
            Column {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "${Bank.typeLabel(q.type)} · Q${q.number.takeIf { it > 0 } ?: qs.currentIndex + 1}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.SemiBold,
                        )
                        questionStats[q.id]?.let { st ->
                            if (st.seen > 0) {
                                Spacer(Modifier.width(8.dp))
                                Text(
                                    "Seen ×${st.seen} · ✓${st.correct} ✗${st.seen - st.correct}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                    if (q.flagged || q.relationship != null) {
                        Spacer(Modifier.height(4.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (q.flagged) {
                                AssistChip(onClick = {}, label = { Text("⚑ Check", style = MaterialTheme.typography.labelSmall) },
                                    colors = AssistChipDefaults.assistChipColors(
                                        containerColor = MaterialTheme.colorScheme.errorContainer,
                                        labelColor = MaterialTheme.colorScheme.onErrorContainer))
                            }
                            q.relationship?.let {
                                AssistChip(onClick = {}, label = { Text(it.removePrefix("Relationship:").trim(), style = MaterialTheme.typography.labelSmall) })
                            }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    if (q.type == QuestionType.comparison && !q.comparisonValue1.isNullOrBlank() && !q.comparisonValue2.isNullOrBlank()) {
                        if (!q.comparisonStem.isNullOrBlank()) {
                            MathText(q.comparisonStem!!, style = MaterialTheme.typography.bodyLarge)
                            Spacer(Modifier.height(10.dp))
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(12.dp))
                                .clip(RoundedCornerShape(12.dp)),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f))
                                        .padding(vertical = 6.dp, horizontal = 8.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        "VALUE 1 (QUANTITY A)",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    MathText(q.comparisonValue1!!, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                            VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                            Column(modifier = Modifier.weight(1f)) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f))
                                        .padding(vertical = 6.dp, horizontal = 8.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(
                                        "VALUE 2 (QUANTITY B)",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    MathText(q.comparisonValue2!!, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    } else {
                        MathText(
                            q.promptHtml.ifBlank { q.promptText },
                            style = MaterialTheme.typography.bodyLarge,
                        )
                    }
                }
            }
            // diagram image (tap to zoom)
            q.imageUrl?.let { img ->
                Spacer(Modifier.height(8.dp))
                var zoomed by remember { mutableStateOf(false) }
                Card(
                    modifier = Modifier.fillMaxWidth().clickable { zoomed = true },
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                ) {
                    Column(Modifier.padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        QuestionImage(img, Modifier.fillMaxWidth().heightIn(max = 320.dp))
                        Text("Tap image to zoom", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                if (zoomed) {
                    Dialog(onDismissRequest = { zoomed = false }) {
                        Box(
                            Modifier.fillMaxSize().clickable { zoomed = false },
                            contentAlignment = Alignment.Center,
                        ) {
                            QuestionImage(img, Modifier.fillMaxWidth().padding(16.dp))
                        }
                    }
                }
            }
            // original source reference (Module 8 leak photo/page), tap to zoom
            q.referenceImageUrl?.let { ref ->
                Spacer(Modifier.height(8.dp))
                var refZoomed by remember { mutableStateOf(false) }
                Card(
                    modifier = Modifier.fillMaxWidth().clickable { refZoomed = true },
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        QuestionImage(ref, Modifier.height(64.dp).width(96.dp))
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text("Original reference", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                            Text(
                                "Tap to zoom the original page or photo",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
                if (refZoomed) {
                    Dialog(onDismissRequest = { refZoomed = false }) {
                        Box(
                            Modifier.fillMaxSize().clickable { refZoomed = false },
                            contentAlignment = Alignment.Center,
                        ) {
                            QuestionImage(ref, Modifier.fillMaxWidth().padding(12.dp))
                        }
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            }
        }

        itemsIndexed(q.choices) { idx, choice ->
            val label = choice.label.ifBlank { ('A' + idx).toString() }
            val selected = qs.answers[q.id] == label
            val isCorrect = qs.revealed && label == q.correctLabel
            val isWrongPick = qs.revealed && selected && label != q.correctLabel
            val borderColor = when {
                isCorrect -> MaterialTheme.colorScheme.primary
                isWrongPick -> MaterialTheme.colorScheme.error
                selected -> MaterialTheme.colorScheme.primary
                else -> MaterialTheme.colorScheme.outlineVariant
            }
            val bg = when {
                isCorrect -> MaterialTheme.colorScheme.primaryContainer
                isWrongPick -> MaterialTheme.colorScheme.errorContainer
                selected -> MaterialTheme.colorScheme.secondaryContainer
                else -> MaterialTheme.colorScheme.surface
            }
            Card(
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
                    .clickable {
                        touch()
                        if (!qs.revealed) {
                            qs.answers = qs.answers + (q.id to label)
                        }
                    },
                colors = CardDefaults.cardColors(containerColor = bg),
                border = androidx.compose.foundation.BorderStroke(
                    width = if (selected || isCorrect || isWrongPick) 2.dp else 1.dp,
                    color = borderColor,
                ),
                shape = RoundedCornerShape(14.dp),
            ) {
                Row(
                    Modifier.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(
                        Modifier.size(32.dp).clip(CircleShape)
                            .background(borderColor.copy(alpha = 0.18f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, fontWeight = FontWeight.Bold, color = borderColor)
                    }
                    Spacer(Modifier.width(12.dp))
                    MathText(
                        choice.text,
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.weight(1f),
                    )
                    if (isCorrect) MaterialIcon(Icons.byName("check_circle") ?: 0,
                        tint = MaterialTheme.colorScheme.primary, sizeSp = 22)
                    if (isWrongPick) MaterialIcon(Icons.byName("close") ?: 0,
                        tint = MaterialTheme.colorScheme.error, sizeSp = 22)
                }
            }
        }

        // reveal / answer row
        item {
            Column {
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!qs.revealed) {
                    Button(onClick = {
                        touch()
                        qs.revealed = true
                    }) {
                        MaterialIcon(Icons.byName("preview") ?: Icons.byName("task_alt") ?: 0, sizeSp = 18)
                        Spacer(Modifier.width(6.dp))
                        Text("Reveal Answer")
                    }
                } else {
                    AssistChip(
                        onClick = {},
                        label = {
                            MathText(
                                "Answer: ${q.correctLabel}) ${q.choices.firstOrNull { it.label == q.correctLabel }?.text ?: ""}",
                                style = MaterialTheme.typography.labelSmall,
                            )
                        },
                        leadingIcon = { MaterialIcon(Icons.byName("check_circle") ?: 0, sizeSp = 16, tint = MaterialTheme.colorScheme.primary) },
                    )
                }
                OutlinedButton(onClick = {
                    touch()
                    if (qs.hintText == null && !qs.hintLoading) {
                        qs.hintLoading = true
                        scope.launch {
                            qs.hintText = try { getQuestionHint(app.settings, q) }
                            catch (e: Exception) { "AI error: ${e.message}" }
                            qs.hintLoading = false
                        }
                    }
                }, enabled = !qs.hintLoading) {
                    if (qs.hintLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                    else MaterialIcon(Icons.byName("lightbulb") ?: 0, sizeSp = 20, tint = MaterialTheme.colorScheme.tertiary)
                }
                if (qs.revealed) {
                    OutlinedButton(onClick = {
                        touch()
                        if (qs.explainText == null && !qs.explainLoading) {
                            qs.explainLoading = true
                            scope.launch {
                                qs.explainText = try { explainAnswer(app.settings, q) }
                                catch (e: Exception) { "AI error: ${e.message}" }
                                qs.explainLoading = false
                            }
                        }
                    }, enabled = !qs.explainLoading) {
                        if (qs.explainLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                        else MaterialIcon(Icons.byName("auto_awesome") ?: 0, sizeSp = 20, tint = MaterialTheme.colorScheme.primary)
                    }
                }
            }

            if (qs.revealed && !q.note.isNullOrBlank()) {
                Spacer(Modifier.height(6.dp))
                MathText("Note: ${q.note}", style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            qs.hintText?.let {
                Spacer(Modifier.height(8.dp))
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                    Row(Modifier.padding(12.dp)) {
                        MaterialIcon(Icons.byName("lightbulb") ?: 0, sizeSp = 18, tint = MaterialTheme.colorScheme.onTertiaryContainer)
                        Spacer(Modifier.width(8.dp))
                        androidx.compose.material3.Text(it, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onTertiaryContainer)
                    }
                }
            }
            qs.explainText?.let {
                Spacer(Modifier.height(8.dp))
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Row(Modifier.padding(12.dp)) {
                        MaterialIcon(Icons.byName("auto_awesome") ?: 0, sizeSp = 18, tint = MaterialTheme.colorScheme.onPrimaryContainer)
                        Spacer(Modifier.width(8.dp))
                        androidx.compose.material3.Text(it, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onPrimaryContainer)
                    }
                }
            }

            // Step-by-step solution from the bank (works without AI key)
            val steps = q.explanationSteps.ifEmpty {
                listOfNotNull(q.explanation?.takeIf { it.isNotBlank() })
            }
            var visualHtml by remember(q.id) { mutableStateOf<String?>(null) }
            var visualLoading by remember(q.id) { mutableStateOf(false) }
            var visualErr by remember(q.id) { mutableStateOf<String?>(null) }
            var visualOpen by remember(q.id) { mutableStateOf(false) }
            var chatOpen by remember(q.id) { mutableStateOf(false) }
            if (steps.isNotEmpty()) {
                var stepsOpen by remember(q.id) { mutableStateOf(false) }
                var stepIdx by remember(q.id) { mutableIntStateOf(0) }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(onClick = { stepsOpen = !stepsOpen }) {
                    MaterialIcon(Icons.byName("auto_stories") ?: 0, sizeSp = 18)
                    Spacer(Modifier.width(6.dp))
                    Text(if (stepsOpen) "Hide Steps" else "Step-by-Step")
                }
                if (stepsOpen) {
                    Spacer(Modifier.height(8.dp))
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Solution Steps", fontWeight = FontWeight.Bold,
                                style = MaterialTheme.typography.titleSmall)
                            if (steps.size > 1) {
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    steps.indices.forEach { i ->
                                        Box(
                                            Modifier.size(10.dp).clip(CircleShape)
                                                .background(
                                                    if (i <= stepIdx) MaterialTheme.colorScheme.primary
                                                    else MaterialTheme.colorScheme.outlineVariant)
                                                .clickable { stepIdx = i },
                                        )
                                    }
                                }
                            }
                            steps.take(stepIdx + 1).forEachIndexed { i, s ->
                                Card(
                                    colors = CardDefaults.cardColors(
                                        containerColor = if (i == stepIdx) MaterialTheme.colorScheme.primaryContainer
                                        else MaterialTheme.colorScheme.surfaceContainerHigh,
                                    ),
                                ) {
                                    Column(Modifier.padding(10.dp)) {
                                        Text("STEP ${i + 1}", style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                                        MathText(s, style = MaterialTheme.typography.bodyMedium)
                                    }
                                }
                            }
                            if (steps.size > 1) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    TextButton(onClick = { stepIdx = (stepIdx - 1).coerceAtLeast(0) },
                                        enabled = stepIdx > 0) { Text("Back") }
                                    Button(onClick = { stepIdx = (stepIdx + 1).coerceAtMost(steps.size - 1) },
                                        enabled = stepIdx < steps.size - 1) { Text("Next") }
                                    if (stepIdx < steps.size - 1) {
                                        TextButton(onClick = { stepIdx = steps.size - 1 }) { Text("Show all") }
                                    }
                                }
                            }

                            // AI-generated animated visual (M3 Expressive HTML lesson in a WebView)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = {
                                        if (visualHtml != null) { visualOpen = true; return@OutlinedButton }
                                        visualLoading = true; visualErr = null
                                        scope.launch {
                                            try {
                                                val html = generateAnimatedVisual(app.settings, q)
                                                visualHtml = buildVisualDoc(html)
                                                visualOpen = true
                                            } catch (e: Exception) {
                                                visualErr = e.message ?: "AI visual failed."
                                            } finally { visualLoading = false }
                                        }
                                    },
                                    enabled = !visualLoading && hasAiKey(app.settings),
                                ) {
                                    if (visualLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                                    else MaterialIcon(Icons.byName("animation") ?: 0, sizeSp = 18)
                                    Spacer(Modifier.width(6.dp))
                                    Text(if (visualLoading) "Animating…" else if (visualHtml != null) "View animated visual" else "Animated Visual")
                                }
                                OutlinedButton(
                                    onClick = { chatOpen = true },
                                    enabled = hasAiKey(app.settings),
                                ) {
                                    MaterialIcon(Icons.byName("psychology") ?: 0, sizeSp = 18)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Ask AI Tutor")
                                }
                            }
                            if (!hasAiKey(app.settings)) {
                                Text("Add an AI key in Settings", style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            visualErr?.let {
                                Text(it, style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }

            if (chatOpen) {
                TutorChatDialog(app, q, onClose = { chatOpen = false })
            }

            if (visualOpen && visualHtml != null) {
                var showVisual by remember { mutableStateOf(true) }
                if (showVisual) {
                    Dialog(onDismissRequest = { showVisual = false }) {
                        Surface(
                            shape = RoundedCornerShape(24.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().heightIn(max = 620.dp),
                        ) {
                            Column(Modifier.fillMaxWidth().padding(12.dp)) {
                                Row(
                                    Modifier.fillMaxWidth().padding(bottom = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    MaterialIcon(Icons.byName("animation") ?: 0, sizeSp = 20,
                                        tint = MaterialTheme.colorScheme.primary)
                                    Spacer(Modifier.width(8.dp))
                                    Text("Animated explanation", fontWeight = FontWeight.Bold,
                                        modifier = Modifier.weight(1f))
                                    TextButton(onClick = { showVisual = false }) { Text("Close") }
                                }
                                AndroidViewWeb(
                                    html = visualHtml!!,
                                    modifier = Modifier.fillMaxWidth().height(500.dp)
                                        .clip(RoundedCornerShape(16.dp)),
                                )
                            }
                        }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
            }
        }
    }
}

/** Renders self-contained HTML (AI visuals) in a sandboxed WebView. */
@android.annotation.SuppressLint("SetJavaScriptEnabled")
@Composable
private fun AndroidViewWeb(html: String, modifier: Modifier = Modifier) {
    AndroidView(
        factory = { ctx ->
            android.webkit.WebView(ctx).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = false
                settings.allowFileAccess = false
                settings.builtInZoomControls = false
                setBackgroundColor(android.graphics.Color.parseColor("#F6F9F9"))
                loadDataWithBaseURL("https://quaver.local/", html, "text/html", "utf-8", null)
            }
        },
        modifier = modifier,
        update = { view ->
            if (view.tag != html) {
                view.tag = html
                view.loadDataWithBaseURL("https://quaver.local/", html, "text/html", "utf-8", null)
            }
        },
    )
}

/** Persistent multi-turn AI tutor chat for a question. */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun TutorChatDialog(app: GatAppState, q: Question, onClose: () -> Unit) {
    var messages by remember(q.id) {
        mutableStateOf(app.store.aiChats[q.id] ?: emptyList())
    }
    var input by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()

    fun persist(list: List<ChatMessage>) {
        messages = list
        val all = app.store.aiChats.toMutableMap()
        all[q.id] = list
        app.store.aiChats = all
    }

    fun send() {
        val text = input.trim()
        if (text.isBlank() || sending) return
        val now = Instant.now().toString()
        val afterUser = messages + ChatMessage("user", text, now)
        persist(afterUser)
        input = ""
        error = null
        sending = true
        scope.launch {
            try {
                val history = afterUser.map { ChatTurn(it.role, it.content) }
                val reply = tutorChat(app.settings, q, history)
                persist(messages + ChatMessage("assistant", reply, Instant.now().toString()))
            } catch (e: Exception) {
                error = e.message ?: "AI request failed."
            } finally {
                sending = false
            }
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            runCatching { listState.animateScrollToItem(messages.lastIndex) }
        }
    }

    Dialog(onDismissRequest = onClose) {
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surface,
            modifier = Modifier.fillMaxWidth().heightIn(max = 620.dp),
        ) {
            Column(Modifier.fillMaxWidth().padding(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    MaterialIcon(Icons.byName("psychology") ?: 0, sizeSp = 20,
                        tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(8.dp))
                    Text("AI Tutor", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    if (messages.isNotEmpty()) {
                        TextButton(onClick = { persist(emptyList()); error = null }) { Text("Clear") }
                    }
                    TextButton(onClick = onClose) { Text("Close") }
                }
                Text(
                    "Ask follow-up questions. The chat remembers this question and past messages.",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 8.dp),
                )
                if (messages.isEmpty()) {
                    Text(
                        "Try: \"Why does this formula work?\" or \"Show me a simpler example.\"",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 16.dp),
                    )
                } else {
                    androidx.compose.foundation.lazy.LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxWidth().weight(1f, fill = false).heightIn(max = 380.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        items(messages) { m ->
                            val isUser = m.role == "user"
                            Row(
                                Modifier.fillMaxWidth(),
                                horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = if (isUser) MaterialTheme.colorScheme.primaryContainer
                                    else MaterialTheme.colorScheme.surfaceContainerHigh,
                                    modifier = Modifier.widthIn(max = 320.dp),
                                ) {
                                    if (isUser) {
                                        Text(
                                            m.content,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                                            modifier = Modifier.padding(10.dp),
                                        )
                                    } else {
                                        MathText(
                                            m.content,
                                            style = MaterialTheme.typography.bodySmall,
                                            modifier = Modifier.padding(10.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                if (sending) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 6.dp)) {
                        CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp)
                        Spacer(Modifier.width(8.dp))
                        Text("Tutor is thinking…", style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                error?.let {
                    Text(it, style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.padding(vertical = 4.dp))
                }
                Row(
                    Modifier.fillMaxWidth().padding(top = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = input,
                        onValueChange = { input = it },
                        placeholder = { Text("Ask about this question…") },
                        modifier = Modifier.weight(1f),
                        maxLines = 3,
                    )
                    Spacer(Modifier.width(6.dp))
                    FilledIconButton(
                        onClick = { send() },
                        enabled = input.isNotBlank() && !sending,
                    ) {
                        MaterialIcon(Icons.Send, sizeSp = 20)
                    }
                }
            }
        }
    }
}

/** Loads a question diagram from app assets and displays it. */
@Composable
fun QuestionImage(imageUrl: String, modifier: Modifier = Modifier) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val bitmap = remember(imageUrl) {
        val path = Bank.imageAssetPath(imageUrl) ?: return@remember null
        try {
            context.assets.open(path).use { android.graphics.BitmapFactory.decodeStream(it) }
        } catch (_: Exception) { null }
    }
    if (bitmap != null) {
        Image(
            bitmap = bitmap.asImageBitmap(),
            contentDescription = "Question diagram",
            modifier = modifier,
            contentScale = androidx.compose.ui.layout.ContentScale.Fit,
        )
    } else {
        Box(modifier.background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
            Text("Diagram unavailable", style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun ResultScreen(app: GatAppState, qs: QuizRuntimeState) {
    val att = qs.resultAttempt ?: return
    var reviewOpen by remember { mutableStateOf(false) }
    var story by remember { mutableStateOf<String?>(null) }
    var storyLoading by remember { mutableStateOf(false) }
    var storyErr by remember { mutableStateOf<String?>(null) }
    val storyScope = rememberCoroutineScope()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        item {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.fillMaxWidth(),
            ) {
            Spacer(Modifier.height(24.dp))
            // accuracy ring
            val ringTrack = MaterialTheme.colorScheme.surfaceContainerHigh
            val ringColor = MaterialTheme.colorScheme.primary
            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(140.dp)) {
                androidx.compose.foundation.Canvas(Modifier.fillMaxSize()) {
                    val stroke = 12.dp.toPx()
                    val radius = (size.minDimension - stroke) / 2
                    drawCircle(color = ringTrack, radius = radius,
                        style = androidx.compose.ui.graphics.drawscope.Stroke(stroke))
                    drawArc(
                        color = ringColor,
                        startAngle = -90f,
                        sweepAngle = 360f * att.accuracy / 100f,
                        useCenter = false,
                        style = androidx.compose.ui.graphics.drawscope.Stroke(stroke, cap = androidx.compose.ui.graphics.StrokeCap.Round),
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("${att.accuracy}%", style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
                    Text("accuracy", style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Spacer(Modifier.height(12.dp))
            Text(att.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                "${att.correctCount}/${att.totalQuestions} correct · ${formatDuration(att.durationSeconds)}",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            // previous comparison
            val prev = app.attempts.firstOrNull { a ->
                a.id != att.id && a.kind == att.kind && a.moduleId == att.moduleId &&
                    a.typeFilter == att.typeFilter && a.partIndex == att.partIndex && a.mockIndex == att.mockIndex
            }
            if (prev != null) {
                val delta = att.accuracy - prev.accuracy
                Text(
                    if (delta >= 0) "Improved +$delta% vs last attempt" else "Dropped ${-delta}% vs last attempt",
                    style = MaterialTheme.typography.labelMedium,
                    color = if (delta >= 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
            if (att.accuracy < 70) {
                AssistChip(
                    onClick = {},
                    label = { Text("Retake recommended") },
                    colors = AssistChipDefaults.assistChipColors(
                        containerColor = MaterialTheme.colorScheme.errorContainer,
                        labelColor = MaterialTheme.colorScheme.onErrorContainer,
                    ),
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
            val newMistakes = att.totalQuestions - att.correctCount
            if (newMistakes > 0) {
                Text(
                    "$newMistakes question${if (newMistakes == 1) "" else "s"} saved to your Mistake Notebook",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
            Spacer(Modifier.height(20.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(onClick = {
                    app.startQuiz(buildRetakeSession(att, app.settings.timedMode))
                }) {
                    MaterialIcon(Icons.byName("refresh") ?: 0, sizeSp = 18)
                    Spacer(Modifier.width(6.dp))
                    Text("Retake")
                }
                OutlinedButton(onClick = { reviewOpen = !reviewOpen }) {
                    Text(if (reviewOpen) "Hide Review" else "Review Answers")
                }
            }
            TextButton(onClick = { app.screen = Screen.Practice }) { Text("Back to Modules") }
            Spacer(Modifier.height(16.dp))
            }
        }

        item {
            Card(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically) {
                        Text("Your Mistake Story", fontWeight = FontWeight.Bold,
                            style = MaterialTheme.typography.titleSmall)
                        TextButton(
                            onClick = {
                                storyLoading = true; storyErr = null
                                storyScope.launch {
                                    try {
                                        val items = qs.session.questions
                                            .filter { att.answers[it.id] != it.correctLabel }
                                            .map { q ->
                                                MistakeStoryItem(
                                                    question = q.promptText,
                                                    type = q.type.name,
                                                    picked = att.answers[q.id] ?: "—",
                                                    correct = q.correctLabel,
                                                )
                                            }
                                        story = if (items.isEmpty()) "Perfect score — nothing to explain this time."
                                        else generateMistakeStory(app.settings, items)
                                    } catch (e: Exception) {
                                        storyErr = e.message ?: "Could not generate story."
                                    } finally { storyLoading = false }
                                }
                            },
                            enabled = !storyLoading,
                        ) {
                            MaterialIcon(Icons.AutoStories, sizeSp = 16)
                            Spacer(Modifier.width(4.dp))
                            Text(if (storyLoading) "Writing…" else if (story != null) "Regenerate" else "Generate story")
                        }
                    }
                    storyErr?.let { Text(it, color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.labelSmall) }
                    if (story != null) {
                        Text(story!!, style = MaterialTheme.typography.bodyMedium)
                    } else if (!storyLoading) {
                        Text("Let AI turn this session's misses into a short story about your weak patterns.",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        if (reviewOpen) {
            items(qs.session.questions, key = { it.id }) { q ->
                val qid = q.id
                val chosen = qs.answers[qid]
                val ok = chosen == q.correctLabel
                Card(
                    Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    colors = CardDefaults.cardColors(
                        containerColor = if (ok) MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.4f)
                        else MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.4f)),
                ) {
                    Column(Modifier.padding(12.dp)) {
                        androidx.compose.material3.Text(
                            htmlToAnnotated(q.promptText.take(160) + if (q.promptText.length > 160) "…" else ""),
                            style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "Your answer: ${chosen ?: "—"} · Correct: ${q.correctLabel}",
                            style = MaterialTheme.typography.labelSmall,
                            color = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        )
                        if (!q.note.isNullOrBlank()) {
                            Spacer(Modifier.height(2.dp))
                            Text("Note: ${q.note}", style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}
