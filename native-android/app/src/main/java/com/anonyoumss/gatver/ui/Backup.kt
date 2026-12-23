package com.anonyoumss.gatver.ui

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import com.anonyoumss.gatver.data.*
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.File
import java.time.Instant

private val backupJson = Json { encodeDefaults = true; explicitNulls = false; prettyPrint = true; ignoreUnknownKeys = true }

/**
 * Web-compatible backup: same shape as the web app's Export JSON
 * ({version, exportedAt, profile, attempts, mistakes (object map),
 * plan, pausedQuizzes, fsrsCards}) so progress can move between the
 * Android app and the web/AppImage guest session.
 */
fun buildBackupJson(app: GatAppState): String {
    val mistakesMap = app.mistakes.mapValues { it.value.copy(questionId = it.key) }
        .let { backupJson.encodeToString(
            MapSerializer(String.serializer(), MistakeRecord.serializer()), it) }
    val paused = backupJson.encodeToString(
        ListSerializer(PausedQuizState.serializer()), app.pausedQuizzes)
    val fsrs = backupJson.encodeToString(
        MapSerializer(String.serializer(), FsrsCard.serializer()), app.fsrsCards)
    return buildString {
        append("{\n")
        append("  \"version\": 2,\n")
        append("  \"profile\": ${backupJson.encodeToString(UserProfile.serializer(), app.profile ?: UserProfile())},\n")
        append("  \"attempts\": ${backupJson.encodeToString(
            ListSerializer(QuizAttempt.serializer()), app.attempts)},\n")
        append("  \"mistakes\": $mistakesMap,\n")
        append("  \"plan\": ${app.plan?.let { backupJson.encodeToString(StudyPlan.serializer(), it) } ?: "null"},\n")
        append("  \"pausedQuizzes\": $paused,\n")
        append("  \"fsrsCards\": $fsrs,\n")
        append("  \"exportedAt\": \"${Instant.now()}\"\n")
        append("}")
    }
}

fun exportBackup(context: Context, app: GatAppState) {
    val file = File(context.cacheDir, "quaver-backup.json")
    file.writeText(buildBackupJson(app))
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "application/json"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, "Export QuaVer backup"))
}
