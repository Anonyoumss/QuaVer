package com.anonyoumss.gatver.ui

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
import androidx.compose.ui.unit.dp
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.quiz.buildMock44

/** Full 44-question Quantitative mock exams. */
@Composable
fun MocksScreen(app: GatAppState) {
    val timed = app.settings.timedMode
    val scores = remember(app.attempts) {
        app.attempts.filter { it.kind == QuizModeKind.mock44 && it.mockIndex != null }
            .groupBy { it.mockIndex!! }
            .mapValues { (_, list) ->
                Pair(list.first().accuracy, list.maxOf { it.accuracy })
            }
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column {
                Text("Full Mock Exams",
                    style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("44 questions across all chapters · closest to the real GAT",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        items(8) { i ->
            Card(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                    .clickable { app.startQuiz(buildMock44(i, timed)) },
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    MaterialIcon(Icons.byName("rocket_launch") ?: 0,
                        tint = MaterialTheme.colorScheme.tertiary, sizeSp = 26)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("Mock Exam ${i + 1}", fontWeight = FontWeight.SemiBold)
                        val sc = scores[i + 1]
                        Text(
                            buildString {
                                append("44 questions · ${if (timed) "50 min" else "Untimed"}")
                                if (sc != null) append(" · Best ${sc.second}% · Last ${sc.first}%")
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    MaterialIcon(Icons.byName("play_arrow") ?: 0,
                        tint = MaterialTheme.colorScheme.primary, sizeSp = 20)
                }
            }
        }
    }
}
