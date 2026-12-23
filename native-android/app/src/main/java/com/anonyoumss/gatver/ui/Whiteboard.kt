package com.anonyoumss.gatver.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.cos
import kotlin.math.sin

enum class WBTool(val icon: String) {
    PEN("edit"),
    HIGHLIGHTER("border_color"),
    ERASER("ink_eraser"),
    LINE("horizontal_rule"),
    RECT("crop_square"),
    ELLIPSE("circle"),
    TEXT("text_fields"),
}

private data class WStroke(
    val tool: WBTool,
    val color: Color,
    val size: Float,
    val points: List<Offset>,
    val text: String? = null,
)

private val WB_COLORS = listOf(
    Color(0xFF1A1A1A), Color(0xFFD32F2F), Color(0xFF1976D2),
    Color(0xFF2E7D32), Color(0xFFF9A825), Color(0xFF7B1FA2),
)

/**
 * Transparent overlay whiteboard — draw math working, text, lines and
 * shapes directly over any quiz question (WayScriber-style).
 */
@Composable
fun WhiteboardOverlay(onClose: () -> Unit) {
    var tool by remember { mutableStateOf(WBTool.PEN) }
    var color by remember { mutableStateOf(WB_COLORS[0]) }
    var size by remember { mutableFloatStateOf(6f) }
    var strokes by remember { mutableStateOf(listOf<WStroke>()) }
    var current by remember { mutableStateOf<WStroke?>(null) }
    var textPrompt by remember { mutableStateOf<Offset?>(null) }
    var textValue by remember { mutableStateOf("") }

    Box(Modifier.fillMaxSize()) {
        // Drawing layer — fully transparent so the quiz shows through.
        Canvas(
            Modifier
                .fillMaxSize()
                .pointerInput(tool) {
                    if (tool == WBTool.TEXT) {
                        detectTapGestures { offset ->
                            textPrompt = offset
                            textValue = ""
                        }
                    } else {
                        detectDragGestures(
                            onDragStart = { offset ->
                                current = WStroke(tool, color, size, listOf(offset))
                            },
                            onDrag = { change, _ ->
                                val p = change.position
                                current = current?.let { it.copy(points = it.points + p) }
                                change.consume()
                            },
                            onDragEnd = {
                                val stroke = current
                                current = null
                                if (stroke != null) {
                                    if (stroke.tool == WBTool.ERASER) {
                                        // Erase any committed stroke the eraser path touches.
                                        val pts = stroke.points
                                        val radius = stroke.size * 2.5f
                                        strokes = strokes.filter { s ->
                                            s.points.none { sp ->
                                                pts.any { ep -> (sp - ep).getDistance() < radius }
                                            }
                                        }
                                    } else {
                                        strokes = strokes + stroke
                                    }
                                }
                            },
                            onDragCancel = { current = null },
                        )
                    }
                },
        ) {
            fun drawStroke(s: WStroke) {
                when (s.tool) {
                    WBTool.TEXT -> {
                        s.text?.let { t ->
                            val p = s.points.firstOrNull() ?: return
                            drawContext.canvas.nativeCanvas.drawText(
                                t,
                                p.x,
                                p.y + 20.sp.toPx(),
                                android.graphics.Paint().apply {
                                    this.color = s.color.toArgb()
                                    textSize = 18.sp.toPx()
                                    isAntiAlias = true
                                },
                            )
                        }
                    }
                    WBTool.LINE, WBTool.RECT, WBTool.ELLIPSE -> {
                        if (s.points.size >= 2) {
                            val a = s.points.first()
                            val b = s.points.last()
                            val path = Path().apply {
                                when (s.tool) {
                                    WBTool.LINE -> {
                                        moveTo(a.x, a.y); lineTo(b.x, b.y)
                                    }
                                    WBTool.RECT -> {
                                        addRect(
                                            androidx.compose.ui.geometry.Rect(
                                                minOf(a.x, b.x), minOf(a.y, b.y),
                                                maxOf(a.x, b.x), maxOf(a.y, b.y),
                                            )
                                        )
                                    }
                                    else -> {
                                        val rect = androidx.compose.ui.geometry.Rect(
                                            minOf(a.x, b.x), minOf(a.y, b.y),
                                            maxOf(a.x, b.x), maxOf(a.y, b.y),
                                        )
                                        val cx = rect.center.x; val cy = rect.center.y
                                        val rx = rect.width / 2; val ry = rect.height / 2
                                        if (rx > 1 && ry > 1) {
                                            for (i in 0..64) {
                                                val ang = i * 2.0 * Math.PI / 64
                                                val x = cx + (rx * cos(ang)).toFloat()
                                                val y = cy + (ry * sin(ang)).toFloat()
                                                if (i == 0) moveTo(x, y) else lineTo(x, y)
                                            }
                                            close()
                                        }
                                    }
                                }
                            }
                            drawPath(
                                path,
                                color = s.color,
                                style = Stroke(width = s.size.coerceAtLeast(2f), cap = StrokeCap.Round),
                            )
                        }
                    }
                    else -> {
                        // pen / highlighter / eraser draw as smoothed polyline
                        if (s.points.isNotEmpty()) {
                            val path = Path()
                            path.moveTo(s.points.first().x, s.points.first().y)
                            for (i in 1 until s.points.size) {
                                val p = s.points[i]; val prev = s.points[i - 1]
                                path.quadraticTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2)
                            }
                            path.lineTo(s.points.last().x, s.points.last().y)
                            val c = when (s.tool) {
                                WBTool.ERASER -> Color.White
                                WBTool.HIGHLIGHTER -> s.color.copy(alpha = 0.35f)
                                else -> s.color
                            }
                            drawPath(
                                path, color = c,
                                style = Stroke(
                                    width = when (s.tool) {
                                        WBTool.HIGHLIGHTER, WBTool.ERASER -> s.size * 4
                                        else -> s.size
                                    },
                                    cap = StrokeCap.Round,
                                ),
                            )
                        }
                    }
                }
            }
            strokes.forEach(::drawStroke)
            current?.let(::drawStroke)
        }

        // Floating toolbar at top
        Surface(
            modifier = Modifier
                .align(Alignment.TopCenter)
                .fillMaxWidth()
                .padding(8.dp),
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.95f),
            tonalElevation = 4.dp,
            shadowElevation = 6.dp,
        ) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    WBTool.entries.forEach { t ->
                        val selected = tool == t
                        FilledIconButton(
                            onClick = { tool = t },
                            modifier = Modifier.size(38.dp),
                            colors = IconButtonDefaults.filledIconButtonColors(
                                containerColor = if (selected) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.surfaceContainerHighest,
                                contentColor = if (selected) MaterialTheme.colorScheme.onPrimary
                                else MaterialTheme.colorScheme.onSurfaceVariant,
                            ),
                        ) { MaterialIcon(Icons.byName(t.icon) ?: 0, sizeSp = 18) }
                    }
                    Spacer(Modifier.weight(1f))
                    TextButton(onClick = onClose) { Text("Done") }
                }
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    WB_COLORS.forEach { c ->
                        val selected = color == c
                        Box(
                            Modifier
                                .size(24.dp)
                                .background(c, CircleShape)
                                .padding(if (selected) 2.dp else 0.dp)
                                .then(
                                    if (selected) Modifier.background(
                                        MaterialTheme.colorScheme.surfaceContainerHigh,
                                        CircleShape,
                                    ) else Modifier
                                )
                                .pointerInput(c) { detectTapGestures { color = c } },
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    Slider(
                        value = size,
                        onValueChange = { size = it },
                        valueRange = 2f..20f,
                        modifier = Modifier.width(100.dp),
                    )
                    IconButton(onClick = { strokes = strokes.dropLast(1) }) {
                        MaterialIcon(Icons.byName("undo") ?: 0, sizeSp = 20)
                    }
                    IconButton(onClick = { strokes = emptyList() }) {
                        MaterialIcon(Icons.byName("delete_sweep") ?: 0, sizeSp = 20)
                    }
                }
            }
        }
    }

    // Text input dialog
    textPrompt?.let { offset ->
        AlertDialog(
            onDismissRequest = { textPrompt = null },
            title = { Text("Add text") },
            text = {
                OutlinedTextField(
                    value = textValue,
                    onValueChange = { textValue = it },
                    singleLine = true,
                    placeholder = { Text("Type math text…") },
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    if (textValue.isNotBlank()) {
                        strokes = strokes + WStroke(WBTool.TEXT, color, size, listOf(offset), textValue.trim())
                    }
                    textPrompt = null
                }) { Text("Add") }
            },
            dismissButton = {
                TextButton(onClick = { textPrompt = null }) { Text("Cancel") }
            },
        )
    }
}
