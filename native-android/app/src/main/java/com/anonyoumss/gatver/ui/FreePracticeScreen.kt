package com.anonyoumss.gatver.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.data.*

private val DIFF_RANK = mapOf("hard" to 0, "medium" to 1, "easy" to 2)

@Composable
fun FreePracticeScreen(app: GatAppState) {
    val allQs = remember { Bank.allQuestions }
    var showFilters by remember { mutableStateOf(false) }
    var statusFilter by remember { mutableStateOf("all") }
    var diffFilter by remember { mutableStateOf("all") }
    var topicFilter by remember { mutableStateOf("all") }
    var currentIdx by remember { mutableIntStateOf(0) }
    val draftPicks = remember { mutableStateMapOf<String, String>() }
    val submitted = remember { mutableStateMapOf<String, String>() }
    val skipped = remember { mutableStateMapOf<String, Boolean>() }

    fun statusOf(q: Question): String {
        val sub = submitted[q.id]
        if (sub != null) return if (sub.equals(q.correctLabel, true)) "correct" else "wrong"
        if (app.mistakes.containsKey(q.id) || q.initialStatus == "wrong") return "wrong"
        if (q.initialStatus == "correct") return "correct"
        return "unsolved"
    }

    val filtered = remember(statusFilter, diffFilter, topicFilter, submitted.size, app.mistakes.size) {
        allQs.filter { q ->
            (statusFilter == "all" || statusOf(q) == statusFilter) &&
                (diffFilter == "all" || (q.difficulty ?: "medium").lowercase() == diffFilter) &&
                (topicFilter == "all" || (q.topic ?: "").lowercase() == topicFilter)
        }.sortedWith(compareBy({ DIFF_RANK[(it.difficulty ?: "medium").lowercase()] ?: 1 }, { it.id }))
    }

    val safeIdx = if (filtered.isEmpty()) 0 else currentIdx.coerceIn(0, filtered.lastIndex)
    val q = filtered.getOrNull(safeIdx)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("Free Practice", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text(
                    "Q ${if (filtered.isEmpty()) 0 else safeIdx + 1} / ${filtered.size} · Hardest → Easiest",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            FilledTonalButton(
                onClick = { showFilters = !showFilters },
                shape = RoundedCornerShape(999.dp),
            ) {
                Text(if (showFilters) "Hide Filters" else "Filters")
            }
        }

        if (showFilters) {
            Card(shape = RoundedCornerShape(20.dp)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("all" to "All", "wrong" to "Mistakes", "unsolved" to "Unsolved", "correct" to "Solved").forEach { (k, lbl) ->
                            FilterChip(
                                selected = statusFilter == k,
                                onClick = { statusFilter = k; currentIdx = 0 },
                                label = { Text(lbl) },
                            )
                        }
                    }
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("all" to "All Diff", "hard" to "Hard", "medium" to "Medium", "easy" to "Easy").forEach { (k, lbl) ->
                            FilterChip(
                                selected = diffFilter == k,
                                onClick = { diffFilter = k; currentIdx = 0 },
                                label = { Text(lbl) },
                            )
                        }
                    }
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(
                            "all" to "All Topics",
                            "foundations" to "Arithmetic",
                            "algebra" to "Algebra",
                            "geometry" to "Geometry",
                            "data_analysis" to "Data",
                            "logic" to "Logic",
                        ).forEach { (k, lbl) ->
                            FilterChip(
                                selected = topicFilter == k,
                                onClick = { topicFilter = k; currentIdx = 0 },
                                label = { Text(lbl) },
                            )
                        }
                    }
                }
            }
        }

        if (q == null) {
            Text("No questions match the selected filters.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else {
            val diff = (q.difficulty ?: "medium").lowercase()
            val sub = submitted[q.id]
            val answered = sub != null
            val isCorrect = answered && sub.equals(q.correctLabel, true)
            val haloColor = when (diff) {
                "hard" -> Color(0xFFEF4444)
                "easy" -> Color(0xFF22C55E)
                else -> Color(0xFFF59E0B)
            }
            val borderColor = if (answered) (if (isCorrect) Color(0xFF16A34A) else Color(0xFFDC2626)) else haloColor.copy(alpha = 0.65f)
            val bgColor = if (answered) borderColor.copy(alpha = 0.08f) else MaterialTheme.colorScheme.surface

            Surface(
                shape = RoundedCornerShape(24.dp),
                color = bgColor,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(2.dp, borderColor, RoundedCornerShape(24.dp)),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(q.id, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(diff.uppercase(), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = haloColor)
                    }

                    if (q.type == QuestionType.comparison && !q.comparisonValue1.isNullOrBlank() && !q.comparisonValue2.isNullOrBlank()) {
                        if (!q.comparisonStem.isNullOrBlank()) {
                            MathText(q.comparisonStem!!, style = MaterialTheme.typography.bodyLarge)
                        }
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(12.dp)),
                        ) {
                            Column(Modifier.weight(1f).padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("VALUE 1", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.height(4.dp))
                                MathText(q.comparisonValue1!!, style = MaterialTheme.typography.bodyMedium)
                            }
                            VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                            Column(Modifier.weight(1f).padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("VALUE 2", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.height(4.dp))
                                MathText(q.comparisonValue2!!, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    } else {
                        MathText(q.promptHtml.ifBlank { q.promptText }, style = MaterialTheme.typography.bodyLarge)
                    }

                    q.imageUrl?.let { img ->
                        Card(
                            modifier = Modifier.fillMaxWidth(),
                            colors = CardDefaults.cardColors(containerColor = Color.White),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            QuestionImage(
                                img,
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(max = 260.dp)
                                    .padding(6.dp),
                            )
                        }
                    }

                    q.choices.forEach { c ->
                        val lbl = c.label.lowercase()
                        val selected = (sub ?: draftPicks[q.id]) == lbl
                        val isAns = lbl == q.correctLabel.lowercase()
                        val cBorder = when {
                            answered && isAns -> Color(0xFF16A34A)
                            answered && selected -> Color(0xFFDC2626)
                            selected -> MaterialTheme.colorScheme.primary
                            else -> MaterialTheme.colorScheme.outlineVariant
                        }
                        val cBg = when {
                            answered && isAns -> Color(0xFF22C55E).copy(alpha = 0.16f)
                            answered && selected -> Color(0xFFEF4444).copy(alpha = 0.16f)
                            selected -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f)
                            else -> Color.Transparent
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(16.dp))
                                .background(cBg)
                                .border(1.5.dp, cBorder, RoundedCornerShape(16.dp))
                                .clickable(enabled = !answered) { draftPicks[q.id] = lbl }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text(lbl.uppercase(), fontWeight = FontWeight.ExtraBold)
                            MathText(c.text, style = MaterialTheme.typography.bodyMedium)
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            OutlinedButton(
                                enabled = safeIdx > 0,
                                onClick = { currentIdx = safeIdx - 1 },
                                shape = RoundedCornerShape(999.dp),
                            ) { Text("Prev") }
                            FilledTonalButton(
                                enabled = safeIdx < filtered.lastIndex,
                                onClick = { skipped[q.id] = true; currentIdx = safeIdx + 1 },
                                shape = RoundedCornerShape(999.dp),
                            ) { Text("Skip") }
                        }
                        if (!answered) {
                            Button(
                                enabled = draftPicks[q.id] != null,
                                onClick = {
                                    val pick = draftPicks[q.id] ?: return@Button
                                    submitted[q.id] = pick
                                    skipped.remove(q.id)
                                },
                                shape = RoundedCornerShape(999.dp),
                            ) { Text("Submit") }
                        } else {
                            Button(
                                enabled = safeIdx < filtered.lastIndex,
                                onClick = { currentIdx = safeIdx + 1 },
                                shape = RoundedCornerShape(999.dp),
                            ) { Text("Next") }
                        }
                    }

                    if (answered && !q.explanation.isNullOrBlank()) {
                        Card(shape = RoundedCornerShape(14.dp)) {
                            Column(Modifier.padding(12.dp)) {
                                Text("EXPLANATION", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Spacer(Modifier.height(4.dp))
                                MathText(q.explanation!!, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }

        // Navigator grid below
        Text("All Questions (${filtered.size})", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
        LazyVerticalGrid(
            columns = GridCells.Adaptive(minSize = 44.dp),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 100.dp, max = 240.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            itemsIndexed(filtered, key = { _, item -> item.id }) { idx, item ->
                val st = statusOf(item)
                val isCur = idx == safeIdx
                val cellBg = when {
                    st == "correct" -> Color(0xFF22C55E).copy(alpha = 0.24f)
                    st == "wrong" -> Color(0xFFEF4444).copy(alpha = 0.24f)
                    skipped[item.id] == true -> Color(0xFFF59E0B).copy(alpha = 0.24f)
                    else -> MaterialTheme.colorScheme.surfaceContainerHigh
                }
                Box(
                    modifier = Modifier
                        .height(38.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(cellBg)
                        .border(
                            if (isCur) 2.dp else 1.dp,
                            if (isCur) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                            RoundedCornerShape(10.dp),
                        )
                        .clickable { currentIdx = idx },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("${idx + 1}", fontSize = 12.sp, fontWeight = if (isCur) FontWeight.ExtraBold else FontWeight.Medium)
                }
            }
        }
    }
}
