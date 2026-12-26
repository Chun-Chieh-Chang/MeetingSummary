# 🎙️ MeetingSummary Pro

> A premium, serverless meeting transcription & executive synthesis PWA supporting **Agnes AI (3.0+ Dynamic)** and **Google AI Studio (Gemini Dynamic + Native Audio Multimodal)**.

Built with **Antigravity** principles: Surgical modifications, automated CI verification, and Sea Salt Blue Glassmorphism UI standards.

## 📱 Features

- **Dual AI Providers with Live Dynamic Model Sync**:
  - **Agnes AI (Built-in Key)**: Automatically queries `GET /v1/models` to list and prioritize the latest Agnes 3.0+ text models (`agnes-3.0-flash`, `agnes-3.0-pro`, etc.) with automatic fallback.
  - **Google AI Studio (Gemini)**: Bring-your-own API Key (stored locally in browser `localStorage`) with paginated `GET /v1beta/models` sync, automatic filtering of non-summarization endpoints, and newest-first sorting.
- **Native Audio Direct-to-Gemini Multimodal (Audio Mode)**:
  - Continuous `MediaRecorder` capture (no 4-minute cutoff) with live Web Audio API microphone volume meter, local `<audio>` playback preview, and one-click raw audio download backup.
  - Supports external audio file upload (`.mp3`, `.m4a`, `.wav`, `.webm`, `.ogg`, `.aac`, `.flac`).
  - Automatic dual-path upload: `≤ 15 MB` via `inline_data`; `> 15 MB` via Gemini **Files API** with automatic cloud file deletion after analysis.
- **Resilient Browser STT Mode (`Web Speech API`)**:
  - Real-time transcription (zh-TW, zh-CN, en-US, ja-JP) with interim-sentence flush on stop, fatal mic error circuit breaker, Android cumulative deduplication, locale-aware punctuation, Screen Wake Lock, and 4-minute auto-pause segments.
- **Editable Transcript & Re-analysis**:
  - Edit recognized text (or paste an external transcript directly) and re-run summarization with any synced model without re-recording.
- **XSS-Safe Structured Reports & Export**:
  - Pure React Markdown renderer with GFM tables, one-click Markdown copy, `.md` download, and optimized single-column PDF printing.
- **PWA & Local History**:
  - Offline-capable PWA shell with deduplicated Workbox precache and fault-tolerant `localStorage` history persistence with quota protection.

## 🚀 Quick Start

### Prerequisites
- Node.js 22+
- Built-in Agnes API Key (via `VITE_AGNES_API_KEY`) **or** your own Google AI Studio API Key ([Get key](https://aistudio.google.com/apikey))

### Installation & Verification

```bash
npm install
npm run validate
npm run lint
npm test
npm run build
```

### Development & Preview

```bash
npm run dev
npm run preview
```

## 🛠️ Tech Stack

- **Frontend**: React 19 + TypeScript 6 + Vite 8
- **Styling**: Custom CSS (Sea Salt Blue palette + Glassmorphism + Print CSS)
- **AI Services**: Native REST `fetch` to Agnes AI (`/v1/models`, `/v1/chat/completions`) and Google AI Studio (`/v1beta/models`, `:generateContent`, Files API)
- **Audio / STT**: `MediaRecorder` + Web Audio API Meter + `Web Speech API` + Screen Wake Lock API
- **Testing & CI**: Node 22 native test runner (`npm test`), ESLint 10, GitHub Actions → GitHub Pages
- **PWA**: `vite-plugin-pwa` (Workbox)

## 📂 Project Structure

```
MeetingSummary/
├── .github/workflows/  # CI/CD (validate, lint, test, build, GitHub Pages deploy)
├── public/             # Static assets & PWA icons
├── scripts/            # Build scripts (PWA icon generation)
├── src/
│   ├── components/     # XSS-safe MarkdownRenderer
│   ├── services/       # agnesApi.ts & geminiApi.ts (dynamic model sync + Native Audio)
│   ├── utils/          # storage.ts (fault-tolerant) & transcript.ts (dedup + punctuation)
│   ├── App.css         # Responsive & single-column print styles
│   ├── App.tsx         # Main application component
│   └── main.tsx        # Entry point
├── tests/              # Automated Node unit tests
├── wiki/               # Knowledge Base (Entities & Concepts)
├── raw/                # Source requirements & reference materials
├── ROADMAP.md          # Prioritized roadmap & Acceptance Criteria
├── HANDOFF.md          # Engineering & AI-agent handoff guide
└── DEV_LOG.md          # Development history (PDCA / RCA / CAPA)
```

## 🧠 Project Governance & Brain (Wiki)
This project uses the [LLM Wiki Pattern](wiki/concepts/llm-wiki.md) and PDCA governance:
- [Project Roadmap & Acceptance Criteria](ROADMAP.md)
- [Engineering Handoff Guide](HANDOFF.md)
- [Development Log (PDCA)](DEV_LOG.md)
- [Wiki Index](wiki/index.md)
- [Governance & Schema](wiki/SCHEMA.md)

## 📊 Supported AI Providers

| Provider | Model Selection | Input Modes | Diarization |
| :--- | :--- | :--- | :--- |
| **Google AI Studio (Gemini)** | Dynamic (`/v1beta/models`) | Native Audio (`MediaRecorder` / Upload) & Browser STT | **True Acoustic Diarization** (Audio) / LLM Inference (STT) |
| **Agnes AI (3.0+)** | Dynamic (`/v1/models`, `agnes-3.0-flash` fallback) | Browser STT & Manual/Pasted Transcript | LLM Context Inference |

## 📝 License

MIT License

## 👤 Author

**Chun-Chieh Chang**
