<div align="center">

# QuaVer

### The GAT Quantitative prep app that started as “just a question bank” and got completely out of hand.

**1,207 question entries (916 unique). 245 diagrams. 294 formula cards. 6 AI providers with automatic fallback. A spaced-repetition engine, an animated visual lab, a study planner, and three platforms — all wrapped in Material 3 Expressive.**

[![Deploy](https://github.com/Anonyoumss/QuaVer/actions/workflows/deploy.yml/badge.svg)](https://github.com/Anonyoumss/QuaVer/actions/workflows/deploy.yml)
[![Release](https://github.com/Anonyoumss/QuaVer/actions/workflows/release.yml/badge.svg)](https://github.com/Anonyoumss/QuaVer/actions/workflows/release.yml)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Version](https://img.shields.io/badge/version-2.2.0-00696d)](https://github.com/Anonyoumss/QuaVer/releases/latest)

**[Open QuaVer](https://anonyoumss.github.io/QuaVer/)** · **[Download v2.2.0](https://github.com/Anonyoumss/QuaVer/releases/latest)** · **[Report a bug](https://github.com/Anonyoumss/QuaVer/issues)**

</div>

---

> “I’ll just put the questions in a spreadsheet,” I said.
>
> Three platforms, six AI providers, a spaced-repetition scheduler, a whiteboard, an animated visual lab and 1,141 questions later, the spreadsheet has a build pipeline.

---

## The press release nobody asked for

**FOR IMMEDIATE RELEASE — Somewhere between a whiteboard and a compiler**

A study app that refuses to let you lose progress, refuses to stay in one tab, and refuses to depend on a single AI key today announced that it has become a complete quantitative prep studio.

QuaVer turns GAT Quantitative practice into a calm, fast, slightly addictive system: untimed free practice with instant feedback, official-shape 22-question sections, 44-question mocks, a diagnostic test, a mistake notebook that remembers everything, FSRS-powered flashcards, a study planner that actually changes when you do, and an AI tutor that lives next to the question.

When one AI provider hits its limit, QuaVer quietly moves to the next key. When you switch tabs, auto-pause stops only the timer and keeps your work. When you reveal an answer, the timer freezes. When the page needs a step-by-step explanation, the AI draws it, animates it, writes the formulas in KaTeX, and publishes it so the next student can use it too.

> **Analysts are baffled.** One analyst, who asked not to be named because they were busy doing a past paper, said: “It is offline-first, it has a native Android app, and the buttons are pill-shaped. I have no further questions.”

*The features are real. The funding round is not. There was no funding round. There was coffee.*

---

## What QuaVer actually is

QuaVer is a **GAT Quantitative** (Qiyas-style) exam-prep app for web, Linux desktop, and Android. It combines real exam-shaped practice, honest analytics, spaced repetition, and a multi-provider AI layer that keeps working when a free tier runs dry.

It is built for the student who opens the app at 11 PM with 20 minutes left, and for the student who wants a full 44-question mock on a Saturday morning.

### The numbers (measured in the repo, not in a pitch deck)

| Thing | Count |
|---|---:|
| Modules | 8 |
| Questions | 1,207 entries (916 unique) |
| Topic mix | Arithmetic 143 · Algebra 372 · Geometry 277 · Data Analysis 161 · Logic 237 |
| Worked diagrams | 221 |
| Formula flashcards | 294 |
| AI providers with fallback | 6 |
| Expected Questions module | 49 curated leak items, 15 clean diagrams, 49 original reference images |
| Platforms | Web (PWA), Linux AppImage, Android (Capacitor + native Compose) |
| Current version | 2.2.0 |

---

## The story, told in five acts

### Act I — The question bank
It began with a simple goal: every question in one place, with correct LaTeX, clean choices, and no missing diagrams. The bank was assembled and normalised by scripts in `scripts/`, and 221 questions got their own diagrams. The result: a 1,141-question quantitative bank (now 1,190 entries with the Expected Questions module) with topic tags, difficulty levels, comparison items, explanation steps, and exam-shaped splits.

### Act II — The engine grows teeth
A question bank is a library. A quiz engine is a gym. QuaVer learned to build **22-question Qiyas-style sections** (25 minutes, official topic mix), **44-question full mocks** (50 minutes), a **diagnostic test** that samples every lesson, a **Free Practice** mode with instant feedback, **mistake quizzes**, and a **Test Night Review** that hunts your weakest and least-practiced items.

Then came the details that separate a demo from a tool:
- **Reveal Answer** pauses the timer and keeps it paused until you move on.
- **Auto-pause** stops only the timer. It never kicks you out. Your answers keep saving.
- **Everything autosaves** as you go, so a browser crash is an inconvenience, not a tragedy.
- **The navigator** shows difficulty before you reveal and green/dark red after.

### Act III — Memory, not cramming
Flashcards are scheduled with **FSRS**, not vibes. Every question you answer updates a memory card. Due cards appear when they should, and weak cards come back sooner. A study planner distributes passes, sections, and mocks from your exam date, then ticks off tasks automatically as you finish attempts. Streaks, daily reminders, quotes on pause, and a whiteboard for scratch work keep the habit alive.

### Act IV — The AI gets a safety net
One API key is a single point of failure. QuaVer treats AI keys like a relay team: add multiple keys and providers in Settings (Gemini, OpenAI, Claude, OpenRouter, Groq, DeepSeek). QuaVer tries them from top to bottom. If one hits its quota, the next one takes the baton. A multi-turn tutor chat remembers the conversation, explains in steps, and renders math with KaTeX.

Then the animations got ambitious. The Animated Visual button asks the AI for a full interactive HTML lesson in **Material 3 Expressive** style: light tonal surfaces, rounded cards, pill controls, real objects from the question, 6–8 detailed steps, an interactive sandbox, auto-play, and transform-only motion for smooth frame rates. No purple AI-template gradients. Purple was banned by name. Every generated version is saved, versioned, and shared through Firestore so other students get the same visual — and anyone can generate a new version without losing the old ones.

### Act V — It leaves the browser
The same app ships as:
- **Web / PWA** on GitHub Pages, installable and offline-ready.
- **Linux desktop** as an Electron AppImage.
- **Android** two ways: a Capacitor build that packages the exact web app, and a fully native Jetpack Compose app with the same question bank, FSRS, planner, AI fallback, tutor chat, and animated visuals.

All three are built by GitHub Actions on every push to `main`. A push produces a Pages deploy and a GitHub Release with the AppImage and both APKs.

---

## Feature tour

### Practice that respects your time
- **Free Practice redesign** — progress hero, tonal filter chips (status, level, topic, format), search, instant answer feedback, step-by-step solution cards, and a colour-coded navigator with legend.
- **Exam-shaped sessions** — 22-question sections (25 min) and 44-question mocks (50 min), timed or untimed.
- **Diagnostic test** — samples every lesson so no topic hides from you.
- **Mistake notebook** — logs every miss, counts repeats, and launches a review quiz.
- **Test Night Review** — 24 questions weighted to your weakest and least-practiced items.
- **Reveal mode with timer freeze**, flags, whiteboard, pause screen with real saving.
- **Auto-pause that only pauses the timer** — switch tabs, come back, keep going.

### AI without a single point of failure
- **Six providers**: Google Gemini, OpenAI, Anthropic Claude, OpenRouter, Groq, DeepSeek.
- **Ordered key fallback** in Settings: add as many keys as you like; the next one is used when one fails or hits its limit.
- **AI Tutor chat** per question, multi-turn and persistent, with KaTeX rendering.
- **AI hints** before revealing and detailed step-by-step explanations after.
- **Mistake Story** on results: a short narrative about the patterns behind your misses.
- **Animated Visuals** in Material 3 Expressive style with a shared version library.
- **AI study plans** and connection tester. Keys stay on your device.

### Memory and planning
- **FSRS flashcards** (294 formula cards plus question cards), due-only mode, chapter filter, and practice-due quizzes.
- **Adaptive study plan** from your exam date, with automatic task check-off and AI planning.
- **Streaks, reminders, session milestones**, and export/import of your data.

### Analytics that tell you what to do next
Animated charts for accuracy trend, module mastery, practice volume by topic, question-type split, mistakes heatmap, day/week/month views, and per-question history. Every finished attempt is stored with full review and a one-click retake.

### Design that behaves
- **Material 3 Expressive** layout, tonal surfaces, springy motion, pill buttons.
- **Three palettes** (Teal, Ocean, Slate) × System / Light / Dark.
- **Bundled fonts** and **Material Symbols Rounded** icons — no network needed for the UI.
- **KaTeX math rendering** everywhere, including AI-generated lessons.

---

## Screenshots

| Modules & Mastery | Statistics | Previous Tests |
|---|---|---|
| ![Modules](docs/screenshots/modules.png) | ![Statistics](docs/screenshots/stats.png) | ![Previous Tests](docs/screenshots/history.png) |

| Mistakes | Settings |
|---|---|
| ![Mistakes](docs/screenshots/mistakes.png) | ![Settings](docs/screenshots/settings.png) |

---

## How it works

```mermaid
flowchart LR
    SRC["Source data + scripts/"] --> BANK["quantBank.json (1,141 Qs) + 221 diagrams"]
    BANK --> ENGINE["Quiz Engine (Free Practice / Sections / Mocks / Diagnostic / FSRS)"]
    ENGINE --> STORE["Local storage (attempts, mistakes, plan, chats, visuals)"]
    STORE --> STATS["Analytics & History"]
    STORE --> SYNC["Firebase sync + shared visuals"]
    ENGINE --> AI["AI layer: 6 providers, key fallback"]
    AI --> TUTOR["Tutor chat, hints, explanations, animated visuals"]
    SYNC --> FIRE["Firestore (progress + quaver_visuals)"]
```

### Project map

```text
src/
  App.tsx                  # tabs, state, autosave, cloud sync, settings UI
  components/
    FreePracticeView.tsx   # M3 Expressive free practice studio
    QuizRunner.tsx         # quiz engine UI, timer, reveal, navigator
    ExplanationPanel.tsx   # step-by-step + Animated Visual launch row
    AnimatedVisual.tsx     # versioned AI lessons, embed/new tab
    AiTutorChat.tsx        # persistent multi-turn chat
    FlashcardsView.tsx     # FSRS cards + example practice
    MathText.tsx           # KaTeX renderer + delimiter repair
    ...                    # stats, history, planner, reader, whiteboard, etc.
  lib/iconCodepoints.ts    # Material Symbols codepoints (only known names render)
  utils/
    ai.ts                  # providers, rawChat, resolveAiEntries, runAiWithFallback
    visuals.ts             # prompt, doc builder, repair, shared visual library
    quizGenerator.ts       # builds every session shape
    storage.ts             # localStorage persistence + chat/visual caches
    backend.ts             # Firebase auth, sync, shared visuals
    studyPlan.ts           # planner generation + auto check-off
    fsrs.ts, stats.ts, streak.ts, feedback.ts, reminders.ts
  data/
    quantBank.json         # question bank (generated)
    flashcards.json        # formula cards
native-android/            # Jetpack Compose app (Kotlin)
android/                   # Capacitor wrapper around dist/
electron/                  # Electron desktop shell
scripts/                   # bank builders, parsers, import scripts
firestore.rules            # Firestore security rules (deploy manually)
.github/workflows/         # Pages deploy + multi-platform release
```

---

## Download & run

### Use it now
- **Web:** https://anonyoumss.github.io/QuaVer/
- **Latest release:** https://github.com/Anonyoumss/QuaVer/releases/latest
  - `QuaVer-2.2.0.AppImage` — Linux desktop
  - `QuaVer-debug.apk` — Android (Capacitor web build)
  - `QuaVer-native-debug.apk` — Android (native Compose build)

### Local development

```bash
git clone https://github.com/Anonyoumss/QuaVer.git
cd QuaVer
npm install
cp .env.example .env.local   # optional: preconfigure an AI key
npm run dev                  # http://localhost:5173
npm run build                # typecheck + production build
```

Optional environment variables (see `.env.example`): `VITE_GEMINI_API_KEY` plus Firebase web config keys for sync. Anything saved in Settings wins over the env fallback.

### Desktop AppImage

```bash
npm run package:appimage
# output: release/QuaVer-<version>.AppImage
```

### Android

```bash
# Capacitor (web app in a native shell)
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug

# Native Compose app (needs JDK 17+ and Android SDK 36)
cd native-android && ./gradlew :app:assembleDebug
```

---

## AI setup

1. Open **Settings → AI Features**.
2. Add a key and choose its provider and model. Repeat for as many keys as you want.
3. QuaVer tries keys from top to bottom. Move keys up or down to set the fallback order.
4. Use **Test** to verify a key. Keys are stored locally on your device.
5. Use **Animated Visual** in the explanation row to generate a lesson, or **Ask AI Tutor** for a chat. Both work on web and native Android.

Supported providers: Google Gemini, OpenAI, Anthropic Claude, OpenRouter, Groq, DeepSeek.

---

## Honest fine print (the part a marketing team would cut)

- **Your AI keys are yours.** AI features use your provider quota. QuaVer never ships with a shared secret key.
- **Local data is local.** Clearing browser data without an export or Firebase sync resets progress.
- **Shared visuals need rules deployed.** The Firestore rules in `firestore.rules` must be deployed for publishing and reading shared animated visuals. Until then, visuals stay on-device.
- **Native Android has no cloud sync yet.** The Capacitor Android build has the full web feature set, including Firebase sync and shared visuals. The native Compose app keeps progress on-device with JSON export/import.
- **This is a study tool, not an official exam product.** QuaVer is not affiliated with Qiyas, ETEC, or any exam authority. Always check official exam rules.
- **The hype is exaggerated. The numbers are not.** 1,141 questions, 221 diagrams, 294 formula cards, 6 providers, 3 platforms, 1 version. All verifiable in the repo.

---

## Tech stack

- **Frontend:** React 19, TypeScript 5 (strict), Vite 6
- **Styling:** hand-written CSS with Material 3 color tokens (`--md-sys-color-*`), bundled Roboto Flex + Plus Jakarta Sans, Material Symbols Rounded
- **Motion:** `motion` (motion/react), `animejs`
- **Math:** KaTeX 0.16
- **AI:** fetch-based clients for Gemini, OpenAI, Anthropic, OpenRouter, Groq, DeepSeek with ordered fallback
- **Sync:** Firebase Auth (Google) + Cloud Firestore
- **Desktop:** Electron + electron-builder (AppImage)
- **Android:** Capacitor 9 wrapper + native Jetpack Compose app (Kotlin, Material 3, jlatexmath, Firebase)
- **CI/CD:** GitHub Actions → GitHub Pages + GitHub Releases

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, style, data rules, and release steps. If you are an AI coding agent, read [AGENTS.md](AGENTS.md) first — it contains the project’s rules, gotchas, and verification checklist.

```bash
# The only mandatory check before a PR
npm run build
```

## Credits

Built with stubbornness, React, TypeScript, Vite, Electron, Capacitor, Jetpack Compose, Firebase, KaTeX, `motion`, and `animejs`.

*QuaVer is a personal study project. No venture capital was harmed in its making.*
