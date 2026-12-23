package com.anonyoumss.gatver.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.data.*

private data class ReaderSection(val label: String, val types: List<QuestionType>)

private val READER_SECTIONS = listOf(
    ReaderSection("Multiple Choice", listOf(QuestionType.mcq)),
    ReaderSection("Quantitative Comparison", listOf(QuestionType.comparison)),
)

@Composable
private fun ReaderQuestionCard(q: Question) {
    var picked by remember(q.id) { mutableStateOf<String?>(null) }
    var showHint by remember(q.id) { mutableStateOf(false) }
    val answered = picked != null
    val correct = picked == q.correctLabel
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(
            containerColor = if (q.flagged) MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.35f)
            else MaterialTheme.colorScheme.surface,
        ),
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
                Box(
                    Modifier.size(26.dp).clip(RoundedCornerShape(13.dp))
                        .background(MaterialTheme.colorScheme.primary),
                    contentAlignment = Alignment.Center,
                ) { Text("${q.number}", color = MaterialTheme.colorScheme.onPrimary,
                    fontWeight = FontWeight.Bold, fontSize = 11.sp) }
                Column(Modifier.weight(1f)) {
                    MathText(
                        q.promptText.ifBlank { q.promptHtml },
                        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                    )
                    q.imageUrl?.let { url ->
                        QuestionImage(url, Modifier.fillMaxWidth().padding(top = 4.dp))
                    }
                    if (q.flagged) Text("⚑ CHECK", color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                }
            }

            q.choices.forEach { c ->
                val isPicked = picked == c.label
                val isCorrect = c.label == q.correctLabel
                val bg = when {
                    !answered -> MaterialTheme.colorScheme.surfaceContainerHigh
                    isCorrect -> MaterialTheme.colorScheme.primaryContainer
                    isPicked -> MaterialTheme.colorScheme.errorContainer
                    else -> MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.5f)
                }
                Row(
                    Modifier.fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(bg)
                        .border(
                            width = if (answered && (isCorrect || isPicked)) 1.5.dp else 1.dp,
                            color = when {
                                answered && isCorrect -> MaterialTheme.colorScheme.primary
                                answered && isPicked -> MaterialTheme.colorScheme.error
                                else -> MaterialTheme.colorScheme.outlineVariant
                            },
                            shape = RoundedCornerShape(10.dp),
                        )
                        .clickable(enabled = !answered) { picked = c.label }
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("${c.label})", fontWeight = FontWeight.Bold, modifier = Modifier.width(26.dp))
                    MathText(c.text, modifier = Modifier.weight(1f),
                        style = MaterialTheme.typography.bodySmall)
                    if (answered && isCorrect) MaterialIcon(Icons.CheckCircle, sizeSp = 16,
                        tint = MaterialTheme.colorScheme.primary)
                    if (answered && isPicked && !isCorrect) MaterialIcon(Icons.Cancel, sizeSp = 16,
                        tint = MaterialTheme.colorScheme.error)
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                if (!answered && !q.explanation.isNullOrBlank()) {
                    TextButton(onClick = { showHint = !showHint }, contentPadding = PaddingValues(0.dp)) {
                        MaterialIcon(Icons.Lightbulb, sizeSp = 14)
                        Spacer(Modifier.width(4.dp))
                        Text(if (showHint) "Hide explanation" else "Explanation", style = MaterialTheme.typography.labelSmall)
                    }
                }
                if (answered) {
                    Text(
                        if (correct) "Correct" else "Wrong — answer is ${q.correctLabel}",
                        color = if (correct) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                        fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium,
                    )
                }
            }
            if (answered || showHint) {
                q.explanation?.takeIf { it.isNotBlank() }?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

/** Interactive question reader — browse chapters, tap answers, check explanations. */
@Composable
fun ReaderScreen(app: GatAppState) {
    var moduleId by remember { mutableStateOf(Bank.modules.first().id) }
    val mod = Bank.moduleById(moduleId) ?: Bank.modules.first()
    var showKey by remember(moduleId) { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column {
                Text("Interactive Reader", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("Tap an answer to check it · Explanation shows the worked solution",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }

        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Bank.modules.forEach { m ->
                    FilterChip(
                        selected = m.id == moduleId,
                        onClick = { moduleId = m.id; showKey = false },
                        label = { Text("${m.number}. ${m.nickname ?: m.title}", maxLines = 1) },
                    )
                }
            }
        }

        item {
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        AssistChip(onClick = {}, label = { Text("Chapter ${mod.number}") })
                        mod.score?.let { AssistChip(onClick = {}, label = { Text("Score $it") }) }
                        if (mod.flaggedCount > 0) AssistChip(onClick = {}, label = { Text("⚑ ${mod.flaggedCount}") })
                    }
                    mod.nickname?.let {
                        Text(it, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                    }
                    Text(mod.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    mod.memoryStory?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }

        READER_SECTIONS.forEach { sec ->
            val qs = mod.questions.filter { it.type in sec.types }
            if (qs.isEmpty()) return@forEach
            item(key = "sec-${sec.label}") {
                Surface(
                    color = MaterialTheme.colorScheme.primary,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(sec.label, color = MaterialTheme.colorScheme.onPrimary,
                            fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelLarge)
                        Text("Q${qs.first().number}–${qs.last().number}",
                            color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                            style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
            items(qs, key = { it.id }) { q -> ReaderQuestionCard(q) }
            item(key = "key-${sec.label}") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(onClick = { showKey = !showKey }, contentPadding = PaddingValues(0.dp)) {
                        MaterialIcon(if (showKey) Icons.VisibilityOff else Icons.Visibility, sizeSp = 16)
                        Spacer(Modifier.width(4.dp))
                        Text(if (showKey) "Hide answer key" else "Show answer key")
                    }
                    if (showKey) {
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)) {
                            Row(Modifier.horizontalScroll(rememberScrollState()).padding(10.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                qs.forEach { q ->
                                    AssistChip(onClick = {}, label = {
                                        Text("${q.number}: ${q.correctLabel}${if (q.flagged) " ⚑" else ""}")
                                    })
                                }
                            }
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}
