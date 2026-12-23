package com.anonyoumss.gatver.sync

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.net.HttpURLConnection
import java.net.URL

private val json = Json { ignoreUnknownKeys = true }

private fun request(method: String, url: String, token: String, body: String? = null): Pair<Int, String> {
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.requestMethod = method
    conn.connectTimeout = 20_000
    conn.readTimeout = 30_000
    conn.setRequestProperty("Accept", "application/vnd.github+json")
    conn.setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
    if (token.isNotBlank()) conn.setRequestProperty("Authorization", "Bearer $token")
    if (body != null) {
        conn.doOutput = true
        conn.setRequestProperty("Content-Type", "application/json")
        conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
    conn.disconnect()
    return code to text
}

private fun gistUrl(gistId: String) = "https://api.github.com/gists/$gistId"

/** Upload backup JSON to a gist. Returns gist id on success. */
suspend fun gistUpload(token: String, gistId: String, backupJson: String): Result<String> =
    withContext(Dispatchers.IO) {
        try {
            val fileJson = buildJsonObject {
                put("gatver-backup.json", buildJsonObject {
                    put("content", backupJson)
                })
            }
            if (gistId.isNotBlank()) {
                // update existing: need revision sha
                val (gc, gtext) = request("GET", gistUrl(gistId), token)
                if (gc != 200) return@withContext Result.failure(Exception("Gist not found ($gc). Check the ID or create a new sync."))
                val sha = json.parseToJsonElement(gtext).jsonObject["sha"]?.jsonPrimitive?.content
                    ?: return@withContext Result.failure(Exception("Could not read gist revision."))
                val body = buildJsonObject {
                    put("files", fileJson)
                }.toString()
                val (code, text) = request("PATCH", gistUrl(gistId), token, body)
                if (code in 200..299) Result.success(gistId)
                else Result.failure(Exception("GitHub ${code}: ${text.take(120)}"))
            } else {
                val body = buildJsonObject {
                    put("description", "QuaVer backup")
                    put("public", false)
                    put("files", fileJson)
                }.toString()
                val (code, text) = request("POST", "https://api.github.com/gists", token, body)
                if (code in 200..299) {
                    val id = json.parseToJsonElement(text).jsonObject["id"]?.jsonPrimitive?.content
                    if (id != null) Result.success(id)
                    else Result.failure(Exception("Gist created but no ID returned."))
                } else {
                    Result.failure(Exception("GitHub ${code}: ${text.take(120)}"))
                }
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

/** Download backup JSON from a gist. */
suspend fun gistDownload(token: String, gistId: String): Result<String> =
    withContext(Dispatchers.IO) {
        try {
            val (code, text) = request("GET", gistUrl(gistId), token)
            if (code != 200) return@withContext Result.failure(Exception("GitHub $code: gist not accessible. Check token + gist ID."))
            val files = json.parseToJsonElement(text).jsonObject["files"]?.jsonObject
                ?: return@withContext Result.failure(Exception("Gist has no files."))
            val entry = files.entries.firstOrNull { it.key.startsWith("gatver-backup") }
                ?: return@withContext Result.failure(Exception("No gatver-backup.json in that gist."))
            val content = entry.value.jsonObject["content"]?.jsonPrimitive?.content
                ?: return@withContext Result.failure(Exception("Backup file is empty."))
            Result.success(content)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
