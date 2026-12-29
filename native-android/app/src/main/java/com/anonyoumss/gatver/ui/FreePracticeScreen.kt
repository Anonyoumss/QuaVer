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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.data.*
import java.time.Instant

private val FP_DIFF_RANK = mapOf("hard" to 0, "medium" to 1, "easy" to 2)
private val FP_TOPICS = listOf(
    "all" to "All topics",
    "foundations" to "Arithmetic",
    "algebra" to "Algebra",
    "geometry" to "Geometry",
    "data_analysis" to "Data",
    "logic" to "Logic",
)
private val FP_TOPIC_LABEL = mapOf(
    "foundations" to "Arithmetic",
    "algebra" to "Algebra",
    "geometry" to "Geometry",
    "data_analysis" to "Data Analysis",
    "logic" to "Logic",
)
private val FP_DIFF_COLOR = mapOf(
    "hard" to Color(0xFFDC2626),
    "medium" to Color(0xFFD97706),
    "easy" to Color(0xFF16A34A),
)

@Composable
fun FreePracticeScreen(app: GatAppState) {
    val allQs = remember { Bank.allQuestions }
    var showFilters by remember { mutableStateOf(true) }
    var statusFilter by remember { mutableStateOf("all") }
    var diffFilter by remember { mutableStateOf("all") }
    var topicFilter by remember { mutableStateOf("all") }
    var search by remember { mutableStateOf("") }
    var currentIdx by remember { mutableIntStateOf(0) }
    val draftPicks = remember { mutableStateMapOf<String, String>() }
    val submitted = remember { mutableStateMapOf<String, String>() }
    val skipped = remember { mutableStateMapOf<String, Boolean>() }
    var zoomed by remember { mutableStateOf<Question?>(null) }

    fun statusOf(q: Question): String {
        val sub = submitted[q.id]
        if (sub != null) return if (sub.equals(q.correctLabel, true)) "correct" else "wrong"
        if (app.mistakes.containsKey(q.id) || q.initialStatus == "wrong") return "wrong"
        if (q.initialStatus == "correct") return "correct"
        return "unsolved"
    }

    val counts = remember(app.mistakes.size, submitted.size, allQs) {
        var correct = 0; var wrong = 0; var unsolved = 0
        allQs.forEach { q ->
            when (statusOf(q)) {
                "correct" -> correct++
                "wrong" -> wrong++
                else -> unsolved++
            }
        }
        Triple(correct, wrong, unsolved)
    }

    val filtered = remember(statusFilter, diffFilter, topicFilter, search, submitted.size, app.mistakes.size) {
        val qLower = search.trim().lowercase()
        allQs.filter { q ->
            (statusFilter == "all" || statusOf(q) == statusFilter) &&
                (diffFilter == "all" || (q.difficulty ?: "medium").lowercase() == diffFilter) &&
                (topicFilter == "all" || (q.topic ?: "").lowercase() == topicFilter) &&
                (qLower.isEmpty() || "${q.id} ${q.promptText} ${q.lessonTitle ?: ""} ${q.topic ?: ""}".lowercase().contains(qLower))
        }.sortedWith(compareBy({ FP_DIFF_RANK[(it.difficulty ?: "medium").lowercase()] ?: 1 }, { it.id }))
    }

    val safeIdx = if (filtered.isEmpty()) 0 else currentIdx.coerceIn(0, filtered.lastIndex)
    val q = filtered.getOrNull(safeIdx)
    val activeFilterCount = listOf(statusFilter != "all", diffFilter != "all", topicFilter != "all", search.isNotBlank()).count { it }
    val total = counts.first + counts.second
    val progress = if (allQs.isEmpty()) 0f else (counts.first + counts.second).toFloat() / allQs.size
    fun resetIndex() { currentIdx = 0 }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Header
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                Box(
                    Modifier.size(46.dp).clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primaryContainer),
                    contentAlignment = Alignment.Center,
                ) {
                    MaterialIcon(Icons.Tune, sizeSp = 22, tint = MaterialTheme.colorScheme.onPrimaryContainer)
                }
                Spacer(Modifier.width(10.dp))
                Column {
                    Text("Free Practice", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                    Text(
                        "Q ${if (filtered.isEmpty()) 0 else safeIdx + 1} / ${filtered.size} · Hardest → easiest",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            FilledTonalButton(
                onClick = { showFilters = !showFilters },
                shape = RoundedCornerShape(999.dp),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
            ) {
                MaterialIcon(Icons.Tune, sizeSp = 16)
                Spacer(Modifier.width(6.dp))
                Text(if (showFilters) "Hide" else "Filters")
                if (activeFilterCount > 0) {
                    Spacer(Modifier.width(6.dp))
                    Box(
                        Modifier.size(18.dp).clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primary),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text("$activeFilterCount", fontSize = 10.sp,
                            color = MaterialTheme.colorScheme.onPrimary, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        // Expressive progress hero
        Surface(
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.primaryContainer,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) {
                        Text("SESSION PROGRESS", fontSize = 10.sp, fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 1.sp, color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.75f))
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text("${(progress * 100).toInt()}%", fontSize = 30.sp,
                                fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.onPrimaryContainer)
                            Spacer(Modifier.width(8.dp))
                            Text("$total of ${allQs.size} questions answered",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f),
                                modifier = Modifier.padding(bottom = 4.dp))
                        }
                    }
                }
                Box(
                    Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(999.dp))
                        .background(MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.16f)),
                ) {
                    Box(
                        Modifier.fillMaxWidth(progress.coerceIn(0f, 1f)).fillMaxHeight()
                            .clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.primary),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    FpStat("Solved", counts.first, Color(0xFF16A34A), Modifier.weight(1f))
                    FpStat("Mistakes", counts.second, Color(0xFFDC2626), Modifier.weight(1f))
                    FpStat("Left", counts.third, MaterialTheme.colorScheme.onSurfaceVariant, Modifier.weight(1f))
                }
            }
        }

        // Filters
        if (showFilters) {
            Card(
                shape = RoundedCornerShape(26.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            ) {
                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = search,
                        onValueChange = { search = it; resetIndex() },
                        placeholder = { Text("Search by ID or question text…", fontSize = 13.sp) },
                        leadingIcon = { MaterialIcon(Icons.Search, sizeSp = 18) },
                        trailingIcon = if (search.isNotBlank()) {
                            {
                                IconButton(onClick = { search = ""; resetIndex() }) {
                                    MaterialIcon(Icons.Close, sizeSp = 18)
                                }
                            }
                        } else null,
                        singleLine = true,
                        shape = RoundedCornerShape(999.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )

                    FilterRow("STATUS") {
                        listOf(
                            "all" to "All (${allQs.size})",
                            "wrong" to "Mistakes (${counts.second})",
                            "unsolved" to "Unsolved (${counts.third})",
                            "correct" to "Solved (${counts.first})",
                        ).forEach { (k, lbl) ->
                            FilterChip(
                                selected = statusFilter == k,
                                onClick = { statusFilter = k; resetIndex() },
                                label = { Text(lbl, fontSize = 12.sp) },
                            )
                        }
                    }
                    FilterRow("LEVEL") {
                        listOf("all" to "All", "hard" to "Hard", "medium" to "Medium", "easy" to "Easy").forEach { (k, lbl) ->
                            FilterChip(
                                selected = diffFilter == k,
                                onClick = { diffFilter = k; resetIndex() },
                                label = { Text(lbl, fontSize = 12.sp) },
                            )
                        }
                    }
                    FilterRow("TOPIC") {
                        FP_TOPICS.forEach { (k, lbl) ->
                            FilterChip(
                                selected = topicFilter == k,
                                onClick = { topicFilter = k; resetIndex() },
                                label = { Text(lbl, fontSize = 12.sp) },
                            )
                        }
                    }
                    if (activeFilterCount > 0) {
                        TextButton(onClick = {
                            statusFilter = "all"; diffFilter = "all"; topicFilter = "all"; search = ""
                            resetIndex()
                        }) { Text("Clear $activeFilterCount filter(s)") }
                    }
                }
            }
        }

        // Active question
        if (q == null) {
            Card(shape = RoundedCornerShape(26.dp)) {
                Column(
                    Modifier.fillMaxWidth().padding(28.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    MaterialIcon(Icons.Search, sizeSp = 30, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(8.dp))
                    Text("No questions match these filters", fontWeight = FontWeight.Bold)
                    Text("Try a different status, level or topic.", style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (activeFilterCount > 0) {
                        Spacer(Modifier.height(10.dp))
                        FilledTonalButton(onClick = {
                            statusFilter = "all"; diffFilter = "all"; topicFilter = "all"; search = ""
                            resetIndex()
                        }) { Text("Clear filters") }
                    }
                }
            }
        } else {
            val diff = (q.difficulty ?: "medium").lowercase()
            val diffColor = FP_DIFF_COLOR[diff] ?: FP_DIFF_COLOR.getValue("medium")
            val sub = submitted[q.id]
            val answered = sub != null
            val isCorrect = answered && sub.equals(q.correctLabel, true)
            val selectedLabel = sub ?: draftPicks[q.id]
            val cardColor = when {
                answered && isCorrect -> Color(0xFF16A34A).copy(alpha = 0.10f)
                answered -> Color(0xFFDC2626).copy(alpha = 0.10f)
                else -> MaterialTheme.colorScheme.surface
            }

            Surface(
                shape = RoundedCornerShape(28.dp),
                color = cardColor,
                tonalElevation = 1.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                    // Coloured accent bar
                    Box(
                        Modifier.width(6.dp).fillMaxHeight()
                            .background(if (answered) (if (isCorrect) Color(0xFF16A34A) else Color(0xFFDC2626)) else diffColor),
                    )
                    Column(
                        Modifier.weight(1f).padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(q.id, fontSize = 11.sp, fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                                FpTag(diff.uppercase(), diffColor, diffColor.copy(alpha = 0.14f))
                                FpTag(FP_TOPIC_LABEL[q.topic ?: ""] ?: q.topic ?: "Quantitative",
                                    MaterialTheme.colorScheme.onSurfaceVariant,
                                    MaterialTheme.colorScheme.surfaceContainerHigh)
                                if (q.type == QuestionType.comparison) {
                                    FpTag("Comparison", MaterialTheme.colorScheme.onPrimaryContainer,
                                        MaterialTheme.colorScheme.primaryContainer)
                                }
                            }
                            val st = statusOf(q)
                            FpTag(
                                when (st) { "wrong" -> "Mistake"; "correct" -> "Solved"; else -> "Unsolved" },
                                when (st) {
                                    "wrong" -> MaterialTheme.colorScheme.onErrorContainer
                                    "correct" -> Color(0xFF0A3D24)
                                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                when (st) {
                                    "wrong" -> MaterialTheme.colorScheme.errorContainer
                                    "correct" -> Color(0xFFC4EED7)
                                    else -> MaterialTheme.colorScheme.surfaceContainerHigh
                                },
                            )
                        }

                        if (q.type == QuestionType.comparison && !q.comparisonValue1.isNullOrBlank() && !q.comparisonValue2.isNullOrBlank()) {
                            if (!q.comparisonStem.isNullOrBlank()) {
                                MathText(q.comparisonStem!!, style = MaterialTheme.typography.bodyLarge)
                            }
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp))
                                    .background(MaterialTheme.colorScheme.surfaceContainer),
                            ) {
                                Column(Modifier.weight(1f).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("VALUE 1", fontSize = 10.sp, fontWeight = FontWeight.ExtraBold,
                                        color = MaterialTheme.colorScheme.primary)
                                    Spacer(Modifier.height(4.dp))
                                    MathText(q.comparisonValue1!!, style = MaterialTheme.typography.bodyMedium)
                                }
                                VerticalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                Column(Modifier.weight(1f).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text("VALUE 2", fontSize = 10.sp, fontWeight = FontWeight.ExtraBold,
                                        color = MaterialTheme.colorScheme.primary)
                                    Spacer(Modifier.height(4.dp))
                                    MathText(q.comparisonValue2!!, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        } else {
                            MathText(q.promptHtml.ifBlank { q.promptText }, style = MaterialTheme.typography.bodyLarge)
                        }

                        q.imageUrl?.let { img ->
                            Card(
                                modifier = Modifier.fillMaxWidth().clickable { zoomed = q },
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                shape = RoundedCornerShape(18.dp),
                            ) {
                                QuestionImage(
                                    img,
                                    Modifier.fillMaxWidth().heightIn(max = 260.dp).padding(6.dp),
                                )
                                Text("Tap to zoom", fontSize = 10.sp, color = Color(0xFF45585A),
                                    modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 6.dp))
                            }
                        }

                        q.referenceImageUrl?.let { ref ->
                            var refOpen by remember { mutableStateOf(false) }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(MaterialTheme.colorScheme.surfaceContainer)
                                    .clickable { refOpen = true }
                                    .padding(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                QuestionImage(ref, Modifier.height(56.dp).width(84.dp))
                                Column(Modifier.weight(1f)) {
                                    Text("Original reference", fontSize = 13.sp, fontWeight = FontWeight.Bold,
                                        color = MaterialTheme.colorScheme.onSurface)
                                    Text("Tap to zoom the original page or photo", fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                            if (refOpen) {
                                androidx.compose.ui.window.Dialog(onDismissRequest = { refOpen = false }) {
                                    Surface(shape = RoundedCornerShape(20.dp), color = Color.White,
                                        modifier = Modifier.fillMaxWidth().clickable { refOpen = false }) {
                                        QuestionImage(ref, Modifier.fillMaxWidth().padding(12.dp))
                                    }
                                }
                            }
                        }

                        // Choices
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            q.choices.forEach { c ->
                                val lbl = c.label.lowercase()
                                val selected = selectedLabel?.lowercase() == lbl
                                val isAns = lbl == q.correctLabel.lowercase()
                                val cBg = when {
                                    answered && isAns -> Color(0xFFC4EED7)
                                    answered && selected -> MaterialTheme.colorScheme.errorContainer
                                    selected -> MaterialTheme.colorScheme.primaryContainer
                                    else -> MaterialTheme.colorScheme.surfaceContainer
                                }
                                val cFg = when {
                                    answered && isAns -> Color(0xFF0A3D24)
                                    answered && selected -> MaterialTheme.colorScheme.onErrorContainer
                                    selected -> MaterialTheme.colorScheme.onPrimaryContainer
                                    else -> MaterialTheme.colorScheme.onSurface
                                }
                                val cBorder = when {
                                    answered && isAns -> Color(0xFF16A34A)
                                    answered && selected -> Color(0xFFDC2626)
                                    selected -> MaterialTheme.colorScheme.primary
                                    else -> Color.Transparent
                                }
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(20.dp))
                                        .background(cBg)
                                        .border(1.5.dp, cBorder, RoundedCornerShape(20.dp))
                                        .clickable(enabled = !answered) { draftPicks[q.id] = lbl }
                                        .padding(horizontal = 12.dp, vertical = 11.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Box(
                                        Modifier.size(30.dp).clip(CircleShape)
                                            .background(MaterialTheme.colorScheme.surface),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(lbl.uppercase(), fontWeight = FontWeight.ExtraBold, fontSize = 12.sp,
                                            color = cFg)
                                    }
                                    MathText(c.text, style = MaterialTheme.typography.bodyMedium,
                                        modifier = Modifier.weight(1f))
                                    if (answered && isAns) MaterialIcon(Icons.CheckCircle, sizeSp = 20, tint = Color(0xFF16A34A))
                                    if (answered && !isAns && selected) MaterialIcon(Icons.Close, sizeSp = 20, tint = Color(0xFFDC2626))
                                }
                            }
                        }

                        // Actions
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                FilledTonalButton(
                                    enabled = safeIdx > 0,
                                    onClick = { currentIdx = safeIdx - 1 },
                                    shape = RoundedCornerShape(999.dp),
                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                                ) {
                                    MaterialIcon(Icons.ChevronLeft, sizeSp = 18)
                                    Text("Prev")
                                }
                                TextButton(
                                    enabled = safeIdx < filtered.lastIndex,
                                    onClick = { skipped[q.id] = true; currentIdx = safeIdx + 1 },
                                ) {
                                    MaterialIcon(Icons.SkipNext, sizeSp = 18)
                                    Text("Skip")
                                }
                            }
                            if (!answered) {
                                Button(
                                    enabled = draftPicks[q.id] != null,
                                    onClick = {
                                        val pick = draftPicks[q.id] ?: return@Button
                                        submitted[q.id] = pick
                                        skipped.remove(q.id)
                                        val now = Instant.now().toString()
                                        if (pick.equals(q.correctLabel, true)) {
                                            if (app.mistakes.containsKey(q.id)) {
                                                app.mistakes = app.mistakes - q.id
                                                app.store.mistakes = app.mistakes
                                            }
                                        } else {
                                            app.store.recordMistake(q.id, pick, now)
                                            app.mistakes = app.store.mistakes
                                        }
                                        app.updateStreak()
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                ) {
                                    MaterialIcon(Icons.CheckCircle, sizeSp = 18)
                                    Spacer(Modifier.width(5.dp))
                                    Text("Submit")
                                }
                            } else {
                                Button(
                                    enabled = safeIdx < filtered.lastIndex,
                                    onClick = { currentIdx = safeIdx + 1 },
                                    shape = RoundedCornerShape(999.dp),
                                ) {
                                    Text("Next")
                                    Spacer(Modifier.width(4.dp))
                                    MaterialIcon(Icons.ChevronRight, sizeSp = 18)
                                }
                            }
                        }

                        // Result + step-by-step solution
                        if (answered) {
                            Surface(
                                shape = RoundedCornerShape(22.dp),
                                color = if (isCorrect) Color(0xFFC4EED7)
                                else MaterialTheme.colorScheme.errorContainer,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    val fg = if (isCorrect) Color(0xFF0A3D24)
                                    else MaterialTheme.colorScheme.onErrorContainer
                                    Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        MaterialIcon(if (isCorrect) Icons.Verified else Icons.Error, sizeSp = 20, tint = fg)
                                        Column {
                                            Text(if (isCorrect) "Correct!" else "Not quite.",
                                                fontWeight = FontWeight.Bold, color = fg)
                                            Text(
                                                "Correct answer: ${q.correctLabel.uppercase()}) " +
                                                    (q.choices.firstOrNull { it.label == q.correctLabel }?.text ?: ""),
                                                style = MaterialTheme.typography.bodySmall, color = fg,
                                            )
                                        }
                                    }
                                    val steps = q.explanationSteps.ifEmpty {
                                        listOfNotNull(q.explanation?.takeIf { it.isNotBlank() })
                                    }.filter { it.isNotBlank() }
                                    if (steps.isNotEmpty()) {
                                        Text("STEP-BY-STEP SOLUTION", fontSize = 10.sp,
                                            fontWeight = FontWeight.ExtraBold, letterSpacing = 1.sp,
                                            color = fg.copy(alpha = 0.8f))
                                        steps.forEachIndexed { i, s ->
                                            Surface(
                                                shape = RoundedCornerShape(16.dp),
                                                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.72f),
                                                modifier = Modifier.fillMaxWidth(),
                                            ) {
                                                Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                                    Box(
                                                        Modifier.size(24.dp).clip(CircleShape)
                                                            .background(MaterialTheme.colorScheme.primary),
                                                        contentAlignment = Alignment.Center,
                                                    ) {
                                                        Text("${i + 1}", fontSize = 10.sp, fontWeight = FontWeight.Bold,
                                                            color = MaterialTheme.colorScheme.onPrimary)
                                                    }
                                                    MathText(s, style = MaterialTheme.typography.bodySmall,
                                                        modifier = Modifier.weight(1f))
                                                }
                                            }
                                        }
                                    }
                                    if (!q.explanation.isNullOrBlank() && q.explanationSteps.isEmpty()) {
                                        // already shown above through steps fallback
                                    }
                                    if (!q.note.isNullOrBlank()) {
                                        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            MaterialIcon(Icons.Lightbulb, sizeSp = 15, tint = fg)
                                            MathText(q.note!!, style = MaterialTheme.typography.bodySmall,
                                                modifier = Modifier.weight(1f))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Navigator
        Surface(
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surface,
            tonalElevation = 1.dp,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Text("Question navigator (${filtered.size})", fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleSmall)
                }
                Row(
                    Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FpLegendItem("Solved", Color(0xFFC4EED7))
                    FpLegendItem("Mistake", MaterialTheme.colorScheme.errorContainer)
                    FpLegendItem("Skipped", MaterialTheme.colorScheme.tertiaryContainer)
                    FpLegendItem("Hard", Color(0xFFDC2626))
                    FpLegendItem("Medium", Color(0xFFD97706))
                    FpLegendItem("Easy", Color(0xFF16A34A))
                }
                LazyVerticalGrid(
                    columns = GridCells.Adaptive(minSize = 42.dp),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 90.dp, max = 250.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    itemsIndexed(filtered, key = { _, item -> item.id }) { idx, item ->
                        val st = statusOf(item)
                        val isCur = idx == safeIdx
                        val isSkipped = skipped[item.id] == true && submitted[item.id] == null
                        val d = (item.difficulty ?: "medium").lowercase()
                        val diffColor = FP_DIFF_COLOR[d] ?: FP_DIFF_COLOR.getValue("medium")
                        val cellBg = when {
                            isCur -> MaterialTheme.colorScheme.primaryContainer
                            st == "correct" -> Color(0xFFC4EED7)
                            st == "wrong" -> MaterialTheme.colorScheme.errorContainer
                            isSkipped -> MaterialTheme.colorScheme.tertiaryContainer
                            else -> MaterialTheme.colorScheme.surfaceContainer
                        }
                        val fg = when {
                            isCur -> MaterialTheme.colorScheme.onPrimaryContainer
                            st == "correct" -> Color(0xFF0A3D24)
                            st == "wrong" -> MaterialTheme.colorScheme.onErrorContainer
                            isSkipped -> MaterialTheme.colorScheme.onTertiaryContainer
                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                        }
                        Box(
                            modifier = Modifier
                                .height(40.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(cellBg)
                                .border(
                                    width = if (isCur) 2.dp else 1.5.dp,
                                    color = if (isCur) MaterialTheme.colorScheme.primary else diffColor.copy(alpha = 0.55f),
                                    shape = RoundedCornerShape(14.dp),
                                )
                                .clickable { currentIdx = idx },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("${idx + 1}", fontSize = 12.sp, color = fg,
                                fontWeight = if (isCur) FontWeight.ExtraBold else FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }

    zoomed?.let { zq ->
        if (zq.imageUrl != null) {
            androidx.compose.ui.window.Dialog(onDismissRequest = { zoomed = null }) {
                Surface(shape = RoundedCornerShape(20.dp), color = Color.White,
                    modifier = Modifier.fillMaxWidth().clickable { zoomed = null }) {
                    QuestionImage(zq.imageUrl!!, Modifier.fillMaxWidth().padding(12.dp))
                }
            }
        }
    }
}

@Composable
private fun FpStat(label: String, value: Int, color: Color, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.72f),
        modifier = modifier,
    ) {
        Column(
            Modifier.padding(vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("$value", fontWeight = FontWeight.ExtraBold, fontSize = 18.sp, color = color)
            Text(label.uppercase(), fontSize = 9.sp, fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun FpTag(text: String, fg: Color, bg: Color) {
    Box(
        Modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 9.dp, vertical = 4.dp),
    ) {
        Text(text, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = fg)
    }
}

@Composable
private fun FilterRow(label: String, content: @Composable () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, fontSize = 9.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 0.8.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.width(48.dp))
        Row(
            Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) { content() }
    }
}

@Composable
private fun FpLegendItem(label: String, color: Color) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(9.dp).clip(CircleShape).background(color))
        Text(label, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.SemiBold)
    }
}
