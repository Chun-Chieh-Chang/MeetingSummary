# Audio Engine

The Audio Engine manages microphone capture, real-time audio feedback, speech-to-text transcription, and audio file ingestion.

> Last updated: 2026-12-26 (v3.0 Dual-Mode Audio Engine)

## Dual Operating Modes

### Mode A: Native Audio Direct-to-Gemini (Recommended for Google AI Studio)
- **Capture API**: `navigator.mediaDevices.getUserMedia({ audio: true })` + `MediaRecorder`
- **MIME Selection**: Automatically probes `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4` → `audio/ogg;codecs=opus` via [`getSupportedAudioMimeType`](../../src/utils/transcript.ts).
- **Live Volume Meter**: Web Audio API (`AudioContext` + `AnalyserNode`) computes real-time RMS level (~15 fps) so users visually confirm microphone capture.
- **No 4-Minute Cutoff**: Supports continuous long-form meeting capture plus Screen Wake Lock (`navigator.wakeLock`).
- **Local Backup & Upload**: Preserves recorded `Blob` in memory for `<audio>` playback, one-click raw audio backup download, and re-analysis. Also accepts external audio uploads (`.mp3`, `.m4a`, `.wav`, `.webm`, `.ogg`, `.aac`, `.flac`).
- **Transport**: `≤ 15 MB` sent via Base64 `inline_data`; `> 15 MB` uploaded via Gemini Resumable Files API with automatic post-analysis `DELETE`.

### Mode B: Resilient Browser STT (`Web Speech API` — Agnes AI & Optional Gemini)
- **Capture API**: `SpeechRecognition` / `webkitSpeechRecognition` (`zh-TW`, `zh-CN`, `en-US`, `ja-JP`).
- **Stop Flush Protection**: Waits up to 800ms for final browser settlement and flushes any remaining `interimTranscriptRef` so the final spoken phrase is never dropped.
- **Fatal Error Circuit Breaker**: Immediately aborts timers and releases mic/Wake Lock on `not-allowed`, `audio-capture`, `service-not-allowed`, or `language-not-supported`, preventing infinite `onend` restart loops while preserving captured text.
- **Android & Restart Deduplication**: Uses single-turn restart on Android Chrome plus [`appendTranscriptSegment`](../../src/utils/transcript.ts) overlap deduplication and locale-aware punctuation (`。` for zh/ja, `. ` for en).
- **Segment Auto-Pause**: At 4 minutes, cleanly pauses the segment (preserving transcript and cumulative duration) instead of forcing an automatic API call; exact second countdown shown from 3:00 to 4:00.

## Architecture Evolution

| Version | Capture | AI Transport | Diarization |
| :--- | :--- | :--- | :--- |
| v1.0 | `MediaRecorder` | `@google/generative-ai` SDK (fixed Gemini 1.5) | Acoustic |
| v2.0 | `Web Speech API` only | Agnes AI `agnes-2.0-flash` (fixed) | Text inference |
| **v3.0** | **Dual: `MediaRecorder` + Upload OR Resilient `Web Speech API`** | **Dynamic `/models` REST `fetch` (Agnes 3.0+ & Gemini `inline_data`/Files API)** | **True Acoustic (Audio) + Text Inference (STT)** |
