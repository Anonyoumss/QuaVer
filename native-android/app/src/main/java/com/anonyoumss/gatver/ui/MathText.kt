package com.anonyoumss.gatver.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import ru.noties.jlatexmath.JLatexMathAndroid
import ru.noties.jlatexmath.JLatexMathView

internal sealed interface Seg {
    data class Txt(val text: String) : Seg
    data class Math(val latex: String, val display: Boolean) : Seg
}

/** Split text into plain-text and $...$ / $$...$$ LaTeX segments. */
internal fun parseMathSegments(input: String): List<Seg> {
    val out = mutableListOf<Seg>()
    var i = 0
    val n = input.length
    fun flushText(end: Int) {
        if (end > i) out.add(Seg.Txt(input.substring(i, end)))
    }
    while (i < n) {
        if (input[i] == '$') {
            val display = i + 1 < n && input[i + 1] == '$'
            val startContent = i + if (display) 2 else 1
            val close = if (display) "\$\$" else "\$"
            val end = input.indexOf(close, startContent)
            if (end != -1 && end > startContent) {
                flushText(i)
                val latex = input.substring(startContent, end).trim()
                if (latex.isNotEmpty()) out.add(Seg.Math(latex, display))
                i = end + close.length
                continue
            }
        }
        i++
    }
    flushText(n)
    return out
}

private fun stripHtml(s: String): String = s
    .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), "\n")
    .replace(Regex("</(p|div|li|tr|h[1-6])>", RegexOption.IGNORE_CASE), "\n")
    .replace(Regex("<[^>]+>"), "")
    .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    .replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'")
    .replace("&nbsp;", " ")
    .replace(Regex("&#(\\d+);")) { it.groupValues[1].toIntOrNull()?.toChar()?.toString() ?: "" }
    .replace(Regex("&#x([0-9a-fA-F]+);")) { it.groupValues[1].toIntOrNull(16)?.toChar()?.toString() ?: "" }

/**
 * Renders mixed plain text + LaTeX ($...$ inline, $$...$$ display) using
 * jlatexmath for math segments. Falls back to raw text if a formula fails.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MathText(
    text: String,
    modifier: Modifier = Modifier,
    style: TextStyle = MaterialTheme.typography.bodyMedium,
    color: Color = Color.Unspecified,
    fontWeight: FontWeight? = null,
    textAlign: TextAlign? = null,
) {
    val clean = remember(text) { stripHtml(text) }
    val segments = remember(clean) { parseMathSegments(clean) }
    val hasMath = segments.any { it is Seg.Math }
    val density = LocalDensity.current

    if (!hasMath) {
        val annotated = remember(clean) { htmlToAnnotated(clean) }
        androidx.compose.material3.Text(
            annotated,
            modifier = modifier,
            style = style,
            color = color,
            fontWeight = fontWeight,
            textAlign = textAlign,
        )
        return
    }

    // textSize in px matching the compose text style
    val textSizePx = with(density) { style.fontSize.toPx() }.toInt().coerceAtLeast(10)
    val textColorInt = if (color == Color.Unspecified) {
        MaterialTheme.colorScheme.onSurface.toArgb()
    } else color.toArgb()

    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        segments.forEach { seg ->
            when (seg) {
                is Seg.Txt -> {
                    if (seg.text.isNotEmpty()) {
                        androidx.compose.material3.Text(
                            text = seg.text,
                            style = style,
                            color = color,
                            fontWeight = fontWeight,
                        )
                    }
                }
                is Seg.Math -> {
                    LatexInline(latex = seg.latex, textSizePx = textSizePx, colorInt = textColorInt)
                }
            }
        }
    }
}

@Composable
private fun LatexInline(latex: String, textSizePx: Int, colorInt: Int) {
    val context = LocalContext.current
    var failed by remember(latex) { mutableStateOf(false) }
    if (failed) {
        androidx.compose.material3.Text("${'$'}$latex${'$'}", style = MaterialTheme.typography.bodyMedium)
        return
    }
    AndroidView(
        factory = { ctx ->
            JLatexMathAndroid.init(ctx.applicationContext)
            try {
                JLatexMathView(ctx).apply {
                    textSize(textSizePx)
                    textColor(colorInt)
                    setLatex(latex)
                }
            } catch (_: Exception) {
                failed = true
                JLatexMathView(ctx)
            }
        },
        update = { view ->
            try {
                view.textSize(textSizePx)
                view.textColor(colorInt)
                view.setLatex(latex)
            } catch (_: Exception) {
                failed = true
            }
        },
        onRelease = { },
    )
}
