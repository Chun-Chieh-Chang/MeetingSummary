# Project Requirements (Entity) — v3.0

This entity represents the current requirements and constraints for `MeetingSummary Pro`.

> Last updated: 2026-12-26 (Dual-Provider Dynamic Models, Native Audio Direct-to-Gemini & Phase 1–5 Stabilization)

## 1. Functional Scope

- **Dual AI Providers with Dynamic Model Discovery**:
  - **Agnes AI (3.0+)**: Live model listing via `GET /v1/models` with automatic fallback to `agnes-3.0-flash`.
  - **Google AI Studio (Gemini)**: Paginated live model listing via `GET /v1beta/models` using user-supplied local API Key, filtering to `generateContent`-capable Gemini text/multimodal models.
- **Dual Capture & Analysis Modes**:
  - **Native Audio Direct-to-Gemini (`MediaRecorder` + File Upload)**: Unlimited recording duration, real-time Web Audio microphone volume meter, local audio preview & backup download, and dual-path Gemini upload (`inline_data` ≤ 15 MB; Files API > 15 MB with post-run remote deletion).
  - **Resilient Browser STT (`Web Speech API`)**: Real-time transcription with interim flush on stop, fatal error circuit breaker, Android cumulative deduplication, locale-aware punctuation, 4-minute segment auto-pause, and Screen Wake Lock.
- **Transcript Editing & Re-analysis**: Users can edit STT transcripts or paste external transcripts and re-run summarization with any synced model.
- **Output Structure**: Executive Summary → Diarized Transcript → Topic Analysis → Decisions & Action Items (GFM Table) → Tone & Insights, rendered via pure React XSS-safe [`MarkdownRenderer`](../../src/components/MarkdownRenderer.tsx).
- **History & Export**: Fault-tolerant `localStorage` persistence with `QuotaExceededError` protection, clipboard Markdown copy, `.md` download, and single-column PDF print.

## 2. Technical Stack

- **Framework**: Vite 8 + React 19 + TypeScript 6
- **AI Clients**: Native REST `fetch` in [`src/services/agnesApi.ts`](../../src/services/agnesApi.ts) and [`src/services/geminiApi.ts`](../../src/services/geminiApi.ts) (no external AI SDK required)
- **Utilities**: [`src/utils/storage.ts`](../../src/utils/storage.ts), [`src/utils/transcript.ts`](../../src/utils/transcript.ts)
- **Verification & CI**: Node 22 native tests (`npm test`), ESLint 10 (`npm run lint`), Agnes validation (`npm run validate`), deployed to GitHub Pages via GitHub Actions

## 3. Security & Privacy

- **Agnes AI**: Built-in key injected at CI build time via `VITE_AGNES_API_KEY` (recommended to restrict via HTTP Referrer and daily quota in Agnes dashboard).
- **Google AI Studio**: User-provided API Key stored solely in browser `localStorage` and cleared on `Reset All`; large audio files uploaded via Files API are automatically deleted in `finally` immediately after analysis.
- **XSS Protection**: AI Markdown output is rendered strictly as React elements without `dangerouslySetInnerHTML`, allowing only `http://` and `https://` links.

## 4. Design Aesthetics

- **Theme**: Light mode — Sea Salt Blue palette (`src/index.css`)
- **Style**: Glassmorphism (backdrop blur + thin borders)
- **Responsive**: Desktop sidebar + dual panel; mobile stacked layout (375px+); clean single-column print layout

## Related Concepts

- [Meeting Summarization](../concepts/meeting-summarization.md)
- [Speaker Diarization](../concepts/speaker-diarization.md)
- [Audio Engine](./audio-engine.md)
- [Project Roadmap](../../ROADMAP.md)
