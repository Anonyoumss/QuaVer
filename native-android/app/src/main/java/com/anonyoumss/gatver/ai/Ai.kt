package com.anonyoumss.gatver.ai

import com.anonyoumss.gatver.data.AiKeyEntry
import com.anonyoumss.gatver.data.AiProvider
import com.anonyoumss.gatver.data.AppSettings
import com.anonyoumss.gatver.data.Question
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

private val json = Json { ignoreUnknownKeys = true }

private const val DEFAULT_GEMINI = "gemini-3.1-flash-lite"
private const val DEFAULT_OPENAI = "gpt-4o-mini"
private const val DEFAULT_ANTHROPIC = "claude-haiku-4-5"
private const val DEFAULT_OPENROUTER = "openrouter/auto"
private const val DEFAULT_GROQ = "llama-3.3-70b-versatile"
private const val DEFAULT_DEEPSEEK = "deepseek-chat"

data class ChatTurn(val role: String, val content: String)

fun providerLabel(provider: AiProvider): String = when (provider) {
    AiProvider.gemini -> "Google Gemini"
    AiProvider.openai -> "OpenAI"
    AiProvider.anthropic -> "Anthropic Claude"
    AiProvider.openrouter -> "OpenRouter"
    AiProvider.groq -> "Groq"
    AiProvider.deepseek -> "DeepSeek"
}

fun defaultModelFor(provider: AiProvider): String = when (provider) {
    AiProvider.gemini -> DEFAULT_GEMINI
    AiProvider.openai -> DEFAULT_OPENAI
    AiProvider.anthropic -> DEFAULT_ANTHROPIC
    AiProvider.openrouter -> DEFAULT_OPENROUTER
    AiProvider.groq -> DEFAULT_GROQ
    AiProvider.deepseek -> DEFAULT_DEEPSEEK
}

fun suggestedModels(provider: AiProvider): List<String> = when (provider) {
    AiProvider.gemini -> listOf(
        "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash",
        "gemini-3.1-pro-preview", "gemini-3-flash-preview",
        "gemini-flash-latest", "gemini-pro-latest",
    )
    AiProvider.openai -> listOf("gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1")
    AiProvider.anthropic -> listOf("claude-haiku-4-5", "claude-sonnet-4-5", "claude-opus-4-1")
    AiProvider.openrouter -> listOf(
        "openrouter/auto", "google/gemini-2.5-flash",
        "meta-llama/llama-3.3-70b-instruct", "deepseek/deepseek-chat",
    )
    AiProvider.groq -> listOf("llama-3.3-70b-versatile", "llama-3.1-8b-instant", "openai/gpt-oss-120b")
    AiProvider.deepseek -> listOf("deepseek-chat", "deepseek-reasoner")
}

/** All configured keys, in fallback order. */
fun resolveAiEntries(settings: AppSettings): List<AiKeyEntry> {
    val list = settings.aiKeys.filter { it.apiKey.isNotBlank() }
    if (list.isNotEmpty()) {
        return list.map { e ->
            if (e.model.isBlank()) e.copy(model = defaultModelFor(e.provider)) else e
        }
    }
    if (settings.aiApiKey.isNotBlank()) {
        return listOf(
            AiKeyEntry(
                id = "legacy-primary",
                provider = settings.aiProvider,
                model = settings.aiModel.ifBlank { defaultModelFor(settings.aiProvider) },
                apiKey = settings.aiApiKey,
            )
        )
    }
    return emptyList()
}

fun hasAiKey(settings: AppSettings): Boolean = resolveAiEntries(settings).isNotEmpty()

private fun httpPost(url: String, body: String, headers: Map<String, String> = emptyMap()): Pair<Int, String> {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.requestMethod = "POST"
    conn.connectTimeout = 30_000
    conn.readTimeout = 120_000
    conn.doOutput = true
    conn.setRequestProperty("Content-Type", "application/json")
    headers.forEach { (k, v) -> conn.setRequestProperty(k, v) }
    conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
    conn.disconnect()
    return code to text
}

private fun friendlyError(provider: String, status: Int, body: String): String = when (status) {
    429 -> "$provider quota/rate limit reached. The next saved key will be tried automatically."
    400, 401, 403, 404 -> "$provider API $status: the selected model or key was rejected. Check the model and API key in Settings. ${body.take(120)}"
    else -> "$provider API $status: ${body.take(140)}"
}

/** Low-level single-provider chat call. Use aiChat/aiText for automatic fallback. */
private fun rawChat(
    provider: AiProvider,
    model: String,
    apiKey: String,
    systemPrompt: String?,
    history: List<ChatTurn>,
    maxTokens: Int = 4096,
): String {
    val key = apiKey.trim()
    if (key.isBlank()) throw IllegalStateException("Missing API key.")
    val selectedModel = model.trim().ifBlank { defaultModelFor(provider) }
    val label = providerLabel(provider)

    if (provider == AiProvider.gemini) {
        val url = "https://generativelanguage.googleapis.com/v1beta/models/" +
            URLEncoder.encode(selectedModel, "UTF-8") +
            ":generateContent?key=" + URLEncoder.encode(key, "UTF-8")
        val body = buildJsonObject {
            if (!systemPrompt.isNullOrBlank()) {
                put("systemInstruction", buildJsonObject {
                    put("parts", buildJsonArray {
                        add(buildJsonObject { put("text", systemPrompt) })
                    })
                })
            }
            put("contents", buildJsonArray {
                history.forEach { m ->
                    add(buildJsonObject {
                        put("role", if (m.role == "assistant") "model" else "user")
                        put("parts", buildJsonArray {
                            add(buildJsonObject { put("text", m.content) })
                        })
                    })
                }
            })
            put("generationConfig", buildJsonObject {
                put("temperature", 0.7)
                put("maxOutputTokens", maxTokens)
            })
        }.toString()
        val (code, text) = httpPost(url, body)
        if (code !in 200..299) throw IllegalStateException(friendlyError(label, code, text))
        val data = json.parseToJsonElement(text).jsonObject
        val parts = data["candidates"]?.jsonArray?.firstOrNull()
            ?.jsonObject?.get("content")?.jsonObject?.get("parts")?.jsonArray
        val out = parts?.joinToString("") {
            it.jsonObject["text"]?.jsonPrimitive?.content ?: ""
        } ?: ""
        if (out.isBlank()) throw IllegalStateException("$label returned an empty response.")
        return out
    }

    if (provider == AiProvider.anthropic) {
        val body = buildJsonObject {
            put("model", selectedModel)
            put("max_tokens", maxTokens)
            if (!systemPrompt.isNullOrBlank()) put("system", systemPrompt)
            put("messages", buildJsonArray {
                history.forEach { m ->
                    add(buildJsonObject {
                        put("role", m.role)
                        put("content", m.content)
                    })
                }
            })
        }.toString()
        val (code, text) = httpPost(
            "https://api.anthropic.com/v1/messages",
            body,
            mapOf(
                "x-api-key" to key,
                "anthropic-version" to "2023-06-01",
            ),
        )
        if (code !in 200..299) throw IllegalStateException(friendlyError(label, code, text))
        val data = json.parseToJsonElement(text).jsonObject
        val out = data["content"]?.jsonArray
            ?.filter { (it.jsonObject["type"]?.jsonPrimitive?.content ?: "") == "text" }
            ?.joinToString("") { it.jsonObject["text"]?.jsonPrimitive?.content ?: "" }
            ?: ""
        if (out.isBlank()) throw IllegalStateException("$label returned an empty response.")
        return out
    }

    val endpoint = when (provider) {
        AiProvider.openai -> "https://api.openai.com/v1/chat/completions"
        AiProvider.openrouter -> "https://openrouter.ai/api/v1/chat/completions"
        AiProvider.groq -> "https://api.groq.com/openai/v1/chat/completions"
        AiProvider.deepseek -> "https://api.deepseek.com/chat/completions"
        else -> throw IllegalStateException("Unsupported AI provider: $provider")
    }
    val headers = mutableMapOf("Authorization" to "Bearer $key")
    if (provider == AiProvider.openrouter) {
        headers["HTTP-Referer"] = "https://quaver.app"
        headers["X-Title"] = "QuaVer"
    }
    val body = buildJsonObject {
        put("model", selectedModel)
        put("messages", buildJsonArray {
            if (!systemPrompt.isNullOrBlank()) {
                add(buildJsonObject {
                    put("role", "system")
                    put("content", systemPrompt)
                })
            }
            history.forEach { m ->
                add(buildJsonObject {
                    put("role", m.role)
                    put("content", m.content)
                })
            }
        })
    }.toString()
    val (code, text) = httpPost(endpoint, body, headers)
    if (code !in 200..299) throw IllegalStateException(friendlyError(label, code, text))
    val data = json.parseToJsonElement(text).jsonObject
    val content = data["choices"]?.jsonArray?.firstOrNull()
        ?.jsonObject?.get("message")?.jsonObject?.get("content")?.jsonPrimitive?.content
    if (content.isNullOrBlank()) throw IllegalStateException("$label returned an empty response.")
    return content
}

/**
 * Runs an AI request against every saved key from top to bottom.
 * When a key hits its limit or fails for any reason, the next one is tried.
 */
private fun runAiWithFallback(
    settings: AppSettings,
    maxTokens: Int = 4096,
    request: (AiKeyEntry) -> String,
): String {
    val entries = resolveAiEntries(settings)
    if (entries.isEmpty()) {
        throw IllegalStateException("Add an API key in Settings first (stored locally only).")
    }
    val errors = mutableListOf<String>()
    for (entry in entries) {
        try {
            return request(entry)
        } catch (e: Exception) {
            errors += "${providerLabel(entry.provider)}: ${e.message ?: "request failed"}"
        }
    }
    throw IllegalStateException("All ${entries.size} AI key(s) failed. ${errors.joinToString(" | ")}")
}

/** Prompt call with automatic provider/key fallback. */
suspend fun aiText(settings: AppSettings, prompt: String, maxTokens: Int = 4096): String = withContext(Dispatchers.IO) {
    runAiWithFallback(settings, maxTokens) { entry ->
        rawChat(
            entry.provider,
            entry.model,
            entry.apiKey,
            null,
            listOf(ChatTurn("user", prompt)),
            maxTokens,
        )
    }
}

/** Multi-turn chat with automatic provider/key fallback. */
suspend fun aiChat(settings: AppSettings, systemPrompt: String, history: List<ChatTurn>): String = withContext(Dispatchers.IO) {
    runAiWithFallback(settings, 4096) { entry ->
        rawChat(entry.provider, entry.model, entry.apiKey, systemPrompt, history, 4096)
    }
}

/** Prompt call (kept for existing call sites). */
suspend fun callAi(settings: AppSettings, prompt: String, maxTokens: Int = 4096): String =
    aiText(settings, prompt, maxTokens)

suspend fun getQuestionHint(settings: AppSettings, q: Question): String {
    val prompt = "You are a helpful GAT Quantitative tutor. Give a short 1-2 sentence hint for this question WITHOUT revealing the final answer letter.\n\nQuestion: ${q.promptText}\nChoices:\n" +
        q.choices.joinToString("\n") { "${it.label}) ${it.text}" }
    return aiText(settings, prompt)
}

suspend fun explainAnswer(settings: AppSettings, q: Question): String {
    val correctText = q.choices.firstOrNull { it.label == q.correctLabel }?.text ?: ""
    val steps = q.explanationSteps.joinToString("\n") { "- $it" }
    val prompt = "You are a GAT Quantitative tutor. Explain WHY \"${q.correctLabel}) $correctText\" is the correct answer in 4-6 clear steps. " +
        "Use short sentences, show each calculation, and put every formula in LaTeX wrapped in single dollar signs. " +
        "Finish with one exam shortcut and the common trap.\n\nQuestion: ${q.promptText}\nChoices:\n" +
        q.choices.joinToString("\n") { "${it.label}) ${it.text}" } +
        (if (q.explanation.isNullOrBlank()) "" else "\nReference explanation: ${q.explanation}") +
        (if (steps.isBlank()) "" else "\nReference steps:\n$steps")
    return aiText(settings, prompt)
}

/** System prompt for the multi-turn AI tutor chat on a question. */
fun tutorSystemPrompt(q: Question): String {
    val correctText = q.choices.firstOrNull { it.label == q.correctLabel }?.text ?: ""
    return "You are a patient, encouraging GAT Quantitative tutor. Help the student understand this exact question and answer their follow-up questions. " +
        "Keep answers focused, use short steps, and write every formula in LaTeX wrapped in single dollar signs. " +
        "If the student is confused, give a simpler example, then link it back to the question.\n\n" +
        "Question: ${q.promptText}\nChoices:\n" + q.choices.joinToString("\n") { "${it.label}) ${it.text}" } +
        "\nCorrect answer: ${q.correctLabel}) $correctText" +
        (if (q.explanation.isNullOrBlank()) "" else "\nExplanation: ${q.explanation}")
}

suspend fun tutorChat(settings: AppSettings, q: Question, history: List<ChatTurn>): String =
    aiChat(settings, tutorSystemPrompt(q), history)

suspend fun testAiConnection(provider: AiProvider, model: String, apiKey: String): String? = try {
    val out = withContext(Dispatchers.IO) {
        rawChat(provider, model, apiKey, null, listOf(ChatTurn("user", "Reply with exactly: OK")), 64)
    }
    if (out.isNotBlank()) null else "Model returned an empty response."
} catch (e: Exception) {
    e.message
}

suspend fun testAiConnection(settings: AppSettings): String? {
    val entries = resolveAiEntries(settings)
    if (entries.isEmpty()) return "Add an API key first."
    val errors = mutableListOf<String>()
    for (e in entries) {
        val err = testAiConnection(e.provider, e.model, e.apiKey)
        if (err == null) return null
        errors += "${providerLabel(e.provider)}: $err"
    }
    return errors.joinToString(" | ")
}

data class MistakeStoryItem(
    val question: String,
    val type: String,
    val picked: String,
    val correct: String,
    val misses: Int = 0,
)

/** Short narrative explaining the patterns behind a set of missed questions. */
suspend fun generateMistakeStory(settings: AppSettings, items: List<MistakeStoryItem>): String {
    val list = items.take(25).mapIndexed { i, it ->
        "${i + 1}. [${it.type}] \"${it.question.take(220)}\" — picked ${it.picked}, correct ${it.correct}" +
            (if (it.misses > 1) " (missed ${it.misses}x)" else "")
    }.joinToString("\n")
    val prompt = "You are a warm, encouraging GAT Quantitative tutor. A student just missed these questions:\n\n$list\n\n" +
        "Write a short story (about 200-300 words) that explains the PATTERNS behind their mistakes — e.g. which question types they struggle with, which relationships or vocabulary keep tripping them up — and ends with 2-3 concrete tips. Weave the actual mistakes into the story naturally. Do not use bullet points; write flowing prose."
    return aiText(settings, prompt)
}

// ---------------------------------------------------------------------------
// AI animated visual (Material 3 Expressive HTML lesson, rendered in a WebView)
// ---------------------------------------------------------------------------

private const val KATEX_CDN = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist"

fun buildVisualPrompt(question: Question): String {
    val correct = question.choices.firstOrNull { it.label == question.correctLabel }
    val choices = question.choices.joinToString("\n") { c ->
        "${c.label}) ${c.text}" + if (c.label == question.correctLabel) "  [correct]" else ""
    }
    val stepsList = if (question.explanationSteps.isNotEmpty()) question.explanationSteps
    else listOfNotNull(question.explanation?.takeIf { it.isNotBlank() })
    val steps = stepsList.mapIndexed { i, s -> "${i + 1}. $s" }.joinToString("\n")

    return "You are a world-class math teacher and Material 3 Expressive motion designer. Build ONE self-contained, interactive, step-by-step animated HTML lesson that teaches this exact GAT Quantitative problem in depth. Match a hand-crafted interactive solver page, not a toy diagram and not a purple AI template.\n\n" +
        "HARD RULES\n" +
        "- Output ONLY the HTML. Always output a full document starting with <!DOCTYPE html>. No markdown fences, no commentary.\n" +
        "- No external resources: no CDN, images, web fonts, iframes, external scripts or stylesheets. Do NOT add your own KaTeX/MathJax script or link — the app injects KaTeX automatically. Use inline CSS, vanilla JS and inline SVG only.\n" +
        "- Math: write every formula in HTML content as LaTeX wrapped in single dollar signs (inline) or double dollar signs (display). KaTeX renders them automatically. Write single backslashes for commands. Never put plain words inside math delimiters. Inside SVG <text> use plain Unicode labels (60°, ×, −, ∠, =) because KaTeX does not run inside SVG.\n" +
        "- Keep it under 1000 lines. It must run inside a sandboxed WebView: use addEventListener or element properties, no alert(), no navigation, no links that leave the page.\n\n" +
        "MATERIAL 3 EXPRESSIVE DESIGN (MANDATORY)\n" +
        "- Use Material 3 Expressive. NEVER use purple, violet, indigo or magenta page or panel backgrounds or gradients. These colours are forbidden anywhere in the page: #7c3aed, #8b5cf6, #a855f7, #6d28d9, #4c1d95, #4f46e5, #6366f1, #c084fc, #8b5cf6, #a78bfa, #1e1b4b. No neon glow backgrounds and no dark navy/purple AI look.\n" +
        "- Light M3 tonal palette (default): page background #f6f9f9, surface #edf3f3, surface container #e2ebeb, surface container high #d9e4e4, card #ffffff, on-surface #0f1d1e, on-surface-variant #45585a, outline-variant #dbe5e5, primary #00696d, on-primary #f3fafd, primary-container #bdecef, on-primary-container #004f53, secondary-container #cde7e8, tertiary-container #f0dfae, on-tertiary-container #584500, success #146c43 on #c4eed7, error #a8363b on #f9dede.\n" +
        "- Shape and components: large rounded corners (24–32px cards, 16–20px inner panels, 999px pills), tonal surfaces instead of hard borders, never grey wireframes or unstyled buttons. Highlight the active step with primary-container fill, bold step chip and small expressive shapes/icons. Colour for meaning only: teal primary, amber/gold for the formula box, green for the correct/final answer, red/rose for the common trap.\n" +
        "- Typography: system sans-serif, headings 700-800 weight, body 15-17px with 1.55 line-height. Buttons: pill shape (999px radius), at least 44px tall, solid primary for the main action, tonal surface-container for secondary actions.\n" +
        "- Motion: springy easing cubic-bezier(0.2, 0.9, 0.2, 1) or cubic-bezier(0.34, 1.56, 0.64, 1), 180-420ms transitions, pop/overshoot on step change, staggered fade-slide-in for explanation lines, smooth SVG draw/morph and a gentle highlight pulse on the active object.\n" +
        "- Layout: single column max-width 980px. Header card with title, subtitle and numbered step pills; main stage card with animated SVG/CSS scene, Step N of M badge and progress dots; explanation card with step title, detailed body and formula box with a coloured left border; controls row (Prev, Next, Auto-Play/Pause, Reset, step pills); interactive sandbox card; Core Rule & Exam Shortcut summary card; final answer reveal with success animation. Responsive at 360px wide, scroll vertically, never clip controls.\n\n" +
        "CONTENT DEPTH (NOT A TOY)\n" +
        "- Draw the real objects and real numbers from this question with SVG/CSS and animate them (cards/deck, cars on a road, coins in piles, bars, geometric shapes, angle arcs, shaded regions, number lines, tables). The scene must change visibly on every step.\n" +
        "- Use 6 to 8 detailed, synced steps. Each step has a short title, 2-3 full sentences explaining WHY, the key formula/law in a highlighted box, and a visible change in the diagram with active values highlighted. Cover: (1) understand the question and show the given data, (2) choose the concept and explain why it fits, (3) set up the equation, (4) carry out the computation line by line including cancellation/units, (5) verify or estimate to check reasonableness, (6) state the final answer with the full correct choice text and a cheerful success animation, (7) exam shortcut and the common trap/wrong choice to avoid.\n" +
        "- Add a real interactive sandbox: sliders or preset buttons that change the numbers and instantly recompute the scene, live values and answer.\n" +
        "- Auto-play steps after load (about 3-3.5 seconds per step) with a working Pause. Clicking a step pill jumps to that step and pauses autoplay.\n" +
        "- Animate only transform and opacity (plus SVG stroke-dashoffset/fill) for 60fps. Avoid animating width, height, top, left, box-shadow, filter or blur. Pause timers when document.hidden is true. Respect prefers-reduced-motion. Keep DOM/SVG moderate and clean up timers on step change.\n" +
        "- Do not include any visible text about these instructions. No placeholder text.\n\n" +
        "QUESTION CONTEXT\n" +
        "- ID: ${question.id}\n" +
        "- Topic: ${question.lessonTitle ?: question.topic ?: "Quantitative"}\n" +
        "- Chapter: ${question.moduleTitle.ifBlank { question.topic ?: "Quantitative" }}\n" +
        "- Difficulty: ${question.difficulty ?: "medium"}\n" +
        "- Prompt: ${question.promptText}\n" +
        "- Choices:\n$choices\n" +
        "- Correct answer: ${question.correctLabel}) ${correct?.text ?: ""}\n" +
        (if (question.note.isNullOrBlank()) "" else "- Hint/note: ${question.note}\n") +
        (if (steps.isBlank()) "" else "- Reference solution steps:\n$steps\n") +
        (if (question.explanation.isNullOrBlank()) "" else "- Reference explanation: ${question.explanation}\n")
}

/** Calls the AI (with key fallback) and returns cleaned, self-contained animation HTML. */
suspend fun generateAnimatedVisual(settings: AppSettings, question: Question): String {
    val raw = aiText(settings, buildVisualPrompt(question), 8192)
    var html = raw.replace(Regex("```[a-zA-Z0-9_-]*[ \\t]*\\r?\n"), "").replace("```", "").trim()
    val docStart = Regex("<!doctype\\s+html|<html[\\s>]", RegexOption.IGNORE_CASE).find(html)?.range?.first
    if (docStart != null) {
        val end = html.lastIndexOf("</html>", ignoreCase = true)
        html = if (end > docStart) html.substring(docStart, end + 7) else html.substring(docStart)
    } else {
        val s = html.indexOf('<')
        val e = html.lastIndexOf('>')
        if (s > 0 && e > s) html = html.substring(s, e + 1)
    }
    if (html.length < 40 || !html.contains('<')) {
        throw IllegalStateException("The AI did not return a usable animation. Try again.")
    }
    if (html.length > 200000) {
        throw IllegalStateException("The animation is too large to save. Try again.")
    }
    return html
}

/** Injects KaTeX + viewport + M3 base style so a stored animation renders in the WebView. */
fun buildVisualDoc(rawHtml: String): String {
    val inject = "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
        "<link rel=\"stylesheet\" href=\"$KATEX_CDN/katex.min.css\"/>" +
        "<script defer src=\"$KATEX_CDN/katex.min.js\"></script>" +
        "<script defer src=\"$KATEX_CDN/contrib/auto-render.min.js\" onload=\"try{renderMathInElement(document.body,{delimiters:[{left:'\$\$',right:'\$\$',display:true},{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false},{left:'\$',right:'\$',display:false}],throwOnError:false,ignoredTags:['script','noscript','style','textarea','pre','code','option'],ignoredClasses:['katex','katex-display']});}catch(e){}\"></script>" +
        "<style>html,body{margin:0;padding:0;width:100%;min-height:100%;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden;background:#f6f9f9;color:#0f1d1e;}.katex{font-size:1.08em;}</style>"

    val isFullDoc = Regex("<!doctype\\s+html|<html[\\s>]", RegexOption.IGNORE_CASE).containsMatchIn(rawHtml)
    if (isFullDoc) {
        val headIdx = rawHtml.indexOf("</head>", ignoreCase = true)
        if (headIdx >= 0) {
            return rawHtml.substring(0, headIdx) + inject + rawHtml.substring(headIdx)
        }
        val htmlIdx = Regex("<html[^>]*>", RegexOption.IGNORE_CASE).find(rawHtml)?.range?.last
        if (htmlIdx != null) {
            return rawHtml.substring(0, htmlIdx + 1) + "<head>$inject</head>" + rawHtml.substring(htmlIdx + 1)
        }
        return rawHtml
    }
    return "<!doctype html><html><head>$inject</head><body>$rawHtml</body></html>"
}
