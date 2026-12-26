# Speaker Diarization Concept

Speaker Diarization is the process of identifying "who spoke when" in a conversation.

> Last updated: 2026-12-26 (v3.0 Dual-Mode Diarization)

## Current Approaches (v3.0)

`MeetingSummary Pro` supports two diarization pipelines depending on the active provider and recording mode:

### 1. True Acoustic Diarization (Google AI Studio — Native Audio Mode)
- **Pipeline**: `MediaRecorder` / uploaded audio file → direct multimodal transfer to the user's synced Gemini model (`inline_data` or Files API).
- **Strengths**: The model listens directly to vocal timbre, cadence, turn-taking, and tone, producing substantially more accurate speaker labels and technical vocabulary than text-only STT.

### 2. LLM Context-Inferred Diarization (Agnes AI 3.0+ or Gemini STT Mode)
- **Pipeline**: Browser `Web Speech API` (with interim flush & deduplication) → editable transcript → Agnes 3.0+ or Gemini text completion.
- **Strengths**: Zero audio upload; text can be manually corrected or pasted before re-analysis.
- **Limitations**: Relies on conversational context clues because browser STT emits a single text stream without acoustic speaker boundaries.

## Superseded Options
- Earlier prototype plans for paid third-party STT/diarization APIs (AssemblyAI / Deepgram) have been superseded by **Google AI Studio Native Audio multimodal** + **Agnes AI 3.0+ dynamic text summarization**.

## Related
- [Audio Engine](../entities/audio-engine.md)
- [Meeting Summarization](./meeting-summarization.md)
- [Project Roadmap](../../ROADMAP.md)
