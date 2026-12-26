## [2026-05-03]
### INITIALIZE
- [x] Created `wiki/` directory structure.
- [x] Defined `SCHEMA.md` based on Karpathy LLM Wiki pattern.
- [x] Initialized `index.md` and `log.md`.
- [x] Set up placeholder for `meeting-summarization` concept.
### PIVOT: GEMINI INTEGRATION
- [x] Decided to use **Gemini 1.5 Pro/Flash** instead of OpenAI.
- [x] Integrated `@google/generative-ai` SDK.
- [x] Implemented Base64 audio transmission logic.

## [2026-06-19]
### MIGRATION: AGNES AI v2.0
- [x] Migrated to Agnes AI OpenAI-compatible REST endpoint with Web Speech API and Sea Salt Blue UI.
- [x] Added CI validation script and GitHub Pages deployment workflow.

## [2026-12-26]
### EVOLUTION: v3.0 DUAL DYNAMIC MODELS & NATIVE AUDIO MULTIMODAL
- [x] Added Google AI Studio dynamic model discovery (`GET /v1beta/models`) and Agnes AI 3.0+ dynamic model discovery (`GET /v1/models`, `agnes-3.0-flash` fallback).
- [x] Restored Native Audio direct-to-Gemini multimodal recording (`MediaRecorder` + live Web Audio meter + audio upload + `inline_data`/Files API with automatic cloud file deletion).
- [x] Completed full Roadmap Phases 1–4 stabilization (interim stop flush, fatal STT circuit breaker, New Meeting flow, StrictMode-safe segment pause, Android deduplication, Screen Wake Lock, `localStorage` quota protection, API timeout/cancel, XSS-safe Markdown table renderer, single-column PDF print).
- [x] Added editable transcript / direct paste analysis and automated Node 22 unit tests (`npm test`) enforced in GitHub Actions CI.
- [x] Synced `ROADMAP.md`, `HANDOFF.md`, `DEV_LOG.md`, `README.md`, and `wiki/` entities/concepts.
