package com.anonyoumss.gatver.ui

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.plan.autoCheckPlanTasks
import com.anonyoumss.gatver.quiz.*
import com.anonyoumss.gatver.reminder.Reminder

sealed interface Screen {
    data object Practice : Screen
    data object FreePractice : Screen
    data object Sections : Screen
    data object Mocks : Screen
    data object Flashcards : Screen
    data object Diagnostic : Screen
    data object Stats : Screen
    data object History : Screen
    data object Mistakes : Screen
    data object Plan : Screen
    data object Settings : Screen
    data object Reader : Screen
    data class ModuleDetail(val moduleId: String) : Screen
    data class ActiveQuiz(val state: QuizRuntimeState) : Screen
}

/** Mutable runtime state for an in-progress quiz. */
class QuizRuntimeState(
    val session: QuizSession,
    initialAnswers: Map<String, String> = emptyMap(),
    initialFlagged: Map<String, Boolean> = emptyMap(),
    initialIndex: Int = 0,
    initialElapsed: Int = 0,
    val startWallClock: Long = System.currentTimeMillis(),
) {
    var currentIndex by mutableIntStateOf(initialIndex)
    var answers by mutableStateOf(initialAnswers)
    var flagged by mutableStateOf(initialFlagged)
    var elapsedSeconds by mutableIntStateOf(initialElapsed)
    var finished by mutableStateOf(false)
    var paused by mutableStateOf(false)
    /** Lightweight auto-pause: stops the timer without covering the quiz. */
    var autoPaused by mutableStateOf(false)
    var revealed by mutableStateOf(false)
    var resultAttempt by mutableStateOf<QuizAttempt?>(null)
    var hintText by mutableStateOf<String?>(null)
    var hintLoading by mutableStateOf(false)
    var explainText by mutableStateOf<String?>(null)
    var explainLoading by mutableStateOf(false)
}

class GatAppState(val store: Store) {
    var settings by mutableStateOf(store.settings)
    var profile by mutableStateOf(store.profile)
    var attempts by mutableStateOf(store.attempts)
    var mistakes by mutableStateOf(store.mistakes)
    var pausedQuizzes by mutableStateOf(store.pausedQuizzes)
    var plan by mutableStateOf(store.plan)
    var fsrsCards by mutableStateOf(store.fsrsCards)

    var screen by mutableStateOf<Screen>(Screen.Practice)
    var moreSheetOpen by mutableStateOf(false)

    fun saveSettings(s: AppSettings) { settings = s; store.settings = s }
    fun refresh() {
        attempts = store.attempts
        mistakes = store.mistakes
        pausedQuizzes = store.pausedQuizzes
        plan = store.plan
        fsrsCards = store.fsrsCards
        profile = store.profile
        settings = store.settings
    }

    fun updateStreak() {
        val p = profile ?: UserProfile(createdAt = java.time.Instant.now().toString())
        profile = com.anonyoumss.gatver.stats.Streak.recordActiveDay(p)
        store.profile = profile
    }

    fun finishQuiz(qs: QuizRuntimeState, timedOut: Boolean = false) {
        val session = qs.session
        val nowIso = java.time.Instant.now().toString()
        var correct = 0
        for (q in session.questions) {
            val chosen = qs.answers[q.id]
            if (chosen == q.correctLabel) correct++
            else {
                store.recordMistake(q.id, chosen ?: "Unanswered", nowIso)
            }
        }
        val now = java.time.Instant.now()
        val attempt = QuizAttempt(
            id = "att-${System.currentTimeMillis()}",
            sessionId = session.id,
            title = session.title,
            kind = session.kind,
            moduleId = session.moduleId,
            typeFilter = session.typeFilter,
            partIndex = session.partIndex,
            mockIndex = session.mockIndex,
            timed = session.timed,
            startedAt = java.time.Instant.ofEpochMilli(qs.startWallClock).toString(),
            completedAt = now.toString(),
            durationSeconds = qs.elapsedSeconds,
            totalQuestions = session.questions.size,
            correctCount = correct,
            accuracy = if (session.questions.isEmpty()) 0
                else Math.round(correct * 100f / session.questions.size),
            answers = qs.answers,
        )
        store.addAttempt(attempt)
        plan = autoCheckPlanTasks(store.plan, attempt)
        store.plan = plan

        // FSRS: every answered question updates its card.
        val nextCards = fsrsCards.toMutableMap()
        var fsrsChanged = false
        for ((qid, chosen) in qs.answers) {
            val q = Bank.questionsById[qid] ?: continue
            val prev = nextCards[qid]
            val correct = chosen == q.correctLabel
            val grade = com.anonyoumss.gatver.fsrs.gradeFromResult(correct, (prev?.reps ?: 0) > 0)
            val next = com.anonyoumss.gatver.fsrs.reviewCard(prev, grade).copy(id = qid)
            nextCards[qid] = next
            fsrsChanged = true
        }
        if (fsrsChanged) {
            fsrsCards = nextCards
            store.fsrsCards = fsrsCards
        }

        store.removePaused(session.id)
        refresh()
        qs.resultAttempt = attempt
        qs.finished = true
        updateStreak()
    }

    fun pauseQuiz(qs: QuizRuntimeState, saveToLog: Boolean = true) {
        qs.paused = true
        if (saveToLog) {
            store.upsertPaused(PausedQuizState(
                session = qs.session,
                currentIdx = qs.currentIndex,
                answers = qs.answers,
                flagged = qs.flagged,
                elapsedSeconds = qs.elapsedSeconds,
                pausedAt = java.time.Instant.now().toString(),
            ))
            refresh()
        }
    }

    fun resumeQuiz(qs: QuizRuntimeState) { qs.paused = false }

    fun startQuiz(session: QuizSession, paused: PausedQuizState? = null) {
        screen = Screen.ActiveQuiz(QuizRuntimeState(
            session = session,
            initialAnswers = paused?.answers ?: emptyMap(),
            initialFlagged = paused?.flagged ?: emptyMap(),
            initialIndex = paused?.currentIdx ?: 0,
            initialElapsed = paused?.elapsedSeconds ?: 0,
        ))
    }

    fun exitQuiz(qs: QuizRuntimeState, discard: Boolean) {
        if (discard) {
            store.removePaused(qs.session.id)
            refresh()
        } else {
            pauseQuiz(qs)
        }
        screen = Screen.Practice
    }

    fun resumePaused(p: PausedQuizState) {
        store.removePaused(p.session.id)
        refresh()
        startQuiz(p.session, p)
    }
}

@Composable
fun AppRoot(store: Store) {
    val app = remember { GatAppState(store) }
    val settings = app.settings
    val context = LocalContext.current

    // Keep the daily reminder scheduled in sync with the setting.
    LaunchedEffect(settings.remindersEnabled) {
        if (settings.remindersEnabled) Reminder.schedule(context) else Reminder.cancel(context)
    }

    // System back: close sheet → exit quiz (saving progress) → return to Practice.
    BackHandler(enabled = app.moreSheetOpen || app.screen != Screen.Practice) {
        when {
            app.moreSheetOpen -> app.moreSheetOpen = false
            app.screen is Screen.ActiveQuiz -> {
                val qs = (app.screen as Screen.ActiveQuiz).state
                app.pauseQuiz(qs)
                app.screen = Screen.Practice
            }
            else -> app.screen = Screen.Practice
        }
    }

    GatTheme(palette = settings.palette, themeMode = settings.theme) {
        Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Box(Modifier.fillMaxSize()) {
            Scaffold(
                bottomBar = {
                    if (app.screen !is Screen.ActiveQuiz) FloatingNav(app)
                }
            ) { padding ->
                Box(Modifier.padding(padding).fillMaxSize()) {
                    when (val s = app.screen) {
                        Screen.Practice -> PracticeScreen(app)
                        Screen.FreePractice -> FreePracticeScreen(app)
                        Screen.Sections -> SectionsScreen(app)
                        Screen.Mocks -> MocksScreen(app)
                        Screen.Flashcards -> FlashcardsScreen(app)
                        Screen.Diagnostic -> DiagnosticScreen(app)
                        Screen.Stats -> StatsScreen(app)
                        Screen.History -> HistoryScreen(app)
                        Screen.Mistakes -> MistakesScreen(app)
                        Screen.Plan -> PlanScreen(app)
                        Screen.Settings -> SettingsScreen(app)
                        Screen.Reader -> ReaderScreen(app)
                        is Screen.ModuleDetail -> ModuleDetailScreen(app, s.moduleId)
                        is Screen.ActiveQuiz -> QuizScreen(app, s.state)
                    }
                }
            }
            if (app.moreSheetOpen && app.screen !is Screen.ActiveQuiz) {
                MoreSheet(app)
            }
            }
        }
    }
}

private data class NavDest(val screen: Screen, val icon: String, val label: String)

private val PRIMARY_DESTS = listOf(
    NavDest(Screen.Practice, "menu_book", "Practice"),
    NavDest(Screen.FreePractice, "tune", "Free"),
    NavDest(Screen.Mistakes, "error", "Mistakes"),
    NavDest(Screen.Flashcards, "style", "Cards"),
    NavDest(Screen.Settings, "settings", "Settings"),
)

private val MORE_DESTS = listOf(
    NavDest(Screen.Sections, "list", "Sections"),
    NavDest(Screen.Mocks, "sports_score", "Mocks"),
    NavDest(Screen.Diagnostic, "biotech", "Diagnostic"),
    NavDest(Screen.Plan, "checklist", "Plan"),
    NavDest(Screen.Stats, "bar_chart", "Statistics"),
    NavDest(Screen.History, "history_edu", "Test History"),
    NavDest(Screen.Reader, "article", "Reader"),
)

/**
 * Tomato-style floating pill nav: a detached rounded bar where the active
 * destination morphs into a filled chip that reveals its label.
 */
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun FloatingNav(app: GatAppState) {
    val sheetOpen = app.moreSheetOpen
    val moreActive = MORE_DESTS.any { app.screen == it.screen }

    Box(
        Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Surface(
            shape = RoundedCornerShape(34.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            tonalElevation = 2.dp,
            shadowElevation = 10.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(6.dp)
                    .height(52.dp),
                horizontalArrangement = Arrangement.SpaceEvenly,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                PRIMARY_DESTS.forEach { dest ->
                    NavPill(
                        icon = dest.icon,
                        label = dest.label,
                        selected = app.screen == dest.screen,
                    ) { app.screen = dest.screen }
                }
                // More
                val selected = moreActive || sheetOpen
                Row(
                    Modifier
                        .clip(RoundedCornerShape(26.dp))
                        .background(
                            if (selected) MaterialTheme.colorScheme.secondaryContainer
                            else Color.Transparent
                        )
                        .clickable { app.moreSheetOpen = true }
                        .height(48.dp)
                        .padding(horizontal = if (selected) 12.dp else 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MaterialIcon(
                        Icons.byName(if (selected) "menu_open" else "menu") ?: 0,
                        sizeSp = 22,
                        tint = if (selected) MaterialTheme.colorScheme.onSecondaryContainer
                        else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    AnimatedVisibility(
                        visible = selected,
                        enter = expandHorizontally(),
                        exit = shrinkHorizontally(),
                    ) {
                        Text(
                            "More",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                            maxLines = 1,
                            softWrap = false,
                            modifier = Modifier.padding(start = 6.dp),
                        )
                    }
                }
            }
        }
    }

}

/** Full-screen scrim + bottom sheet — rendered as an overlay above the nav bar. */
@Composable
private fun MoreSheet(app: GatAppState) {
    // Lightweight custom sheet — ModalBottomSheet caused frame drops on open.
    Box(Modifier.fillMaxSize()) {
        // scrim
        val scrimAlpha by androidx.compose.animation.core.animateFloatAsState(
            0.45f,
            animationSpec = androidx.compose.animation.core.tween(220),
            label = "scrim",
        )
        Box(
            Modifier.fillMaxSize().background(Color.Black.copy(alpha = scrimAlpha))
                .clickable { app.moreSheetOpen = false },
        )
        // sheet card slides up
        val offsetY = remember { androidx.compose.animation.core.Animatable(1f) }
        LaunchedEffect(Unit) {
            offsetY.animateTo(0f, androidx.compose.animation.core.spring(dampingRatio = 0.85f, stiffness = 400f))
        }
        Surface(
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            tonalElevation = 3.dp,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .heightIn(max = 420.dp)
                .graphicsLayer { translationY = size.height * offsetY.value },
        ) {
        Column(Modifier.padding(horizontal = 20.dp).navigationBarsPadding()) {
            Text(
                "More",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 8.dp),
            )
            MORE_DESTS.forEach { dest ->
                val selected = app.screen == dest.screen
                ListItem(
                    headlineContent = {
                        Text(dest.label, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal)
                    },
                    leadingContent = {
                        MaterialIcon(
                            Icons.byName(dest.icon) ?: 0,
                            tint = if (selected) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    },
                    trailingContent = {
                        if (selected) MaterialIcon(Icons.byName("check") ?: 0,
                            tint = MaterialTheme.colorScheme.primary, sizeSp = 20)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(
                            if (selected) MaterialTheme.colorScheme.secondaryContainer
                            else Color.Transparent
                        )
                        .clickable { app.moreSheetOpen = false; app.screen = dest.screen },
                )
            }
            HorizontalDivider(Modifier.padding(vertical = 8.dp))
            // quick timed/untimed toggle
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                MaterialIcon(Icons.byName("timer") ?: 0, sizeSp = 20,
                    tint = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text("Timed mode", fontWeight = FontWeight.Medium)
                    Text("1 min per question", style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(
                    checked = app.settings.timedMode,
                    onCheckedChange = { app.saveSettings(app.settings.copy(timedMode = it)) },
                )
            }
            Spacer(Modifier.height(16.dp))
        }
        }
    }
}

@Composable
private fun NavPill(icon: String, label: String, selected: Boolean, onClick: () -> Unit) {
    val tint = if (selected) MaterialTheme.colorScheme.onSecondaryContainer
    else MaterialTheme.colorScheme.onSurfaceVariant
    Row(
        Modifier
            .clip(RoundedCornerShape(26.dp))
            .background(
                if (selected) MaterialTheme.colorScheme.secondaryContainer
                else Color.Transparent
            )
            .clickable(onClick = onClick)
            .height(48.dp)
            .padding(horizontal = if (selected) 12.dp else 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        MaterialIcon(Icons.byName(icon) ?: 0, sizeSp = 22, tint = tint)
        AnimatedVisibility(
            visible = selected,
            enter = expandHorizontally(),
            exit = shrinkHorizontally(),
        ) {
            Text(
                label,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = tint,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Clip,
                modifier = Modifier.padding(start = 6.dp),
            )
        }
    }
}
