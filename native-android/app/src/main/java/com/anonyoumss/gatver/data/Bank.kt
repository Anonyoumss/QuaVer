package com.anonyoumss.gatver.data

import android.content.Context
import kotlinx.serialization.json.Json

object Bank {
    lateinit var bank: GatBank
        private set
    var flashcards: FlashcardDeck = FlashcardDeck()
        private set
    var motivation: List<Quote> = emptyList()
        private set
    val modules: List<GatModule> get() = bank.modules
    val allQuestions: List<Question> by lazy {
        modules.flatMap { it.questions }.distinctBy { it.id }
    }
    val questionsById: Map<String, Question> by lazy {
        allQuestions.associateBy { it.id }
    }
    val allPassagesById: Map<String, Passage> by lazy {
        modules.flatMap { it.passages }.associateBy { it.id }
    }

    private var appContext: Context? = null

    val TYPE_LABELS = mapOf(
        QuestionType.mcq to "Multiple Choice",
        QuestionType.comparison to "Quantitative Comparison",
    )

    fun typeLabel(t: QuestionType): String = TYPE_LABELS[t] ?: t.name

    fun init(context: Context) {
        appContext = context.applicationContext
        if (!::bank.isInitialized) {
            context.assets.open("quantBank.json").use { init(it.bufferedReader()) }
        }
        if (flashcards.cards.isEmpty()) {
            val fjson = context.assets.open("flashcards.json").bufferedReader().use { it.readText() }
            flashcards = Json { ignoreUnknownKeys = true }.decodeFromString(FlashcardDeck.serializer(), fjson)
        }
        if (motivation.isEmpty()) {
            val mjson = context.assets.open("motivation.json").bufferedReader().use { it.readText() }
            motivation = Json { ignoreUnknownKeys = true }.decodeFromString(
                kotlinx.serialization.builtins.ListSerializer(Quote.serializer()), mjson)
        }
    }

    fun init(reader: java.io.Reader) {
        if (::bank.isInitialized) return
        val json = reader.use { it.readText() }
        bank = Json { ignoreUnknownKeys = true }.decodeFromString(GatBank.serializer(), json)
    }

    fun moduleById(id: String): GatModule? = modules.firstOrNull { it.id == id }

    /** Resolve a question's imageUrl ("/quant-images/x.png") to an asset path. */
    fun imageAssetPath(imageUrl: String?): String? {
        if (imageUrl.isNullOrBlank()) return null
        val name = imageUrl.substringAfterLast('/')
        return "quant-images/$name"
    }

    fun openImage(imageUrl: String?): java.io.InputStream? {
        val path = imageAssetPath(imageUrl) ?: return null
        val ctx = appContext ?: return null
        return try { ctx.assets.open(path) } catch (_: Exception) { null }
    }
}
