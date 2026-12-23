package com.anonyoumss.gatver.ui

import android.content.Context
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.anonyoumss.gatver.ai.testAiConnection
import com.anonyoumss.gatver.data.*
import com.anonyoumss.gatver.reminder.Reminder
import kotlinx.coroutines.launch
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.json.Json

private val GEMINI_MODELS = listOf(
    "gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash",
    "gemini-3.1-pro-preview", "gemini-3-flash-preview",
    "gemini-flash-latest", "gemini-pro-latest",
)
private val OPENAI_MODELS = listOf("gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "o4-mini")

private enum class Section { Appearance, Quiz, Profile, Ai, Reminders, Backup, Sync, About }

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(app: GatAppState) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var settings by remember { mutableStateOf(app.settings) }
    var section by remember { mutableStateOf<Section?>(null) }

    // shared field state (survives section switches)
    var nameInput by remember { mutableStateOf(app.profile?.displayName ?: "") }
    var aiKey by remember { mutableStateOf(settings.aiApiKey) }
    var testResult by remember { mutableStateOf<String?>(null) }
    var testing by remember { mutableStateOf(false) }
    var importMsg by remember { mutableStateOf<String?>(null) }
    var gistToken by remember { mutableStateOf(settings.githubToken) }
    var gistId by remember { mutableStateOf(settings.githubGistId) }
    var syncMsg by remember { mutableStateOf<String?>(null) }
    var syncLoading by remember { mutableStateOf(false) }
    var notifDenied by remember { mutableStateOf(false) }

    // System back inside a settings sub-page returns to the menu.
    BackHandler(enabled = section != null) { section = null }

    fun persist() { app.saveSettings(settings) }

    val notifPermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            Reminder.schedule(context)
        } else {
            notifDenied = true
            settings = settings.copy(remindersEnabled = false)
            persist()
        }
    }

    val importLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            importMsg = try {
                val text = context.contentResolver.openInputStream(uri)?.bufferedReader()?.readText() ?: ""
                importBackup(context, app, text)
                "Backup imported successfully."
            } catch (e: Exception) { "Import failed: ${e.message}" }
            app.refresh()
        }
    }

    if (section == null) {
        SettingsMenu(onOpen = { section = it })
        return
    }

    // ---- detail pane with back navigation (Tomato settings sub-screen) ----
    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            FilledTonalIconButton(onClick = { section = null }) {
                MaterialIcon(Icons.byName("arrow_back") ?: 0, sizeSp = 20)
            }
            Spacer(Modifier.width(10.dp))
            Text(
                when (section) {
                    Section.Appearance -> "Appearance"
                    Section.Quiz -> "Quiz Defaults"
                    Section.Profile -> "Profile"
                    Section.Ai -> "AI Features"
                    Section.Reminders -> "Reminders"
                    Section.Backup -> "Backup & Sync"
                    Section.Sync -> "GitHub Backup"
                    Section.About -> "About"
                    null -> ""
                },
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.weight(1f))
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            when (section) {
                Section.Appearance -> {
                    item {
                        DetailCard {
                            Text("Theme", style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(8.dp))
                            ThemeMode.entries.forEach { t ->
                                OptionRow(
                                    icon = when (t) {
                                        ThemeMode.system -> "brightness_auto"
                                        ThemeMode.light -> "light_mode"
                                        ThemeMode.dark -> "dark_mode"
                                    },
                                    title = when (t) {
                                        ThemeMode.system -> "System"
                                        ThemeMode.light -> "Light"
                                        ThemeMode.dark -> "Dark"
                                    },
                                    subtitle = when (t) {
                                        ThemeMode.system -> "Follow device setting"
                                        ThemeMode.light -> "Always light"
                                        ThemeMode.dark -> "Always dark"
                                    },
                                    selected = settings.theme == t,
                                ) {
                                    settings = settings.copy(theme = t); persist()
                                }
                            }
                        }
                    }
                    item {
                        DetailCard {
                            Text("Palette", style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                ColorPalette.entries.forEach { p ->
                                    FilterChip(selected = settings.palette == p, onClick = {
                                        settings = settings.copy(palette = p); persist()
                                    }, label = { Text(when (p) {
                                        ColorPalette.teal -> "Teal"; ColorPalette.ocean -> "Ocean"; ColorPalette.slate -> "Slate"
                                    }) })
                                }
                            }
                        }
                    }
                }

                Section.Quiz -> {
                    item {
                        DetailCard {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("Timed mode", fontWeight = FontWeight.Medium)
                                    Text("1 minute per question, auto-pause when idle",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Switch(checked = settings.timedMode, onCheckedChange = {
                                    settings = settings.copy(timedMode = it); persist()
                                })
                            }
                        }
                    }
                }

                Section.Profile -> {
                    item {
                        DetailCard {
                            OutlinedTextField(
                                value = nameInput,
                                onValueChange = { nameInput = it },
                                label = { Text("Display name (optional)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp),
                                modifier = Modifier.padding(top = 8.dp)) {
                                OutlinedButton(onClick = {
                                    val p = app.profile ?: UserProfile(createdAt = java.time.Instant.now().toString())
                                    app.profile = p.copy(displayName = nameInput.ifBlank { null })
                                    app.store.profile = app.profile
                                }) { Text("Save") }
                                Text("Device: ${app.store.deviceId()}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.align(Alignment.CenterVertically))
                            }
                        }
                    }
                }

                Section.Ai -> {
                    item {
                        DetailCard {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                AiProvider.entries.forEach { p ->
                                    FilterChip(selected = settings.aiProvider == p, onClick = {
                                        settings = settings.copy(aiProvider = p,
                                            aiModel = if (p == AiProvider.gemini) "gemini-4-hydrogen" else "gpt-4o-mini")
                                        persist()
                                    }, label = { Text(if (p == AiProvider.gemini) "Gemini" else "OpenAI") })
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            val models = if (settings.aiProvider == AiProvider.gemini) GEMINI_MODELS else OPENAI_MODELS
                            var modelExpanded by remember { mutableStateOf(false) }
                            ExposedDropdownMenuBox(expanded = modelExpanded, onExpandedChange = { modelExpanded = it }) {
                                OutlinedTextField(
                                    value = settings.aiModel,
                                    onValueChange = {},
                                    readOnly = true,
                                    label = { Text("Model") },
                                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(modelExpanded) },
                                    modifier = Modifier.fillMaxWidth().menuAnchor(),
                                )
                                ExposedDropdownMenu(expanded = modelExpanded, onDismissRequest = { modelExpanded = false }) {
                                    models.forEach { m ->
                                        DropdownMenuItem(text = { Text(m) }, onClick = {
                                            settings = settings.copy(aiModel = m); persist(); modelExpanded = false
                                        })
                                    }
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = aiKey,
                                onValueChange = { aiKey = it },
                                label = { Text("API key (stored locally only)") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                                Button(onClick = {
                                    settings = settings.copy(aiApiKey = aiKey.trim()); persist()
                                }) { Text("Save Key") }
                                OutlinedButton(
                                    onClick = {
                                        testing = true; testResult = null
                                        scope.launch {
                                            testResult = testAiConnection(settings.copy(aiApiKey = aiKey.trim()))
                                                ?: "Connection OK"
                                            testing = false
                                        }
                                    },
                                    enabled = !testing && aiKey.isNotBlank(),
                                ) {
                                    if (testing) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                                    else Text("Test")
                                }
                            }
                            testResult?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall,
                                    color = if (it == "Connection OK") MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.error,
                                    modifier = Modifier.padding(top = 6.dp))
                            }
                        }
                    }
                }

                Section.Reminders -> {
                    item {
                        DetailCard {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                MaterialIcon(Icons.byName("notifications") ?: 0, sizeSp = 20,
                                    tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text("Daily study reminder", fontWeight = FontWeight.Medium)
                                    Text("A motivational nudge at 7 PM — paused tests, streaks, and study plans",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Switch(
                                    checked = settings.remindersEnabled,
                                    onCheckedChange = { enable ->
                                        if (enable) {
                                            if (Build.VERSION.SDK_INT >= 33 &&
                                                context.checkSelfPermission(
                                                    android.Manifest.permission.POST_NOTIFICATIONS
                                                ) != android.content.pm.PackageManager.PERMISSION_GRANTED
                                            ) {
                                                notifPermission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
                                            } else {
                                                settings = settings.copy(remindersEnabled = true); persist()
                                                Reminder.schedule(context)
                                            }
                                        } else {
                                            settings = settings.copy(remindersEnabled = false); persist()
                                            Reminder.cancel(context)
                                        }
                                    },
                                )
                            }
                            if (notifDenied) {
                                Text(
                                    "Notifications are blocked for QuaVer. Enable them in system Settings → Apps → QuaVer → Notifications.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.padding(top = 8.dp),
                                )
                            }
                        }
                    }
                }

                Section.Backup -> {
                    item {
                        DetailCard {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { exportBackup(context, app) }, modifier = Modifier.weight(1f)) {
                                    MaterialIcon(Icons.byName("download") ?: 0, sizeSp = 18)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Export")
                                }
                                OutlinedButton(onClick = { importLauncher.launch(arrayOf("application/json", "text/plain", "*/*")) },
                                    modifier = Modifier.weight(1f)) {
                                    MaterialIcon(Icons.byName("upload") ?: 0, sizeSp = 18)
                                    Spacer(Modifier.width(6.dp))
                                    Text("Import")
                                }
                            }
                            importMsg?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 6.dp))
                            }
                            Spacer(Modifier.height(8.dp))
                            Text("Data stays on this device. Export creates a single quaver-backup.json with profile, streak, history, mistakes, and plan.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }

                Section.Sync -> {
                    item {
                        DetailCard {
                            OutlinedTextField(
                                value = gistToken,
                                onValueChange = { gistToken = it },
                                label = { Text("GitHub token (gist scope)") },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = gistId,
                                onValueChange = { gistId = it },
                                label = { Text("Gist ID (leave empty to create)") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                                Button(onClick = {
                                    settings = settings.copy(githubToken = gistToken.trim(), githubGistId = gistId.trim())
                                    persist()
                                }, modifier = Modifier.weight(1f)) { Text("Save") }
                                OutlinedButton(
                                    onClick = {
                                        if (gistToken.isBlank()) { syncMsg = "Add a GitHub token first."; return@OutlinedButton }
                                        syncLoading = true; syncMsg = null
                                        scope.launch {
                                            val res = com.anonyoumss.gatver.sync.gistUpload(
                                                gistToken.trim(), gistId.trim(), buildBackupJson(app))
                                            res.onSuccess { id ->
                                                gistId = id
                                                settings = settings.copy(githubToken = gistToken.trim(), githubGistId = id)
                                                persist()
                                                syncMsg = "Backup uploaded to gist $id"
                                            }
                                            res.onFailure { syncMsg = "Upload failed: ${it.message}" }
                                            syncLoading = false
                                        }
                                    },
                                    enabled = !syncLoading,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    if (syncLoading) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                                    else MaterialIcon(Icons.byName("upload") ?: 0, sizeSp = 16)
                                    Spacer(Modifier.width(4.dp))
                                    Text("Upload")
                                }
                                OutlinedButton(
                                    onClick = {
                                        if (gistToken.isBlank() || gistId.isBlank()) { syncMsg = "Need token + gist ID to download."; return@OutlinedButton }
                                        syncLoading = true; syncMsg = null
                                        scope.launch {
                                            val res = com.anonyoumss.gatver.sync.gistDownload(gistToken.trim(), gistId.trim())
                                            res.onSuccess { content ->
                                                try {
                                                    importBackup(context, app, content)
                                                    app.refresh()
                                                    syncMsg = "Backup downloaded and imported."
                                                } catch (e: Exception) { syncMsg = "Import failed: ${e.message}" }
                                            }
                                            res.onFailure { syncMsg = "Download failed: ${it.message}" }
                                            syncLoading = false
                                        }
                                    },
                                    enabled = !syncLoading,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    MaterialIcon(Icons.byName("download") ?: 0, sizeSp = 16)
                                    Spacer(Modifier.width(4.dp))
                                    Text("Download")
                                }
                            }
                            syncMsg?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 6.dp))
                            }
                        }
                    }
                }

                Section.About -> {
                    item {
                        // About spans the full width — no card constraint
                        Column(
                            Modifier.fillMaxWidth().padding(vertical = 24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Box(
                                Modifier.size(88.dp).clip(RoundedCornerShape(24.dp))
                                    .background(MaterialTheme.colorScheme.primaryContainer),
                                contentAlignment = Alignment.Center,
                            ) {
                                MaterialIcon(Icons.byName("school") ?: 0, sizeSp = 44,
                                    tint = MaterialTheme.colorScheme.onPrimaryContainer)
                            }
                            Spacer(Modifier.height(16.dp))
                            Text("QuaVer", style = MaterialTheme.typography.headlineMedium,
                                fontWeight = FontWeight.Bold)
                            Text("v${appVersion(context)} · GAT Quantitative Studio",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(20.dp))
                            DetailCard(Modifier.fillMaxWidth()) {
                                AboutRow("Questions", "${Bank.allQuestions.size} across ${Bank.modules.size} modules")
                                AboutRow("Format", "22-question sections · 44-question mocks")
                                AboutRow("Storage", "100% offline — data stays on this device")
                                AboutRow("Device ID", app.store.deviceId())
                                AboutRow("Streak", "${app.profile?.streakDays ?: 0} days")
                            }
                        }
                    }
                }

                null -> {}
            }
        }
    }
}

// ---------- menu ----------

@Composable
private fun SettingsMenu(onOpen: (Section) -> Unit) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        item {
            Text("Settings", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(bottom = 8.dp))
        }
        item { SettingsRow("palette", "Appearance", "Theme and color palette") { onOpen(Section.Appearance) } }
        item { SettingsRow("timer", "Quiz Defaults", "Timed or untimed practice") { onOpen(Section.Quiz) } }
        item { SettingsRow("edit", "Profile", "Display name and device ID") { onOpen(Section.Profile) } }
        item { SettingsRow("auto_awesome", "AI Features", "Gemini / OpenAI hints and plans") { onOpen(Section.Ai) } }
        item { SettingsRow("notifications", "Reminders", "Daily motivational study nudge") { onOpen(Section.Reminders) } }
        item { SettingsRow("download", "Backup & Sync", "Export or import your data") { onOpen(Section.Backup) } }
        item { SettingsRow("sync", "GitHub Backup", "Sync via private GitHub Gist") { onOpen(Section.Sync) } }
        item { SettingsRow("info", "About", "Version and app info") { onOpen(Section.About) } }
    }
}

/** Tomato-style segmented list row: icon + title + subtitle + chevron. */
@Composable
private fun SettingsRow(icon: String, title: String, subtitle: String, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier.size(40.dp).clip(CircleShape)
                .background(MaterialTheme.colorScheme.secondaryContainer),
            contentAlignment = Alignment.Center,
        ) {
            MaterialIcon(Icons.byName(icon) ?: 0, sizeSp = 20,
                tint = MaterialTheme.colorScheme.onSecondaryContainer)
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(subtitle, style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        MaterialIcon(Icons.byName("chevron_right") ?: 0, sizeSp = 20,
            tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Selectable row with leading icon — used for theme options. */
@Composable
private fun OptionRow(
    icon: String, title: String, subtitle: String,
    selected: Boolean, onClick: () -> Unit,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(
                if (selected) MaterialTheme.colorScheme.secondaryContainer
                else Color.Transparent
            )
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        MaterialIcon(Icons.byName(icon) ?: 0, sizeSp = 22,
            tint = if (selected) MaterialTheme.colorScheme.onSecondaryContainer
            else MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.Medium)
            Text(subtitle, style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (selected) {
            MaterialIcon(Icons.byName("check_circle") ?: 0, sizeSp = 20,
                tint = MaterialTheme.colorScheme.primary)
        } else {
            MaterialIcon(Icons.byName("radio_button_unchecked") ?: 0, sizeSp = 20,
                tint = MaterialTheme.colorScheme.outlineVariant)
        }
    }
}

@Composable
private fun DetailCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Card(modifier = modifier, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(16.dp), content = content)
    }
}

@Composable
private fun AboutRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(label, Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodyMedium)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

private fun appVersion(context: Context): String = try {
    val pInfo = context.packageManager.getPackageInfo(context.packageName, 0)
    pInfo.versionName ?: "1.0"
} catch (e: Exception) { "1.0" }

fun importBackup(context: Context, app: GatAppState, text: String) {
    val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
    val root = json.parseToJsonElement(text)
    val obj = root as? kotlinx.serialization.json.JsonObject ?: throw IllegalArgumentException("Invalid backup file")
    obj["profile"]?.let {
        app.profile = json.decodeFromJsonElement(UserProfile.serializer(), it)
        app.store.profile = app.profile
    }
    obj["attempts"]?.let {
        app.attempts = json.decodeFromJsonElement(
            kotlinx.serialization.builtins.ListSerializer(QuizAttempt.serializer()), it)
        app.store.attempts = app.attempts
    }
    obj["mistakes"]?.let { el ->
        // Web backups store mistakes as {questionId: record}; older native
        // backups used a plain array.
        app.mistakes = when (el) {
            is kotlinx.serialization.json.JsonObject ->
                json.decodeFromString<Map<String, MistakeRecord>>(el.toString())
                    .map { (k, v) -> k to v.copy(questionId = k) }
                    .toMap()
            else -> json.decodeFromJsonElement(
                kotlinx.serialization.builtins.ListSerializer(MistakeRecord.serializer()), el)
                .associateBy { it.questionId }
        }
        app.store.mistakes = app.mistakes
    }
    obj["plan"]?.let {
        if (it is kotlinx.serialization.json.JsonNull) {
            app.plan = null; app.store.plan = null
        } else {
            app.plan = json.decodeFromJsonElement(StudyPlan.serializer(), it)
            app.store.plan = app.plan
        }
    }
    obj["pausedQuizzes"]?.let {
        runCatching {
            app.pausedQuizzes = json.decodeFromJsonElement(
                kotlinx.serialization.builtins.ListSerializer(PausedQuizState.serializer()), it)
            app.store.pausedQuizzes = app.pausedQuizzes
        }
    }
    obj["fsrsCards"]?.let {
        runCatching {
            app.fsrsCards = json.decodeFromString<Map<String, FsrsCard>>(it.toString())
            app.store.fsrsCards = app.fsrsCards
        }
    }
    app.refresh()
}
