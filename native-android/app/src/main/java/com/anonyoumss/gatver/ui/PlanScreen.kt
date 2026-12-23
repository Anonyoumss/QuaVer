package com.anonyoumss.gatver.ui

import android.app.DatePickerDialog
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.anonyoumss.gatver.ai.callAi
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.plan.generateStudyPlan
import com.anonyoumss.gatver.quiz.*
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

@Composable
fun PlanScreen(app: GatAppState) {
    val today = LocalDate.now()
    var startDate by remember { mutableStateOf(app.plan?.startDate?.ifBlank { null } ?: today.toString()) }
    var examDate by remember { mutableStateOf(app.plan?.examDate ?: today.plusDays(30).toString()) }
    var dailyHours by remember { mutableIntStateOf(app.plan?.dailyHours ?: 2) }
    var aiLoading by remember { mutableStateOf(false) }
    var aiMessage by remember { mutableStateOf<String?>(null) }
    var planError by remember { mutableStateOf<String?>(null) }
    var openDay by remember { mutableStateOf<Int?>(null) }
    val scope = rememberCoroutineScope()
    val appContext = LocalContext.current

    fun pickDate(initial: String, onPicked: (String) -> Unit) {
        val base = runCatching { LocalDate.parse(initial) }.getOrDefault(today)
        DatePickerDialog(
            appContext,
            { _, y, m, d -> onPicked(LocalDate.of(y, m + 1, d).toString()) },
            base.year, base.monthValue - 1, base.dayOfMonth,
        ).show()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Study Plan", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text("Spaced repetition across all chapters, official sections, and mocks before your exam.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = { pickDate(startDate) { startDate = it } },
                            modifier = Modifier.weight(1f),
                        ) {
                            MaterialIcon(Icons.byName("date_range") ?: 0, sizeSp = 16)
                            Spacer(Modifier.width(6.dp))
                            Text("Start: $startDate", style = MaterialTheme.typography.labelLarge)
                        }
                        OutlinedButton(
                            onClick = { pickDate(examDate) { examDate = it } },
                            modifier = Modifier.weight(1f),
                        ) {
                            MaterialIcon(Icons.byName("event") ?: 0, sizeSp = 16)
                            Spacer(Modifier.width(6.dp))
                            Text("Exam: $examDate", style = MaterialTheme.typography.labelLarge)
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Daily study hours: $dailyHours", modifier = Modifier.weight(1f))
                        Slider(
                            value = dailyHours.toFloat(),
                            onValueChange = { dailyHours = it.toInt().coerceIn(1, 8) },
                            valueRange = 1f..8f,
                            steps = 6,
                            modifier = Modifier.weight(2f),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = {
                            planError = null
                            val ok = runCatching { LocalDate.parse(startDate) }.isSuccess &&
                                runCatching { LocalDate.parse(examDate) }.isSuccess &&
                                LocalDate.parse(examDate).isAfter(LocalDate.parse(startDate))
                            if (!ok) {
                                planError = "Pick a valid start date before the exam date (YYYY-MM-DD)."
                            } else {
                                app.plan = generateStudyPlan(examDate, dailyHours, app.attempts, app.mistakes, startDate)
                                app.store.plan = app.plan
                                app.refresh()
                            }
                        }, modifier = Modifier.weight(1f)) {
                            MaterialIcon(Icons.byName("auto_awesome") ?: 0, sizeSp = 18)
                            Spacer(Modifier.width(6.dp))
                            Text("Generate Plan")
                        }
                        OutlinedButton(
                            onClick = {
                                if (app.settings.aiApiKey.isBlank()) {
                                    aiMessage = "Add your AI key in Settings first."
                                    return@OutlinedButton
                                }
                                aiLoading = true; aiMessage = null
                                scope.launch {
                                    aiMessage = try {
                                        val days = runCatching {
                                            ChronoUnit.DAYS.between(LocalDate.parse(startDate), LocalDate.parse(examDate))
                                        }.getOrDefault(30)
                                        val prompt = "Create a GAT Quantitative study plan. Today is ${LocalDate.now()}. " +
                                            "Plan runs from $startDate to $examDate — exactly $days days; do NOT assume any other year. " +
                                            "Daily hours: $dailyHours. Student has completed ${app.attempts.size} tests, " +
                                            "overall accuracy ${overallAccuracy(app)}%, ${app.mistakes.size} unique mistakes. " +
                                            "Reply with a short motivational plan summary and 3 priority focus areas."
                                        callAi(app.settings, prompt).take(600)
                                    } catch (e: Exception) { "AI error: ${e.message}" }
                                    aiLoading = false
                                }
                            },
                            enabled = !aiLoading,
                            modifier = Modifier.weight(1f),
                        ) {
                            if (aiLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                            else MaterialIcon(Icons.byName("rocket_launch") ?: 0, sizeSp = 18)
                            Spacer(Modifier.width(6.dp))
                            Text("AI Plan")
                        }
                    }
                    aiMessage?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    planError?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }

        val plan = app.plan
        if (plan == null) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Text("No plan yet. Set your dates and tap Generate Plan.",
                        Modifier.padding(20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        } else {
            // Missed Parts — incomplete tasks scheduled before today.
            val missed = plan.tasks
                .filter { !it.completed && it.dateISO.take(10) < today.toString() }
                .sortedBy { it.dateISO }
            if (missed.isNotEmpty()) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                MaterialIcon(Icons.byName("event_busy") ?: 0, sizeSp = 20,
                                    tint = MaterialTheme.colorScheme.onErrorContainer)
                                Spacer(Modifier.width(8.dp))
                                Text("Missed Parts (${missed.size})",
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onErrorContainer,
                                    modifier = Modifier.weight(1f))
                                Text("Do these first",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onErrorContainer)
                            }
                            Spacer(Modifier.height(6.dp))
                            missed.forEach { PlanTaskCard(app, it) }
                        }
                    }
                }
            }

            val daysLeft = runCatching {
                ChronoUnit.DAYS.between(today, LocalDate.parse(plan.examDate))
            }.getOrDefault(0)
            item {
                Text("$daysLeft days until exam · ${plan.tasks.size} tasks",
                    style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
            }
            val grouped = plan.tasks.groupBy { it.dayIndex }.toSortedMap()
            // Default-open: the day containing today (fallback: first incomplete future day).
            val defaultOpen = grouped.entries.firstOrNull { (_, ts) ->
                ts.any { it.dateISO.take(10) == today.toString() }
            }?.key ?: grouped.entries.firstOrNull { (_, ts) ->
                ts.any { !it.completed && it.dateISO.take(10) >= today.toString() }
            }?.key ?: grouped.keys.firstOrNull()
            item(key = "plan-init") {
                LaunchedEffect(plan.tasks.size, defaultOpen) { openDay = defaultOpen }
            }
            grouped.forEach { (day, tasks) ->
                val dayDate = runCatching {
                    LocalDate.parse(tasks.first().dateISO.ifBlank { today.plusDays((day - 1).toLong()).toString() })
                }.getOrDefault(today.plusDays((day - 1).toLong()))
                val isToday = dayDate == today
                val isTomorrow = dayDate == today.plusDays(1)
                val isPast = dayDate.isBefore(today)
                val open = openDay == day
                item(key = "day-$day") {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.fillMaxWidth()
                            .clickable { openDay = if (open) null else day },
                    ) {
                        Column {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                MaterialIcon(
                                    if (open) Icons.KeyboardArrowUp else Icons.KeyboardArrowDown,
                                    sizeSp = 20,
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    when {
                                        isToday -> "Today"
                                        isTomorrow -> "Tomorrow"
                                        else -> dayDate.format(DateTimeFormatter.ofPattern("EEE, MMM d"))
                                    },
                                    fontWeight = FontWeight.Bold,
                                    color = if (isToday) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.onSurface,
                                    style = MaterialTheme.typography.titleSmall,
                                    modifier = Modifier.weight(1f),
                                )
                                if (isPast && tasks.any { !it.completed }) {
                                    Text("${tasks.count { !it.completed }} missed",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.error)
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text("${tasks.count { it.completed }}/${tasks.size} done",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            AnimatedVisibility(
                                visible = open,
                                enter = expandVertically(),
                                exit = shrinkVertically(),
                            ) {
                                Column(
                                    Modifier.padding(start = 14.dp, end = 14.dp, bottom = 12.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    tasks.forEach { PlanTaskCard(app, it) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun PlanTaskCard(app: GatAppState, t: StudyTask) {
    fun toggleTask() {
        if (app.plan != null) {
            val tasks = app.plan!!.tasks.map {
                if (it.id == t.id) it.copy(completed = !it.completed) else it
            }
            app.plan = app.plan!!.copy(tasks = tasks)
            app.store.plan = app.plan
        }
    }
    val checkScale by animateFloatAsState(
        targetValue = if (t.completed) 1f else 0f,
        animationSpec = spring(stiffness = 600f, dampingRatio = 0.6f),
        label = "checkScale",
    )
    val boxBg by animateColorAsState(
        targetValue = if (t.completed) MaterialTheme.colorScheme.primary
        else MaterialTheme.colorScheme.surfaceContainerHighest,
        label = "boxBg",
    )
    val boxBorder by animateColorAsState(
        targetValue = if (t.completed) MaterialTheme.colorScheme.primary
        else MaterialTheme.colorScheme.outlineVariant,
        label = "boxBorder",
    )
    Card(
        colors = CardDefaults.cardColors(
            containerColor = if (t.completed) MaterialTheme.colorScheme.surfaceContainer
            else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.padding(10.dp).clickable { toggleTask() },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                Modifier.size(24.dp)
                    .clip(RoundedCornerShape(7.dp))
                    .background(boxBg)
                    .border(1.5.dp, boxBorder, RoundedCornerShape(7.dp)),
                contentAlignment = Alignment.Center,
            ) {
                MaterialIcon(
                    Icons.Check, sizeSp = 15,
                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.scale(checkScale),
                )
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(t.title, style = MaterialTheme.typography.bodyMedium,
                    color = if (t.completed) MaterialTheme.colorScheme.onSurfaceVariant
                    else MaterialTheme.colorScheme.onSurface)
                Text("~${t.estimatedMinutes} min · ${t.kind}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Button(
                onClick = {
                    val timed = app.settings.timedMode
                    when (t.kind) {
                        "module" -> app.startQuiz(buildModuleQuiz(t.targetId, timed))
                        "part22" -> app.startQuiz(buildPart22((t.targetId.toIntOrNull() ?: 1) - 1, timed))
                        "mock44" -> app.startQuiz(buildMock44((t.targetId.toIntOrNull() ?: 1) - 1, timed))
                        "lesson" -> {
                            val parts = t.targetId.split(":")
                            if (parts.size == 2) app.startQuiz(buildLessonQuiz(parts[0], parts[1], timed))
                        }
                        "mistakes" -> {
                            val ids = app.mistakes.values.map { it.questionId }
                            if (ids.isNotEmpty()) app.startQuiz(buildMistakeQuiz(ids, timed, false))
                        }
                        "flashcards" -> app.screen = Screen.Flashcards
                    }
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                ),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
            ) {
                MaterialIcon(Icons.PlayArrow, sizeSp = 15)
                Spacer(Modifier.width(4.dp))
                Text("Start", style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

/** Compact "what do I do today" card shown on the Practice home screen. */
@Composable
fun TodayTasksCard(app: GatAppState) {
    val plan = app.plan
    if (plan == null) {
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
            Row(
                Modifier.fillMaxWidth().padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MaterialIcon(Icons.byName("event_note") ?: 0, sizeSp = 22,
                    tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("No study plan yet", fontWeight = FontWeight.SemiBold)
                    Text("Generate one to see today's tasks",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                TextButton(onClick = { app.screen = Screen.Plan }) { Text("Plan") }
            }
        }
        return
    }
    val today = LocalDate.now().toString()
    val todayTasks = plan.tasks.filter { it.dateISO.take(10) == today }
    val missed = plan.tasks.filter { !it.completed && it.dateISO.take(10) < today }
    val due = plan.tasks.filter { !it.completed && it.dateISO.take(10) <= today }
    val doneToday = todayTasks.count { it.completed }
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                MaterialIcon(Icons.byName("today") ?: 0, sizeSp = 22,
                    tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(10.dp))
                Text("Today's Tasks", fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f))
                if (missed.isNotEmpty()) {
                    Text("${missed.size} missed",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error,
                        fontWeight = FontWeight.Bold)
                    Spacer(Modifier.width(8.dp))
                }
                Text("$doneToday/${todayTasks.size}",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(8.dp))
            if (due.isEmpty()) {
                Text(
                    if (todayTasks.isEmpty()) "Nothing scheduled today — check the Study Plan."
                    else "All caught up for today. Nice work.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                due.take(4).forEach { PlanTaskCard(app, it) }
                if (due.size > 4) {
                    TextButton(onClick = { app.screen = Screen.Plan }) {
                        Text("…and ${due.size - 4} more in Study Plan")
                    }
                }
            }
        }
    }
}

private fun overallAccuracy(app: GatAppState): Int {
    val q = app.attempts.sumOf { it.totalQuestions }
    if (q == 0) return 0
    return Math.round(app.attempts.sumOf { it.correctCount } * 100f / q)
}
