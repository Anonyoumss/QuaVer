# AGENTS.md — QuaVer field guide for coding agents

Welcome, agent. This repository has opinions. Read this file before you touch anything.

QuaVer is a GAT Quantitative exam-prep app. It has a React/TypeScript/Vite web app, a Capacitor Android shell, a native Kotlin/Jetpack Compose Android app, an Electron desktop shell, and Firebase sync/shared visuals. The product promise is simple: **practice never loses your work, the timer behaves, and the AI has a backup plan.**

---

## 1. Non-negotiable rules

1. **Do the task. Do not expand it.** No extra pages, admin panels, analytics, tests, or refactors unless the user asks.
2. **Do not bump the version, commit, push, or create a release unless asked.** When asked to release, bump all three version places (see §9).
3. **Never deploy Firestore rules or change production data without explicit approval.** `firestore.rules` is edited in the repo; deployment is a separate, sensitive action.
4. **No secrets in git, docs, or chat.** API keys belong in `.env.local` (gitignored) or the in-app Settings field. Never print or copy values from local credential files (`*firebase-adminsdk*.json`, `.env*`, `google-services.json`).
5. **Do not break offline/local behavior.** `localStorage` (web) and `SharedPreferences` (native) are the source of truth. Network features must degrade gracefully.
6. **Report only what you checked.** If you did not run a live AI call, a browser preview, or a device build, say so.

---

## 2. Commands

```bash
# Web
npm install
npm run dev                      # Vite dev server, bind 127.0.0.1 when testing remotely
npm run build                    # tsc -b && vite build — the standard check
npm run package:appimage         # Linux AppImage -> release/

# Capacitor Android
npx cap sync android             # needs Node >= 24 (Capacitor CLI enforces this)
cd android && ./gradlew assembleDebug

# Native Android (Kotlin/Compose)
cd native-android && ./gradlew :app:assembleDebug
cd native-android && ./gradlew :app:compileDebugKotlin   # fastest compile check
```

Native builds need a JDK (17+) and an Android SDK. On this machine, `/home/nothingos/jdk` and `/home/nothingos/android-sdk` may be available; pass `JAVA_HOME`, `ANDROID_HOME`, and `PATH` explicitly if needed. Never use sudo.

CI behavior:
- Push to `main` → **Deploy to GitHub Pages** (`dist/` → Pages) and **Release AppImage + Android APK**.
- The release workflow builds `QuaVer-<version>.AppImage`, `QuaVer-debug.apk` (Capacitor), and `QuaVer-native-debug.apk` (native Compose), then publishes a GitHub Release using `package.json` version.
- Check runs with `gh run list --repo Anonyoumss/QuaVer`; watch Pages; verify the release assets and `https://anonyoumss.github.io/QuaVer/` returns 200.

There is **no automated test suite**. Use the smallest check that covers the change:
- Web logic/UI: `npm run build`.
- Native Android: `:app:compileDebugKotlin` locally, then CI for APK assembly.
- For pure text edits: reading the diff can be enough.
- Do not claim UI/device behavior you did not see.

---

## 3. Where things live

```text
src/App.tsx                 # navigation tabs, settings, autosave, AI call wiring, sync
src/components/
  FreePracticeView.tsx      # redesigned M3 Expressive free practice
  QuizRunner.tsx            # quiz flow, timer, reveal, navigator, whiteboard, iframe messages
  ExplanationPanel.tsx      # Step-by-Step + Animated Visual buttons in one row
  AnimatedVisual.tsx        # AI visual panel, versions, embed/new-tab, loading states
  AiTutorChat.tsx           # per-question persistent multi-turn chat
  FlashcardsView.tsx        # FSRS formula cards + example practice
  MathText.tsx              # KaTeX rendering, delimiter repair, renderMathHtml
  HistoryPanel.tsx, StatsCharts.tsx, ModuleDetail.tsx, ComparisonTable.tsx
  PdfReader.tsx, Whiteboard.tsx, ProgressRing.tsx, TelemetryCharts.tsx
  common/MaterialIcon.tsx, common/M3Select.tsx
src/utils/
  ai.ts                     # providers/models, rawChat, resolveAiEntries, runAiWithFallback
  visuals.ts                # buildVisualPrompt, buildVisualDoc, repairLegacyVisual, library
  quizGenerator.ts          # session builders (module, lesson, part22, mock44, diagnostic, ...)
  storage.ts                # localStorage keys, settings migration, chats, visual cache
  backend.ts                # Firebase auth, progress sync, shared visuals fetch/publish
  fsrs.ts, stats.ts, streak.ts, studyPlan.ts, feedback.ts, reminders.ts
src/data/
  quantBank.json            # 7 modules, 1,141 questions (generated — see §5)
  flashcards.json           # 294 formula cards
  initialProgress.json, motivation.ts, quotes.json
src/lib/iconCodepoints.ts   # icon name -> Material Symbols codepoint map
src/index.css               # all CSS, M3 tokens, visual + free practice styles
src/types/gat.ts            # shared TypeScript types
native-android/             # Jetpack Compose app, package com.anonyoumss.gatver
android/                    # Capacitor shell around dist/
electron/main.cjs           # desktop shell
scripts/                    # build_quant_bank.py, migrate/import scripts, parse_gat.py
firestore.rules             # security rules (not auto-deployed)
public/quant-images/        # 221 question diagrams
```

---

## 4. Product invariants (keep these or users will notice)

### Quiz + timer (`QuizRunner.tsx`, native `QuizScreen.kt`)
- **Autosave** every answer/flag/navigation change through `onAutosave` (web) or `store_upsert` (native).
- **Auto-pause only stops the timer.** Do not navigate away, show a blocking overlay, or stop saving. In the web app, auto-pause ignores focus changes inside the Animated Visual iframe (iframe posts `quaver-visual-activity`).
- **Reveal Answer freezes the timer** until the user moves to the next question.
- **Navigator tiles**: difficulty tint before reveal; green / green-correct after a correct answer; dark red after a wrong answer.
- **Reveal mode** shows the answer and explanation; answer changes are disabled after reveal.
- Native `QuizRuntimeState.autoPaused` is the lightweight timer pause. `paused` is the full user pause overlay. Do not merge them.

### AI (`src/utils/ai.ts`, `native .../ai/Ai.kt`)
- **All AI calls must go through the fallback path**: `aiText` / `aiChat` (web) and `aiText` / `aiChat` (Kotlin). Never call a single provider directly for feature logic.
- Key order = fallback order. `resolveAiEntries` filters non-empty keys, falls back to the legacy single key, and ignores unknown providers.
- Providers: `gemini`, `openai`, `anthropic`, `openrouter`, `groq`, `deepseek`. Add a provider in both `AI_PROVIDER_INFO` and `rawChat` (web) and in `AiProvider`, `providerLabel`, `defaultModelFor`, `suggestedModels`, `rawChat` (native).
- Keys stay local. Do not log keys or include them in errors.
- Gemini/Anthropic accept a `maxTokens` argument; visuals request 8192. Do not add `max_tokens` to OpenAI-compatible requests without checking model support.

### Animated visuals (`src/utils/visuals.ts`, native `Ai.kt`)
- Stored HTML runs in a sandboxed iframe (`sandbox="allow-scripts"`) on web and a WebView on Android. It must not rely on top navigation.
- `buildVisualDoc` injects KaTeX inline CSS, CDN script, pre-rendered math, and the activity postMessage. **Use replacer functions in `.replace()` calls** — the KaTeX delimiter string contains `$'`, which a string replacement expands into the rest of the document. This was a real bug; `repairLegacyVisual` cleans old broken stored docs.
- The prompt is **Material 3 Expressive**: light teal tonal palette, rounded cards, pill buttons, 6–8 detailed steps, interactive sandbox, transform/opacity-only motion. **Purple/violet/indigo/magenta backgrounds are explicitly forbidden** (`#7c3aed`, `#8b5cf6`, `#a855f7`, etc.). Do not reintroduce purple gradients in the prompt or in `.visual-*` CSS.
- Shared library path: `quaver_visuals/{questionId}/versions/{versionId}`; public read, authenticated create. Local cache key: `quaver_ai_visuals_v1`. Publishing fails without deployed rules — show a clear note, do not crash.
- Never inject unescaped AI HTML into the main document. Iframe/WebView only.

### Math (`src/components/MathText.tsx`, native `MathText.kt`)
- Web formulas are rendered with KaTeX. `$...$`, `$$...$$`, `\(...\)`, `\[...\]` are supported, plus delimiter repair for malformed legacy strings. `quantBank.json` was cleaned for bad `$` sequences — do not reintroduce raw escaped dollars.
- Inside SVG `<text>`, use plain Unicode (e.g. `60°`, `×`, `−`), not LaTeX.

### Free Practice (`FreePracticeView.tsx`, `FreePracticeScreen.kt`)
- Instant feedback on submit; correct answers remove the mistake record, wrong answers record a mistake.
- Filters: status (all/mistakes/unsolved/solved), level, topic, format, search. Sort: hardest → easiest.
- Keep the navigator legend and status colours in sync with quiz navigator colours.
- Native free practice should call `app.store.recordMistake` and `app.updateStreak()` on submit.

### Storage + sync (`storage.ts`, `backend.ts`, `Store.kt`)
- Local-first. Every feature must work offline except explicit AI calls, Firebase sync, and shared visuals.
- Settings migration in `loadSettings` folds legacy single key into `aiKeys` and fixes old model names. Preserve migrations when adding fields.
- Export/import bundle (`ExportBundle`, version 2) includes profile, attempts, mistakes, plan, paused quizzes, FSRS cards, AI chats, and AI visuals. Add new persisted data to export/import too.
- Native `AppSettings` must stay Kotlin-serializable with defaults so old JSON still decodes (`ignoreUnknownKeys = true`, `explicitNulls = false`).

---

## 5. Data files

- `src/data/quantBank.json` is generated from source material by scripts in `scripts/`. Prefer fixing a script and regenerating over hand-editing 1,141 entries. If a one-off data fix is necessary, keep it minimal and preserve the schema.
- Question fields include: `id`, `moduleId`, `type` (`mcq` | `comparison`), `promptText`, `promptHtml`, `choices[{label,text}]`, `correctLabel`, `explanation`, `explanationSteps[]`, `note`, `imageUrl`, `topic` (`foundations|algebra|geometry|data_analysis|logic`), `problemTypes[]`, `comparisonStem/Value1/Value2`, `lesson`, `lessonTitle`, `difficulty`.
- Diagrams live in `public/quant-images/`; paths are relative so they work on Pages, AppImage, and Capacitor.
- `flashcards.json` holds 294 formula cards. `fan`/`initialStatus` fields come from imported progress data.

---

## 6. Web conventions

- TypeScript strict; functional components with hooks; no new state libraries.
- Styling is hand-written CSS in `src/index.css` using `--md-sys-color-*` tokens. Prefer classes + tokens over hardcoded hex in JSX. Existing classes: `.card`, `.btn`, `.btn-primary`, `.btn-tonal`, `.btn-ghost`, `.chip`, `.fp-*`, `.visual-*`.
- **Icons:** `MaterialIcon` renders `ICON_CODEPOINTS[name]`; unknown names render the raw text name. Check `src/lib/iconCodepoints.ts` before using a new icon. Known useful icons include `tune`, `search`, `close`, `check_circle`, `skip_next`, `chevron_left/right`, `play_arrow`, `refresh`, `auto_awesome`, `verified`, `open_in_new`, `vpn_key`, `visibility`, `visibility_off`, `delete`, `add`, `error`, `lightbulb`, `auto_stories`, `psychology`, `send`. There is no `filter_list`, `arrow_forward`, `expand_more`, `animation`, or `replay` in the map.
- Motion uses `motion/react` (`motion`, `AnimatePresence`); do not add another animation library.
- `capturePhase`/iframe messages: quiz ignores blur/focus auto-pause while the visual iframe has focus.
- Keep `dist/` and `native-android/.kotlin/` out of commits. `release/` is build output.
- Git remotes: `github` → `https://github.com/Anonyoumss/QuaVer.git`, branch `main`. `origin` may point to a local mirror; use `git push github main` when the user asks to publish.

---

## 7. Native Android conventions (`native-android/`)

- Kotlin + Jetpack Compose + Material 3, package `com.anonyoumss.gatver`, `applicationId com.anonyoumss.quaver`. Single activity (`MainActivity`), state holder `GatAppState` in `ui/AppRoot.kt`.
- Screens are simple composables in `ui/`; navigation is a sealed `Screen` interface. No Navigation Compose.
- Persistence is `data/Store.kt` (SharedPreferences + kotlinx.serialization).
- **Material color gotcha:** the custom `ColorScheme` in `ui/Theme.kt` does not define `successContainer` / `onSuccessContainer`. Using `MaterialTheme.colorScheme.successContainer` will not compile. Use the success palette literals (`Color(0xFFC4EED7)` / `Color(0xFF0A3D24)`) or extend the theme properly first.
- Icons come from `ui/Icon.kt` codepoint map. Add a codepoint to `Icons`/`byName` if you need a new Material Symbol; do not assume any icon name exists in the bundled font.
- Math rendering uses `ui/MathText.kt` (jlatexmath). AI text may contain `$...$`; pass through `MathText`.
- `AndroidViewWeb` renders AI visuals in a WebView with JavaScript enabled and KaTeX injected from CDN. Do not enable file access.
- Native AI lives in `ai/Ai.kt` and must mirror the web provider/fallback behavior. `SettingsScreen.kt` manages the key list (`aiKeys`), provider chips, suggested models, reorder/delete/test.
- Build check: `./gradlew :app:compileDebugKotlin` (with `JAVA_HOME`/`ANDROID_HOME` set). APK assembly runs in CI.

---

## 8. Definition of done

- The exact requested behavior exists; no drive-by changes.
- `npm run build` passes for any web change; native compile passes for Kotlin changes.
- No secrets added; no production data touched; no version bump unless asked.
- If UI changed: state clearly that you did not visually inspect it unless you actually did.
- If you pushed: verify workflows/artifacts if release/deploy was requested.
- Final answer: what changed, what you checked, what you could not check.

---

## 9. Release checklist (only when asked)

1. Bump the version in **three** places:
   - `package.json` (`version`)
   - `android/app/build.gradle` (`versionName`, increment `versionCode`)
   - `native-android/app/build.gradle.kts` (`versionName`, increment `versionCode`)
2. Run `npm run build`; run native `:app:compileDebugKotlin`.
3. Update any docs that quote the version or asset names (e.g. `README.md` download section).
4. Commit and push to `github main`. The push triggers both **Deploy to GitHub Pages** and **Release AppImage + Android APK**.
5. If a release is not wanted, cancel the release workflow; otherwise wait for it and verify the GitHub Release assets (`QuaVer-<version>.AppImage`, `QuaVer-debug.apk`, `QuaVer-native-debug.apk`) and the Pages URL.
6. Never write new credentials into the repo to make CI pass.

---

## 10. Known limitations (do not pretend otherwise)

- No unit/E2E test suite; verification is build + targeted manual checks.
- Firestore rules for shared visuals are in `firestore.rules` but deployment is manual.
- Native Android does not yet have Firebase sync or the shared visual library; it has local persistence, AI fallback, tutor chat, and AI visuals.
- AI generation quality depends on the user's provider/model and quota. The prompt enforces M3 Expressive and no-purple defaults, but models can still drift.
- `src/App.tsx` still contains legacy strings mentioning GitHub Gist sync in a couple of UI descriptions; actual sync is Firebase (`src/utils/backend.ts`). Do not build new features on the stale copy.
