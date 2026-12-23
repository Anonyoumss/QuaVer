package com.anonyoumss.gatver.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.quiz.buildRetakeSession
import com.anonyoumss.gatver.stats.formatDuration
import kotlinx.serialization.json.Json
import java.time.Instant

@Composable
fun HistoryScreen(app: GatAppState) {
    val context = LocalContext.current
    var expandedId by remember { mutableStateOf<String?>(null) }
    var kindFilter by remember { mutableStateOf<QuizModeKind?>(null) }

    val filtered = remember(app.attempts, kindFilter) {
        if (kindFilter == null) app.attempts else app.attempts.filter { it.kind == kindFilter }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Test History", style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                IconButton(onClick = { exportBackup(context, app) }) {
                    MaterialIcon(Icons.byName("download") ?: 0)
                }
            }
            Row(
                Modifier.horizontalScroll(androidx.compose.foundation.rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(selected = kindFilter == null, onClick = { kindFilter = null }, label = { Text("All") })
                QuizModeKind.entries.forEach { k ->
                    FilterChip(selected = kindFilter == k, onClick = { kindFilter = k },
                        label = { Text(when (k) {
                            QuizModeKind.module -> "Modules"; QuizModeKind.module_type -> "Sections"
                            QuizModeKind.part22 -> "Sections"; QuizModeKind.mock44 -> "Mocks"
                            QuizModeKind.mistakes -> "Mistakes"; QuizModeKind.review -> "Night Review"
                            QuizModeKind.diagnostic -> "Diagnostic"; QuizModeKind.lesson -> "Lessons"
                        }) })
                }
            }
            }
        }

        if (filtered.isEmpty()) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                    Text("No tests yet. Finish a quiz and it will show up here.",
                        Modifier.padding(20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        items(filtered, key = { it.id }) { att ->
            val expanded = expandedId == att.id
            Card(
                modifier = Modifier.fillMaxWidth().clickable { expandedId = if (expanded) null else att.id },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Column(Modifier.padding(14.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(att.title, fontWeight = FontWeight.SemiBold, maxLines = 1,
                                overflow = TextOverflow.Ellipsis)
                            Text(
                                "${att.correctCount}/${att.totalQuestions} correct · ${formatDuration(att.durationSeconds)} · ${att.completedAt.take(10)}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Text("${att.accuracy}%", fontWeight = FontWeight.Bold,
                            color = if (att.accuracy >= 70) MaterialTheme.colorScheme.primary
                            else MaterialTheme.colorScheme.error)
                    }
                    if (expanded) {
                        Spacer(Modifier.height(10.dp))
                        // per-question review
                        att.answers.entries.take(20).forEach { (qid, chosen) ->
                            val q = Bank.questionsById[qid]
                            if (q != null) {
                                val ok = chosen == q.correctLabel
                                Row(Modifier.padding(vertical = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically) {
                                    MaterialIcon(
                                        if (ok) Icons.byName("check_circle") ?: 0 else Icons.byName("close") ?: 0,
                                        sizeSp = 16,
                                        tint = if (ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    androidx.compose.material3.Text(
                                        q.promptText.take(80),
                                        style = MaterialTheme.typography.bodySmall,
                                        maxLines = 1, overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text("${chosen}→${q.correctLabel}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                        if (att.answers.size > 20) {
                            Text("…and ${att.answers.size - 20} more",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Spacer(Modifier.height(8.dp))
                        OutlinedButton(onClick = {
                            app.startQuiz(buildRetakeSession(att, app.settings.timedMode))
                        }) { Text("Retake This Test") }
                    }
                }
            }
        }
    }
}

// exportBackup moved to Backup.kt (shared with Settings sync)
