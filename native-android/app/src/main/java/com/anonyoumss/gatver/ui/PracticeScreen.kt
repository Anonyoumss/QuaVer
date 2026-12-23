package com.anonyoumss.gatver.ui

import androidx.compose.foundation.background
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.quiz.buildReviewQuiz
import com.anonyoumss.gatver.stats.*

@Composable
fun PracticeScreen(app: GatAppState) {
    var showStreakInfo by remember { mutableStateOf(false) }
    val stats = remember(app.attempts, app.mistakes) {
        computeModuleStats(app.attempts, app.mistakes)
    }
    val statById = stats.associateBy { it.moduleId }
    val mastered = stats.count { it.status == ModuleStatus.mastered }
    val needWork = stats.count { it.status == ModuleStatus.needs_review || it.status == ModuleStatus.retake }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("QuaVer", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                    Text(
                        "${Bank.allQuestions.size} questions · ${Bank.modules.size} modules",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                app.profile?.let { p ->
                    if (p.streakDays > 0) {
                        AssistChip(
                            onClick = { showStreakInfo = true },
                            label = { Text("${p.streakDays} day streak") },
                            leadingIcon = { MaterialIcon(Icons.byName("local_fire_department") ?: 0, sizeSp = 18, tint = MaterialTheme.colorScheme.primary) },
                        )
                    }
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text("$mastered", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                        Text("mastered", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Column(Modifier.weight(1f)) {
                        Text("${stats.size}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Text("modules", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Column(Modifier.weight(1f)) {
                        Text("$needWork", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold,
                            color = if (needWork > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                        Text("need work", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        item { TodayTasksCard(app) }

        item {
            Card(
                modifier = Modifier.fillMaxWidth().clickable {
                    app.startQuiz(buildReviewQuiz(app.attempts, app.mistakes, app.settings.timedMode))
                },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
            ) {
                Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                    MaterialIcon(Icons.Bedtime, sizeSp = 26, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Test Night Review", fontWeight = FontWeight.Bold)
                        Text("24 questions weighted to your weakest and least-practiced items",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    MaterialIcon(Icons.PlayArrow, sizeSp = 18, tint = MaterialTheme.colorScheme.primary)
                }
            }
        }

        if (app.pausedQuizzes.isNotEmpty()) {
            item {
                Text("Paused Tests (${app.pausedQuizzes.size})",
                    style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(top = 8.dp))
            }
            items(app.pausedQuizzes) { p ->
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.tertiaryContainer)) {
                    Column(Modifier.fillMaxWidth().padding(14.dp)) {
                        Text(p.session.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text("${p.session.questions.size} questions · saved ${p.pausedAt.take(10)}",
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onTertiaryContainer)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                            Button(onClick = { app.resumePaused(p) }) { Text("Resume") }
                            OutlinedButton(onClick = {
                                app.store.removePaused(p.session.id); app.refresh()
                            }) { Text("Discard") }
                        }
                    }
                }
            }
        }

        item {
            Text("Modules", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 8.dp))
        }

        items(Bank.modules) { mod ->
            val st = statById[mod.id]
            ModuleCard(app, mod, st)
        }
    }

    if (showStreakInfo) {
        val dates = Streak.allActiveDates(app.profile, app.attempts)
        val longest = maxOf(app.profile?.longestStreak ?: 0, Streak.longestStreak(dates))
        val cur = Streak.currentStreak(dates)
        AlertDialog(
            onDismissRequest = { showStreakInfo = false },
            confirmButton = { TextButton(onClick = { showStreakInfo = false }) { Text("Close") } },
            title = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    MaterialIcon(Icons.byName("local_fire_department") ?: 0,
                        tint = MaterialTheme.colorScheme.primary, sizeSp = 24)
                    Spacer(Modifier.width(8.dp))
                    Text("Your Streak")
                }
            },
            text = {
                Column {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        StreakStat("Current", "$cur d", Modifier.weight(1f))
                        StreakStat("Longest", "$longest d", Modifier.weight(1f))
                        StreakStat("Active days", "${dates.size}", Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(14.dp))
                    Text("LAST 30 DAYS", style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(8.dp))
                    val today = java.time.LocalDate.now()
                    Column {
                        (4 downTo 0).forEach { week ->
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                (0 until 7).forEach { dow ->
                                    val day = today.minusDays(((week * 7) + (6 - dow)).toLong())
                                    val active = day.toString() in dates
                                    Box(
                                        Modifier.size(30.dp).clip(RoundedCornerShape(7.dp))
                                            .background(
                                                if (active) MaterialTheme.colorScheme.primary
                                                else MaterialTheme.colorScheme.surfaceContainerHigh),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (active) MaterialIcon(Icons.byName("check") ?: 0,
                                            sizeSp = 14, tint = MaterialTheme.colorScheme.onPrimary)
                                    }
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Text("Finish any quiz on a day to keep the chain alive.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            },
        )
    }
}

@Composable
private fun ModuleCard(app: GatAppState, mod: GatModule, st: ModuleStat?) {
    val statusColor = when (st?.status) {
        ModuleStatus.mastered -> MaterialTheme.colorScheme.primary
        ModuleStatus.good -> MaterialTheme.colorScheme.tertiary
        ModuleStatus.needs_review -> MaterialTheme.colorScheme.error
        ModuleStatus.retake -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Card(
        modifier = Modifier.fillMaxWidth().clickable { app.screen = Screen.ModuleDetail(mod.id) },
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(40.dp).clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.primaryContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("${mod.number}", fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimaryContainer)
                }
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    mod.nickname?.let {
                        Text(it, style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                    }
                    Text(mod.title, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        buildString {
                            append("${mod.questions.size} questions")
                            st?.let {
                                append(" · ")
                                append(if (it.lastAccuracy != null) "Last ${it.lastAccuracy}%" else "Not started")
                            }
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (st != null && st.status != ModuleStatus.unseen) {
                    AssistChip(
                        onClick = {},
                        label = { Text(statusLabel(st.status), style = MaterialTheme.typography.labelSmall) },
                        colors = AssistChipDefaults.assistChipColors(
                            containerColor = statusColor.copy(alpha = 0.15f),
                            labelColor = statusColor,
                        ),
                    )
                }
                Spacer(Modifier.width(4.dp))
                MaterialIcon(Icons.ChevronRight, tint = MaterialTheme.colorScheme.onSurfaceVariant, sizeSp = 20)
            }
        }
    }

}

@Composable
private fun StreakStat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .padding(vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Text(label, style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
