package com.anonyoumss.gatver.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.quiz.buildDiagnosticQuiz
import kotlin.math.ceil

/** Diagnostic tests: 5 questions per lesson — full coverage, per chapter, or per lesson. */
@Composable
fun DiagnosticScreen(app: GatAppState) {
    val totalQuestions = Bank.allQuestions.size
    val totalLessons = Bank.modules.sumOf { it.lessons.size }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Diagnostic Test", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                Text(
                    "5 questions per lesson so every topic is tested fairly. Run the full test once, or target a single chapter or lesson.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(
                    Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AssistChip(onClick = {}, label = { Text("Full Coverage") })
                    Text("All Chapters", fontWeight = FontWeight.SemiBold)
                    Text(
                        "${ceil(totalQuestions / 5.0).toInt()}+ questions across every lesson in the bank.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Button(onClick = { app.startQuiz(buildDiagnosticQuiz("all", 5)) }) {
                        MaterialIcon(Icons.PlayArrow, sizeSp = 16)
                        Spacer(Modifier.width(6.dp))
                        Text("Start Full Diagnostic")
                    }
                }
            }
        }

        items(Bank.modules) { m ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                Column(
                    Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Chapter ${m.number}", style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                            Text(m.title, fontWeight = FontWeight.SemiBold)
                            Text(
                                "${m.lessons.size} lessons · ${m.questions.size} questions",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Button(onClick = { app.startQuiz(buildDiagnosticQuiz(m.id, 5)) }) {
                            MaterialIcon(Icons.byName("quiz") ?: 0, sizeSp = 16)
                            Spacer(Modifier.width(4.dp))
                            Text("Diagnostic")
                        }
                    }
                    m.lessons.forEach { l ->
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .clip(androidx.compose.foundation.shape.RoundedCornerShape(10.dp))
                                .clickable { app.startQuiz(buildDiagnosticQuiz("${m.id}:${l.id}", 5)) }
                                .padding(vertical = 8.dp, horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            MaterialIcon(Icons.byName("school") ?: 0, sizeSp = 18,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.width(10.dp))
                            Text(l.title, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                            Text("${l.count}Q", style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }

        item {
            Text(
                "Tip: after a diagnostic, use Mistakes and Flashcards tabs — FSRS schedules what to review next.",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
