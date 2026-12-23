package com.anonyoumss.gatver.ai

import com.anonyoumss.gatver.data.AiProvider
import com.anonyoumss.gatver.data.AppSettings
import com.anonyoumss.gatver.data.Question
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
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

private fun post(url: String, body: String, headers: Map<String, String> = emptyMap()): Pair<Int, String> {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.requestMethod = "POST"
    conn.connectTimeout = 30_000
    conn.readTimeout = 60_000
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

suspend fun callAi(settings: AppSettings, prompt: String): String = withContext(Dispatchers.IO) {
    if (settings.aiApiKey.isBlank()) {
        throw IllegalStateException("Add your API key in Settings first (stored locally only).")
    }
    when (settings.aiProvider) {
        AiProvider.gemini -> {
            val model = settings.aiModel.ifBlank { DEFAULT_GEMINI }
            val url = "https://generativelanguage.googleapis.com/v1beta/models/" +
                URLEncoder.encode(model, "UTF-8") +
                ":generateContent?key=" + URLEncoder.encode(settings.aiApiKey.trim(), "UTF-8")
            val body = buildJsonObject {
                put("contents", kotlinx.serialization.json.buildJsonArray {
                    add(buildJsonObject {
                        put("parts", kotlinx.serialization.json.buildJsonArray {
                            add(buildJsonObject { put("text", prompt) })
                        })
                    })
                })
                put("generationConfig", buildJsonObject {
                    put("temperature", 0.7)
                    put("maxOutputTokens", 4096)
                })
            }.toString()
            val (code, text) = post(url, body)
            if (code !in 200..299) throw IllegalStateException(friendlyError("Gemini", code, text))
            val data = json.parseToJsonElement(text).jsonObject
            val parts = data["candidates"]?.jsonArray?.firstOrNull()
                ?.jsonObject?.get("content")?.jsonObject?.get("parts")?.jsonArray
            val out = parts?.joinToString("") {
                it.jsonObject["text"]?.jsonPrimitive?.content ?: ""
            } ?: ""
            if (out.isBlank()) throw IllegalStateException("Gemini returned an empty response.")
            out
        }
        AiProvider.openai -> {
            val model = settings.aiModel.ifBlank { DEFAULT_OPENAI }
            val body = buildJsonObject {
                put("model", model)
                put("messages", kotlinx.serialization.json.buildJsonArray {
                    add(buildJsonObject {
                        put("role", "user")
                        put("content", prompt)
                    })
                })
            }.toString()
            val (code, text) = post(
                "https://api.openai.com/v1/chat/completions",
                body,
                mapOf("Authorization" to "Bearer ${settings.aiApiKey.trim()}")
            )
            if (code !in 200..299) throw IllegalStateException(friendlyError("OpenAI", code, text))
            val data = json.parseToJsonElement(text).jsonObject
            data["choices"]?.jsonArray?.firstOrNull()
                ?.jsonObject?.get("message")?.jsonObject?.get("content")
                ?.jsonPrimitive?.content
                ?: throw IllegalStateException("OpenAI returned an empty response.")
        }
    }
}

private fun friendlyError(provider: String, status: Int, body: String): String = when (status) {
    429 -> "$provider quota exceeded for this model on the free tier. Try a different model in Settings or wait for the quota window to reset."
    400, 403, 404 -> "$provider API $status: the selected model or key was rejected. Check the model picker and API key in Settings. ${body.take(120)}"
    else -> "$provider API $status: ${body.take(140)}"
}

suspend fun getQuestionHint(settings: AppSettings, q: Question): String {
    val prompt = "You are a helpful GAT Quantitative tutor. Give a short 1-2 sentence hint for this ${q.type} question WITHOUT revealing the final answer letter.\n\nQuestion: ${q.promptText}\nChoices:\n" +
        q.choices.joinToString("\n") { "${it.label}) ${it.text}" }
    return callAi(settings, prompt)
}

suspend fun explainAnswer(settings: AppSettings, q: Question): String {
    val correctText = q.choices.firstOrNull { it.label == q.correctLabel }?.text ?: ""
    val prompt = "You are a GAT Quantitative tutor. Explain in 2-4 short sentences WHY \"${q.correctLabel}) $correctText\" is the correct answer to this question. Question: ${q.promptText}\nChoices:\n" +
        q.choices.joinToString("\n") { "${it.label}) ${it.text}" }
    return callAi(settings, prompt)
}

suspend fun testAiConnection(settings: AppSettings): String? = try {
    val out = callAi(settings, "Reply with exactly: OK")
    if (out.isNotBlank()) null else "Model returned an empty response."
} catch (e: Exception) {
    e.message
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
    val list = items.take(25).joinToString("\n") { it ->
        "${items.indexOf(it) + 1}. [${it.type}] \"${it.question.take(220)}\" — picked ${it.picked}, correct ${it.correct}" +
            (if (it.misses > 1) " (missed ${it.misses}x)" else "")
    }
    val prompt = "You are a warm, encouraging GAT Quantitative tutor. A student just missed these questions:\n\n$list\n\n" +
        "Write a short story (about 200-300 words) that explains the PATTERNS behind their mistakes — e.g. which question types they struggle with, which relationships or vocabulary keep tripping them up — and ends with 2-3 concrete tips. Weave the actual mistakes into the story naturally. Do not use bullet points; write flowing prose."
    return callAi(settings, prompt)
}
