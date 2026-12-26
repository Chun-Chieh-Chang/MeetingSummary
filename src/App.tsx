import React, { useState, useRef, useEffect, useCallback } from 'react';
import './App.css';
import {
  AGNES_FALLBACK_MODEL,
  type AgnesModelInfo,
  callAgnesChat,
  fetchAgnesModels,
} from './services/agnesApi';
import {
  type GeminiModelInfo,
  INLINE_AUDIO_LIMIT_BYTES,
  callGeminiGenerateContent,
  callGeminiWithAudio,
  fetchGeminiModels,
  formatTokenLimit,
  sanitizeApiKey,
} from './services/geminiApi';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import {
  safeGetItem,
  safeReadJson,
  safeRemoveItem,
  safeSetItem,
  safeWriteJson,
} from './utils/storage';
import {
  appendTranscriptSegment,
  formatFileSize,
  getFileExtensionForMime,
  getSupportedAudioMimeType,
  inferAudioMimeType,
  isAndroidBrowser,
} from './utils/transcript';

// ─────────────────────────────────────────────
// Agnes AI Configuration
// ─────────────────────────────────────────────
const AGNES_BASE_URL = import.meta.env.VITE_AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1';
// Built-in key injected at CI build time (not in source code)
const BUILTIN_KEY: string = import.meta.env.VITE_AGNES_API_KEY || '';

const SYSTEM_PROMPT =
  '你是一位專業的行政助理與戰略分析師。使用者會提供會議逐字稿或會議錄音，請依照指定的 Markdown 格式輸出分析報告，使用繁體中文 (zh-TW)，保持專業、簡潔且具可執行性的語氣。';

const STORAGE_KEYS = {
  history: 'meeting_history_v2',
  provider: 'meeting_ai_provider',
  recordingMode: 'meeting_recording_mode',
  agnesModel: 'meeting_agnes_model',
  geminiApiKey: 'meeting_gemini_api_key',
  geminiModel: 'meeting_gemini_model',
} as const;

const SEGMENT_LIMIT = 4 * 60; // 4 minutes per STT segment
const SEGMENT_WARN_TIME = 3 * 60; // Warn at 3 minutes
const TEXT_API_TIMEOUT_MS = 90_000;
const AUDIO_API_TIMEOUT_MS = 180_000;
const STOP_FLUSH_TIMEOUT_MS = 800;

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
type AIProvider = 'agnes' | 'gemini';
type RecordingMode = 'audio' | 'stt';

interface MeetingRecord {
  id: string;
  date: string;
  duration: number;
  transcript: string;
  summary: string;
  provider?: AIProvider;
  model?: string;
  mode?: RecordingMode;
}

interface RecordedAudioAsset {
  blob: Blob;
  mimeType: string;
  name: string;
  size: number;
  source: 'recorded' | 'uploaded';
}

function isValidHistoryList(value: unknown): value is MeetingRecord[] {
  if (!Array.isArray(value)) return false;
  return value.every(
    (item) =>
      typeof item === 'object' &&
      item !== null &&
      typeof (item as MeetingRecord).id === 'string' &&
      typeof (item as MeetingRecord).date === 'string' &&
      typeof (item as MeetingRecord).duration === 'number' &&
      typeof (item as MeetingRecord).transcript === 'string' &&
      typeof (item as MeetingRecord).summary === 'string'
  );
}

// ─────────────────────────────────────────────
// Prompt builders
// ─────────────────────────────────────────────
function buildSummaryPrompt(rawTranscript: string): string {
  return `以下是一份會議錄音的逐字稿（由語音辨識系統自動產生），請依照以下 Markdown 格式進行分析整理：

---
## 原始逐字稿
${rawTranscript}
---

請依照以下結構輸出報告：

### 1. 執行摘要 (Executive Summary)
- 用 3-5 句話概括會議的核心目的與最終結論。

### 2. 角色標註逐字稿 (Diarized Transcript)
- 標註發言者（例如：發言者 1, 發言者 2）。
- 如果能從對話中得知姓名，請直接使用姓名。
- 紀錄關鍵對話內容，省略贅字，保持語意流暢。

### 3. 議題深度分析 (Topic Analysis)
- 條列會議中討論的所有主要議題。
- 簡述各議題的討論進度或不同觀點。

### 4. 決策紀錄與待辦事項 (Decisions & Action Items)
| 類型 | 內容描述 | 負責人 | 期限/備註 |
| :--- | :--- | :--- | :--- |
| [決策/待辦] | 具體描述 | 若提及請標註 | 若提及請標註 |

### 5. 會議氛圍與建議 (Tone & Insights)
- 簡述會議氛圍（如：積極、嚴肅、分歧）。
- 提供 1-2 個後續跟進的專業建議。

---
請確保排版優雅，適合在高階主管會議後直接閱讀。`;
}

function buildAudioSummaryPrompt(speechLang: string): string {
  return `請直接聆聽這段會議錄音（主要語言參考：${speechLang}，可能夾雜中英文與專有名詞），依據真實語音聲紋與語氣進行精準轉錄、語者分離與結構化分析，並以繁體中文 (zh-TW) 依照以下 Markdown 格式輸出完整報告：

### 1. 執行摘要 (Executive Summary)
- 用 3-5 句話概括會議的核心目的、討論重點與最終結論。

### 2. 角色標註逐字稿 (Diarized Transcript)
- 請根據聲音特徵與對話脈絡準確區分不同發言者（例如：發言者 1、發言者 2；若錄音中提及姓名請直接使用姓名）。
- 完整還原關鍵對話與專有名詞，省略無意義口語贅字，保持語意清晰流暢。

### 3. 議題深度分析 (Topic Analysis)
- 條列會議中討論的所有主要議題。
- 簡述各議題的討論進度、正反觀點與關鍵數據。

### 4. 決策紀錄與待辦事項 (Decisions & Action Items)
| 類型 | 內容描述 | 負責人 | 期限/備註 |
| :--- | :--- | :--- | :--- |
| [決策/待辦] | 具體描述 | 若提及請標註 | 若提及請標註 |

### 5. 會議氛圍與建議 (Tone & Insights)
- 根據語氣與互動簡述會議氛圍（如：積極、嚴肅、共識、分歧）。
- 提供 1-2 個具體的後續跟進建議。

---
請確保排版優雅，適合在高階主管會議後直接閱讀。`;
}

function getInitialStatus(provider: AIProvider, mode: RecordingMode): string {
  if (provider === 'gemini') {
    return mode === 'audio'
      ? '✨ Google AI Studio 原生音訊模式已就緒：可長時錄音或上傳錄音檔直傳大模型分析。'
      : '✨ 請輸入 Google AI Studio API Key，系統將自動同步最新可用模型。';
  }
  return BUILTIN_KEY
    ? '✅ 內建 API Key 已就緒，選擇語言後即可開始會議。'
    : '✨ 系統已就緒，請切換至 Google AI Studio 或設定 Agnes API Key。';
}

// ─────────────────────────────────────────────
// App Component
// ─────────────────────────────────────────────
const App: React.FC = () => {
  const [aiProvider, setAiProvider] = useState<AIProvider>(() => {
    const saved = safeGetItem(STORAGE_KEYS.provider);
    return saved === 'gemini' ? 'gemini' : 'agnes';
  });
  const [preferredGeminiMode, setPreferredGeminiMode] = useState<RecordingMode>(() => {
    const saved = safeGetItem(STORAGE_KEYS.recordingMode);
    return saved === 'stt' ? 'stt' : 'audio';
  });
  const [agnesModels, setAgnesModels] = useState<AgnesModelInfo[]>([]);
  const [selectedAgnesModel, setSelectedAgnesModel] = useState<string>(
    () => safeGetItem(STORAGE_KEYS.agnesModel) || AGNES_FALLBACK_MODEL
  );
  const [isLoadingAgnesModels, setIsLoadingAgnesModels] = useState(false);
  const [agnesModelsError, setAgnesModelsError] = useState<string | null>(null);
  const [agnesModelsSyncedAt, setAgnesModelsSyncedAt] = useState<string | null>(null);

  const [geminiApiKey, setGeminiApiKey] = useState<string>(
    () => safeGetItem(STORAGE_KEYS.geminiApiKey) || ''
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiModels, setGeminiModels] = useState<GeminiModelInfo[]>([]);
  const [selectedGeminiModel, setSelectedGeminiModel] = useState<string>(
    () => safeGetItem(STORAGE_KEYS.geminiModel) || ''
  );
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsSyncedAt, setModelsSyncedAt] = useState<string | null>(null);

  const effectiveMode: RecordingMode = aiProvider === 'gemini' ? preferredGeminiMode : 'stt';

  const [isRecording, setIsRecording] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState<string>('');
  const [view, setView] = useState<'current' | 'history'>('current');
  const [history, setHistory] = useState<MeetingRecord[]>(() =>
    safeReadJson<MeetingRecord[]>(STORAGE_KEYS.history, [], isValidHistoryList)
  );
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<string>('');
  const [status, setStatus] = useState<string>(() => {
    const savedProvider: AIProvider =
      safeGetItem(STORAGE_KEYS.provider) === 'gemini' ? 'gemini' : 'agnes';
    const savedMode: RecordingMode =
      savedProvider === 'gemini' && safeGetItem(STORAGE_KEYS.recordingMode) !== 'stt'
        ? 'audio'
        : 'stt';
    return getInitialStatus(savedProvider, savedMode);
  });
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [speechLang, setSpeechLang] = useState('zh-TW');
  const [showResultToast, setShowResultToast] = useState(false);
  const [toastText, setToastText] = useState('分析完成！已自動捲動至結果區域');
  const [modalMessage, setModalMessage] = useState<string | null>(null);
  const [hasStoppedOnce, setHasStoppedOnce] = useState(false);
  const [isViewingHistory, setIsViewingHistory] = useState(false);
  const [segmentTimer, setSegmentTimer] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<RecordedAudioAsset | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [isTranscriptEdited, setIsTranscriptEdited] = useState(false);

  // Refs for thread-safe async callbacks & lifecycle cleanup
  const effectiveKey = BUILTIN_KEY;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioMeterRafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const segmentIntervalRef = useRef<number | null>(null);
  const durationRef = useRef<number>(0);
  const liveTranscriptRef = useRef<string>('');
  const interimTranscriptRef = useRef<string>('');
  const isRecordingRef = useRef<boolean>(false);
  const isStoppingRef = useRef<boolean>(false);
  const networkRetryCountRef = useRef<number>(0);
  const restartTimeoutRef = useRef<number | null>(null);
  const analysisPanelRef = useRef<HTMLDivElement>(null);
  const modalShownRef = useRef<boolean>(false);
  const manualSyncAbortRef = useRef<AbortController | null>(null);
  const manualAgnesSyncAbortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const analysisTimedOutRef = useRef<boolean>(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioPreviewUrlRef = useRef<string | null>(null);
  const speechLangRef = useRef<string>(speechLang);

  useEffect(() => {
    speechLangRef.current = speechLang;
  }, [speechLang]);

  // ── Wake Lock helpers (R2.2) ──
  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator) || !navigator.wakeLock) {
      return;
    }
    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        return;
      }
      wakeLockRef.current = await navigator.wakeLock.request('screen');
    } catch {
      // Gracefully ignore when battery saver or browser denies wake lock
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors
      }
    }
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isRecordingRef.current) {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [requestWakeLock]);

  // ── Timer & media stream cleanup helpers ──
  const clearAllTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (segmentIntervalRef.current !== null) {
      window.clearInterval(segmentIntervalRef.current);
      segmentIntervalRef.current = null;
    }
    if (restartTimeoutRef.current !== null) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
  }, []);

  const stopAudioMeter = useCallback(() => {
    if (audioMeterRafRef.current !== null) {
      window.cancelAnimationFrame(audioMeterRafRef.current);
      audioMeterRafRef.current = null;
    }
    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      void ctx.close().catch(() => {
        // Ignore close errors
      });
    }
    setAudioLevel(0);
  }, []);

  const startAudioMeter = useCallback(
    (stream: MediaStream) => {
      stopAudioMeter();
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx: AudioContext = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        source.connect(analyser);
        audioContextRef.current = ctx;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let lastFrameTs = 0;

        const tick = (ts: number) => {
          if (!isRecordingRef.current || audioContextRef.current !== ctx) {
            return;
          }
          if (ts - lastFrameTs >= 65) {
            lastFrameTs = ts;
            analyser.getByteTimeDomainData(dataArray);
            let sumSq = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              const centered = (dataArray[i] - 128) / 128;
              sumSq += centered * centered;
            }
            const rms = Math.sqrt(sumSq / dataArray.length);
            const normalized = Math.min(100, Math.round(rms * 320));
            setAudioLevel(normalized);
          }
          audioMeterRafRef.current = window.requestAnimationFrame(tick);
        };

        audioMeterRafRef.current = window.requestAnimationFrame(tick);
      } catch {
        // Non-critical visual enhancement; ignore Web Audio failures
      }
    },
    [stopAudioMeter]
  );

  const stopMediaStreamTracks = useCallback(() => {
    stopAudioMeter();
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      mediaStreamRef.current = null;
    }
  }, [stopAudioMeter]);

  const replaceAudioAsset = useCallback((asset: RecordedAudioAsset | null) => {
    if (audioPreviewUrlRef.current) {
      URL.revokeObjectURL(audioPreviewUrlRef.current);
      audioPreviewUrlRef.current = null;
    }
    setRecordedAudio(asset);
    if (asset) {
      const nextUrl = URL.createObjectURL(asset.blob);
      audioPreviewUrlRef.current = nextUrl;
      setAudioPreviewUrl(nextUrl);
    } else {
      setAudioPreviewUrl(null);
    }
  }, []);

  // ── Unmount cleanup (R1.2) ──
  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      clearAllTimers();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.abort?.();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      stopMediaStreamTracks();
      manualSyncAbortRef.current?.abort();
      manualAgnesSyncAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
      void releaseWakeLock();
      if (audioPreviewUrlRef.current) {
        URL.revokeObjectURL(audioPreviewUrlRef.current);
      }
    };
  }, [clearAllTimers, releaseWakeLock, stopMediaStreamTracks]);

  // ── Dynamically fetch latest models from Google AI Studio ──
  const syncGeminiModels = useCallback(async (apiKey: string, signal?: AbortSignal) => {
    const cleanKey = sanitizeApiKey(apiKey);
    if (!cleanKey) return;

    setIsLoadingModels(true);
    setModelsError(null);

    try {
      const models = await fetchGeminiModels(cleanKey, signal);
      if (signal?.aborted) return;

      setGeminiModels(models);
      setModelsSyncedAt(
        new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
      );

      if (models.length === 0) {
        setSelectedGeminiModel('');
        setModelsError('未找到支援文字摘要 (generateContent) 的 Gemini 模型。');
      } else {
        setSelectedGeminiModel((prev) => {
          const next = models.some((m) => m.id === prev) ? prev : models[0].id;
          safeSetItem(STORAGE_KEYS.geminiModel, next);
          return next;
        });
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (signal?.aborted) return;
      setGeminiModels([]);
      setModelsSyncedAt(null);
      setModelsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!signal?.aborted) {
        setIsLoadingModels(false);
      }
    }
  }, []);

  useEffect(() => {
    if (aiProvider !== 'gemini') return;
    if (!sanitizeApiKey(geminiApiKey)) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void syncGeminiModels(geminiApiKey, controller.signal);
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [aiProvider, geminiApiKey, syncGeminiModels]);

  // ── Dynamically fetch latest models from Agnes AI ──
  const syncAgnesModels = useCallback(async (signal?: AbortSignal) => {
    if (!effectiveKey) return;

    setIsLoadingAgnesModels(true);
    setAgnesModelsError(null);

    try {
      const models = await fetchAgnesModels(AGNES_BASE_URL, effectiveKey, signal);
      if (signal?.aborted) return;

      setAgnesModels(models);
      setAgnesModelsSyncedAt(
        new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
      );

      if (models.length > 0) {
        const storedChoice = safeGetItem(STORAGE_KEYS.agnesModel);
        setSelectedAgnesModel((prev) => {
          const preferred = storedChoice && models.some((m) => m.id === storedChoice)
            ? storedChoice
            : models.some((m) => m.id === prev)
            ? prev
            : models[0].id;
          safeSetItem(STORAGE_KEYS.agnesModel, preferred);
          return preferred;
        });
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (signal?.aborted) return;
      setAgnesModels([]);
      setAgnesModelsSyncedAt(null);
      setAgnesModelsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (!signal?.aborted) {
        setIsLoadingAgnesModels(false);
      }
    }
  }, [effectiveKey]);

  useEffect(() => {
    if (aiProvider !== 'agnes' || !effectiveKey) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void syncAgnesModels(controller.signal);
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [aiProvider, effectiveKey, syncAgnesModels]);

  const showToast = useCallback((message: string) => {
    setToastText(message);
    setShowResultToast(true);
  }, []);

  useEffect(() => {
    if (!showResultToast) return;
    const timer = window.setTimeout(() => setShowResultToast(false), 4000);
    return () => window.clearTimeout(timer);
  }, [showResultToast]);

  const handleManualSyncAgnesModels = () => {
    if (!effectiveKey) {
      setAgnesModelsError('尚未設定內建 Agnes API Key。');
      return;
    }
    manualAgnesSyncAbortRef.current?.abort();
    const controller = new AbortController();
    manualAgnesSyncAbortRef.current = controller;
    void syncAgnesModels(controller.signal);
  };

  const handleAgnesModelChange = (nextModel: string) => {
    setSelectedAgnesModel(nextModel);
    safeSetItem(STORAGE_KEYS.agnesModel, nextModel);
  };

  const handleManualSyncModels = () => {
    if (!sanitizeApiKey(geminiApiKey)) {
      setModelsError('請先輸入 Google AI Studio API Key。');
      return;
    }
    manualSyncAbortRef.current?.abort();
    const controller = new AbortController();
    manualSyncAbortRef.current = controller;
    void syncGeminiModels(geminiApiKey, controller.signal);
  };

  const handleProviderChange = (nextProvider: AIProvider) => {
    setAiProvider(nextProvider);
    safeSetItem(STORAGE_KEYS.provider, nextProvider);
    const nextMode: RecordingMode = nextProvider === 'gemini' ? preferredGeminiMode : 'stt';
    if (!isRecording && !isProcessing && !analysisResult) {
      setStatus(getInitialStatus(nextProvider, nextMode));
    }
  };

  const handleRecordingModeChange = (nextMode: RecordingMode) => {
    setPreferredGeminiMode(nextMode);
    safeSetItem(STORAGE_KEYS.recordingMode, nextMode);
    if (!isRecording && !isProcessing && !analysisResult) {
      setStatus(getInitialStatus(aiProvider, nextMode));
    }
  };

  const handleGeminiKeyChange = (nextKey: string) => {
    setGeminiApiKey(nextKey);
    safeSetItem(STORAGE_KEYS.geminiApiKey, nextKey);
    if (!sanitizeApiKey(nextKey)) {
      manualSyncAbortRef.current?.abort();
      setGeminiModels([]);
      setModelsError(null);
      setModelsSyncedAt(null);
      setIsLoadingModels(false);
    }
  };

  const handleGeminiModelChange = (nextModel: string) => {
    setSelectedGeminiModel(nextModel);
    safeSetItem(STORAGE_KEYS.geminiModel, nextModel);
  };

  const activeModelName =
    aiProvider === 'gemini'
      ? selectedGeminiModel || '未選擇模型'
      : selectedAgnesModel || AGNES_FALLBACK_MODEL;
  const selectedGeminiModelInfo = geminiModels.find((m) => m.id === selectedGeminiModel);

  // ── Helpers ────────────────────────────────
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const saveToHistory = useCallback(
    (
      transcript: string,
      summary: string,
      provider: AIProvider,
      model: string,
      mode: RecordingMode,
      finalDuration: number
    ) => {
      const newRecord: MeetingRecord = {
        id: Date.now().toString(),
        date: new Date().toLocaleString('zh-TW'),
        duration: finalDuration,
        transcript,
        summary,
        provider,
        model,
        mode,
      };
      setHistory((prev) => {
        const updated = [newRecord, ...prev];
        const writeRes = safeWriteJson(STORAGE_KEYS.history, updated);
        if (!writeRes.ok) {
          setStorageWarning(
            writeRes.quotaExceeded
              ? '⚠️ 瀏覽器本機儲存空間已滿，本次摘要未寫入歷史紀錄，請立即點擊「📄 MD」下載備份或清理舊紀錄。'
              : `⚠️ 無法寫入本機儲存空間（${writeRes.error || '受限模式'}），請先匯出保存本次摘要。`
          );
        } else {
          setStorageWarning(null);
        }
        return updated;
      });
    },
    []
  );

  const deleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      safeWriteJson(STORAGE_KEYS.history, updated);
      setStorageWarning(null);
      return updated;
    });
  };

  const startNewMeeting = useCallback(() => {
    if (isRecordingRef.current || isStoppingRef.current || isProcessing) return;
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setAnalysisResult('');
    setDuration(0);
    durationRef.current = 0;
    setSegmentTimer(0);
    setHasStoppedOnce(false);
    setIsViewingHistory(false);
    setIsEditingTranscript(false);
    setIsTranscriptEdited(false);
    setStorageWarning(null);
    replaceAudioAsset(null);
    setView('current');
    setStatus(getInitialStatus(aiProvider, effectiveMode));
  }, [aiProvider, effectiveMode, isProcessing, replaceAudioAsset]);

  const resetAll = () => {
    if (!confirm('確定要重置所有資料嗎？這將清除所有歷史紀錄與設定（含 API Key）。')) return;
    if (isRecordingRef.current) {
      isRecordingRef.current = false;
      clearAllTimers();
      stopMediaStreamTracks();
      void releaseWakeLock();
    }
    manualSyncAbortRef.current?.abort();
    manualAgnesSyncAbortRef.current?.abort();
    analysisAbortRef.current?.abort();
    safeRemoveItem(STORAGE_KEYS.history);
    safeRemoveItem(STORAGE_KEYS.provider);
    safeRemoveItem(STORAGE_KEYS.recordingMode);
    safeRemoveItem(STORAGE_KEYS.agnesModel);
    safeRemoveItem(STORAGE_KEYS.geminiApiKey);
    safeRemoveItem(STORAGE_KEYS.geminiModel);
    setHistory([]);
    setAiProvider('agnes');
    setPreferredGeminiMode('audio');
    setAgnesModels([]);
    setSelectedAgnesModel(AGNES_FALLBACK_MODEL);
    setIsLoadingAgnesModels(false);
    setAgnesModelsError(null);
    setAgnesModelsSyncedAt(null);
    setGeminiApiKey('');
    setShowGeminiKey(false);
    setGeminiModels([]);
    setSelectedGeminiModel('');
    setIsLoadingModels(false);
    setModelsError(null);
    setModelsSyncedAt(null);
    setIsRecording(false);
    setIsStopping(false);
    setIsProcessing(false);
    setProcessingLabel('');
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    interimTranscriptRef.current = '';
    setAnalysisResult('');
    setDuration(0);
    durationRef.current = 0;
    setSegmentTimer(0);
    setView('current');
    setHasStoppedOnce(false);
    setIsViewingHistory(false);
    setIsEditingTranscript(false);
    setIsTranscriptEdited(false);
    setStorageWarning(null);
    replaceAudioAsset(null);
    setStatus(getInitialStatus('agnes', 'stt'));
  };

  const loadHistoryItem = (item: MeetingRecord) => {
    setLiveTranscript(item.transcript);
    liveTranscriptRef.current = item.transcript;
    interimTranscriptRef.current = '';
    setAnalysisResult(item.summary);
    setDuration(item.duration);
    durationRef.current = item.duration;
    setHasStoppedOnce(false);
    setIsViewingHistory(true);
    setIsEditingTranscript(false);
    setIsTranscriptEdited(false);
    replaceAudioAsset(null);
    setView('current');
  };

  const exportToMarkdown = () => {
    const content = analysisResult || liveTranscript;
    if (!content) return;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Meeting_Summary_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copySummaryMarkdown = async () => {
    const content = analysisResult || liveTranscript;
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      showToast('已複製 Markdown 內容到剪貼簿');
    } catch {
      setModalMessage('無法存取剪貼簿，請改用「📄 MD」下載檔案。');
    }
  };

  const downloadRecordedAudio = () => {
    if (!recordedAudio || !audioPreviewUrl) return;
    const a = document.createElement('a');
    a.href = audioPreviewUrl;
    a.download = recordedAudio.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const exportToPDF = () => window.print();

  const validateProviderReady = (): boolean => {
    if (aiProvider === 'gemini') {
      if (!sanitizeApiKey(geminiApiKey)) {
        setModalMessage('請先在左側輸入 Google AI Studio API Key。');
        return false;
      }
      if (!selectedGeminiModel) {
        setModalMessage('尚未載入可用的 Gemini 模型。請確認 API Key 是否正確，或點擊「🔄 同步模型」。');
        return false;
      }
      return true;
    }

    if (!BUILTIN_KEY) {
      setModalMessage(
        'Agnes AI API Key 未設定。請前往 GitHub Actions Secrets 設定 VITE_AGNES_API_KEY，或切換至 Google AI Studio 並輸入您的 API Key。'
      );
      return false;
    }
    return true;
  };

  // ── Cancel In-Flight AI Analysis (R2.3) ──
  const handleCancelAnalysis = () => {
    if (!analysisAbortRef.current) return;
    analysisTimedOutRef.current = false;
    analysisAbortRef.current.abort();
    analysisAbortRef.current = null;
  };

  // ── AI Text Analysis (STT Mode) ────────────
  const analyzeTextTranscript = useCallback(
    async (transcript: string, finalDuration: number) => {
      if (!validateProviderReady()) {
        return;
      }

      const providerAtRun = aiProvider;
      const modelAtRun =
        providerAtRun === 'gemini'
          ? selectedGeminiModel
          : selectedAgnesModel || AGNES_FALLBACK_MODEL;

      analysisAbortRef.current?.abort();
      const controller = new AbortController();
      analysisAbortRef.current = controller;
      analysisTimedOutRef.current = false;

      const timeoutId = window.setTimeout(() => {
        analysisTimedOutRef.current = true;
        controller.abort();
      }, TEXT_API_TIMEOUT_MS);

      setIsProcessing(true);
      setHasStoppedOnce(true);
      setIsViewingHistory(false);
      const label =
        providerAtRun === 'gemini'
          ? `Google AI Studio (${modelAtRun}) 正在生成會議摘要...`
          : `Agnes AI (${modelAtRun}) 正在生成會議摘要...`;
      setProcessingLabel(label);
      setStatus(providerAtRun === 'gemini' ? `✨ ${label}` : `🤖 ${label}`);

      let generationResult: { text: string; truncated: boolean };

      try {
        const prompt = buildSummaryPrompt(transcript);
        generationResult =
          providerAtRun === 'gemini'
            ? await callGeminiGenerateContent(
                geminiApiKey,
                modelAtRun,
                SYSTEM_PROMPT,
                prompt,
                controller.signal
              )
            : await callAgnesChat(
                AGNES_BASE_URL,
                effectiveKey,
                modelAtRun,
                SYSTEM_PROMPT,
                prompt,
                controller.signal
              );
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (analysisTimedOutRef.current) {
            setStatus('⏱️ AI 分析連線逾時（超過 90 秒），逐字稿已完整保留，請重試或切換模型。');
          } else {
            setStatus('⏹ 已取消 AI 分析，逐字稿已保留，可隨時點擊「✨ 重新分析」。');
          }
          return;
        }
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error('AI Analysis Error:', err);
        setStatus(`❌ 分析失敗：${errorMessage}`);
        const hint =
          providerAtRun === 'gemini'
            ? '請確認 Google AI Studio API Key 是否正確，或點擊同步按鈕切換其他最新可用模型。'
            : '請確認您的 Agnes API Key 是否正確。';
        setAnalysisResult(`## ❌ 分析失敗\n\n${errorMessage}\n\n${hint}`);
        return;
      } finally {
        window.clearTimeout(timeoutId);
        if (analysisAbortRef.current === controller) {
          analysisAbortRef.current = null;
        }
        setIsProcessing(false);
        setProcessingLabel('');
      }

      setAnalysisResult(generationResult.text);
      const truncNote = generationResult.truncated
        ? '（⚠️ 輸出達長度上限，部分內容可能截斷）'
        : '';
      setStatus(
        `✅ 分析完成 (${modelAtRun})｜${new Date().toLocaleTimeString('zh-TW')}${truncNote}`
      );
      saveToHistory(transcript, generationResult.text, providerAtRun, modelAtRun, 'stt', finalDuration);
      showToast('分析完成！已自動捲動至結果區域');
      analysisPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aiProvider, effectiveKey, geminiApiKey, saveToHistory, selectedAgnesModel, selectedGeminiModel, showToast]
  );

  // ── AI Native Audio Analysis (Gemini Direct Audio Mode - R3.1/R3.2) ──
  const analyzeAudioAsset = useCallback(
    async (asset: RecordedAudioAsset, finalDuration: number) => {
      if (!validateProviderReady()) {
        return;
      }
      if (aiProvider !== 'gemini') {
        setModalMessage('原生音訊直傳僅支援 Google AI Studio (Gemini) 模式。');
        return;
      }

      const modelAtRun = selectedGeminiModel;
      analysisAbortRef.current?.abort();
      const controller = new AbortController();
      analysisAbortRef.current = controller;
      analysisTimedOutRef.current = false;

      const timeoutId = window.setTimeout(() => {
        analysisTimedOutRef.current = true;
        controller.abort();
      }, AUDIO_API_TIMEOUT_MS);

      setIsProcessing(true);
      setHasStoppedOnce(true);
      setIsViewingHistory(false);
      const initialMsg =
        asset.size > INLINE_AUDIO_LIMIT_BYTES
          ? `準備透過 Files API 上傳大型音訊 (${formatFileSize(asset.size)})...`
          : `正在直傳音訊 (${formatFileSize(asset.size)}) 至 ${modelAtRun}...`;
      setProcessingLabel(initialMsg);
      setStatus(`✨ ${initialMsg}`);

      let generationResult: { text: string; truncated: boolean };

      try {
        const audioPrompt = buildAudioSummaryPrompt(speechLangRef.current);
        generationResult = await callGeminiWithAudio(
          geminiApiKey,
          modelAtRun,
          SYSTEM_PROMPT,
          audioPrompt,
          asset.blob,
          asset.mimeType,
          asset.name,
          controller.signal,
          (stage) => {
            setProcessingLabel(stage);
            setStatus(`✨ ${stage}`);
          }
        );
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (analysisTimedOutRef.current) {
            setStatus('⏱️ 音訊分析逾時（超過 3 分鐘），原始錄音檔已保留，可下載備份或改選 Flash 模型重試。');
          } else {
            setStatus('⏹ 已取消音訊分析，原始錄音檔已完整保留，可隨時下載或點擊「✨ 重新分析」。');
          }
          return;
        }
        const errorMessage = err instanceof Error ? err.message : String(err);
        console.error('Gemini Native Audio Error:', err);
        setStatus(`❌ 音訊分析失敗：${errorMessage}`);
        setAnalysisResult(
          `## ❌ 原生音訊分析失敗\n\n${errorMessage}\n\n💡 您的原始錄音檔已安全保留於左側面板，請先點擊「💾 下載錄音」備份，或切換其他支援音訊的 Gemini 模型後按「✨ 重新分析」。`
        );
        return;
      } finally {
        window.clearTimeout(timeoutId);
        if (analysisAbortRef.current === controller) {
          analysisAbortRef.current = null;
        }
        setIsProcessing(false);
        setProcessingLabel('');
      }

      const transcriptPlaceholder = `[原生音訊直傳分析]\n檔案名稱：${asset.name}\n檔案大小：${formatFileSize(asset.size)}\n來源：${asset.source === 'uploaded' ? '本機上傳音訊檔' : '瀏覽器 MediaRecorder 即時錄音'}\n\n（完整聲紋角色標註逐字稿已收錄於右側 AI 會議報告第 2 節）`;
      setLiveTranscript(transcriptPlaceholder);
      liveTranscriptRef.current = transcriptPlaceholder;
      setAnalysisResult(generationResult.text);
      const truncNote = generationResult.truncated
        ? '（⚠️ 輸出達長度上限，部分內容可能截斷）'
        : '';
      setStatus(
        `✅ 原生音訊分析完成 (${modelAtRun})｜${new Date().toLocaleTimeString('zh-TW')}${truncNote}`
      );
      saveToHistory(
        transcriptPlaceholder,
        generationResult.text,
        'gemini',
        modelAtRun,
        'audio',
        finalDuration
      );
      showToast('原生音訊分析完成！已自動捲動至結果區域');
      analysisPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aiProvider, geminiApiKey, saveToHistory, selectedGeminiModel, showToast]
  );

  // ── Fatal STT Abort Helper (R1.2) ──────────
  const abortSttRecordingOnError = useCallback(
    (message: string) => {
      isRecordingRef.current = false;
      setIsRecording(false);
      clearAllTimers();
      void releaseWakeLock();

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.abort?.();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }

      // Preserve any interim words captured before the error
      if (interimTranscriptRef.current.trim()) {
        liveTranscriptRef.current = appendTranscriptSegment(
          liveTranscriptRef.current,
          interimTranscriptRef.current,
          speechLangRef.current
        );
        interimTranscriptRef.current = '';
        setLiveTranscript(liveTranscriptRef.current);
      }

      setStatus(`⚠️ 錄音已中止：${message}`);
      if (!modalShownRef.current) {
        modalShownRef.current = true;
        setModalMessage(message);
      }
    },
    [clearAllTimers, releaseWakeLock]
  );

  // ── Flush & Stop STT Recording Safely (R1.1 & R1.4) ──
  const finishSttRecording = useCallback(
    async (shouldAnalyze: boolean) => {
      if (isStoppingRef.current) return;
      isStoppingRef.current = true;
      setIsStopping(true);
      isRecordingRef.current = false;
      setIsRecording(false);
      clearAllTimers();
      void releaseWakeLock();

      const activeRecognition = recognitionRef.current;
      if (activeRecognition) {
        // Wait briefly for browser SpeechRecognition to emit its final onresult + onend
        await new Promise<void>((resolve) => {
          let settled = false;
          const finishWait = () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(fallbackTimer);
            resolve();
          };
          const fallbackTimer = window.setTimeout(finishWait, STOP_FLUSH_TIMEOUT_MS);

          activeRecognition.onend = finishWait;
          activeRecognition.onerror = finishWait;
          try {
            activeRecognition.stop();
          } catch {
            finishWait();
          }
        });

        try {
          activeRecognition.onresult = null;
          activeRecognition.onerror = null;
          activeRecognition.onend = null;
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }

      // Flush any remaining interim text so the last spoken sentence is never lost
      if (interimTranscriptRef.current.trim()) {
        liveTranscriptRef.current = appendTranscriptSegment(
          liveTranscriptRef.current,
          interimTranscriptRef.current,
          speechLangRef.current
        );
        interimTranscriptRef.current = '';
      }

      const capturedTranscript = liveTranscriptRef.current.trim();
      setLiveTranscript(capturedTranscript);
      setIsStopping(false);
      isStoppingRef.current = false;

      if (!capturedTranscript) {
        setStatus('⚠️ 未偵測到任何語音內容，請檢查麥克風後重試。');
        return;
      }

      setHasStoppedOnce(true);

      if (shouldAnalyze) {
        await analyzeTextTranscript(capturedTranscript, durationRef.current);
      } else {
        setStatus('⏸️ 本段錄音已自動暫停，逐字稿已保留。可點擊「🎙️ Continue Recording」續錄或點擊「✨ 重新分析」產出摘要。');
      }
    },
    [analyzeTextTranscript, clearAllTimers, releaseWakeLock]
  );

  // ── Segment 4-minute auto-pause effect (R1.4 — zero side effects in updater, StrictMode safe) ──
  useEffect(() => {
    if (effectiveMode !== 'stt') return;
    if (!isRecording) return;
    if (segmentTimer < SEGMENT_LIMIT) return;

    void finishSttRecording(false).then(() => {
      if (!modalShownRef.current) {
        modalShownRef.current = true;
        setModalMessage(
          `⏱️ 單段錄音已達 ${Math.floor(SEGMENT_LIMIT / 60)} 分鐘上限並自動暫停。\n目前已完整保留逐字稿，您可點擊「🎙️ Continue Recording」接續下一段，或點擊「✨ 重新分析」立即產生摘要。`
        );
      }
    });
  }, [effectiveMode, finishSttRecording, isRecording, segmentTimer]);

  // ── Start Native Audio Recording via MediaRecorder (R3.1) ──
  const startAudioRecording = async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setModalMessage('您的瀏覽器不支援麥克風音訊錄製（getUserMedia）。請使用最新版 Chrome / Edge / Safari 並在 HTTPS 環境下運行。');
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      setModalMessage('您的瀏覽器不支援 MediaRecorder，請改切換為「即時語音轉字 (STT)」模式。');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        isRecordingRef.current = false;
        setIsRecording(false);
        clearAllTimers();
        stopMediaStreamTracks();
        void releaseWakeLock();
        setModalMessage('麥克風錄音發生錯誤，已中止錄音。');
      };

      // Reset current session for a fresh native audio recording
      replaceAudioAsset(null);
      setLiveTranscript('');
      liveTranscriptRef.current = '';
      setAnalysisResult('');
      setIsViewingHistory(false);
      setIsEditingTranscript(false);
      setIsTranscriptEdited(false);
      setDuration(0);
      durationRef.current = 0;

      recorder.start(1000); // collect chunks every second for safety
      isRecordingRef.current = true;
      setIsRecording(true);
      startAudioMeter(stream);
      setStatus('🔴 原生音訊錄製中（無 4 分鐘限制）... 結束後將直接傳送真實音訊給 Gemini 分析。');
      void requestWakeLock();

      timerRef.current = window.setInterval(() => {
        durationRef.current += 1;
        setDuration(durationRef.current);
      }, 1000);
    } catch (err: unknown) {
      stopMediaStreamTracks();
      isRecordingRef.current = false;
      setIsRecording(false);
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setModalMessage('麥克風權限被拒絕。請點擊網址列左側的鎖頭圖示，選擇「允許使用麥克風」後再試。');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setModalMessage('找不到可用的麥克風裝置。請確認麥克風已正確連接且未被系統停用。');
      } else {
        setModalMessage(`無法啟動麥克風錄音：${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };

  const stopAudioRecording = async () => {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    setIsStopping(true);
    isRecordingRef.current = false;
    setIsRecording(false);
    clearAllTimers();
    void releaseWakeLock();

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;

    if (!recorder || recorder.state === 'inactive') {
      stopMediaStreamTracks();
      setIsStopping(false);
      isStoppingRef.current = false;
      return;
    }

    const mimeType = recorder.mimeType || getSupportedAudioMimeType() || 'audio/webm';

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      try {
        recorder.stop();
      } catch {
        resolve();
      }
    });

    stopMediaStreamTracks();
    const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
    audioChunksRef.current = [];
    setIsStopping(false);
    isStoppingRef.current = false;

    if (audioBlob.size < 512) {
      setStatus('⚠️ 錄音檔案過短或未擷取到音訊，請重試。');
      return;
    }

    const ext = getFileExtensionForMime(mimeType);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const asset: RecordedAudioAsset = {
      blob: audioBlob,
      mimeType,
      name: `Meeting_${timestamp}.${ext}`,
      size: audioBlob.size,
      source: 'recorded',
    };
    replaceAudioAsset(asset);
    await analyzeAudioAsset(asset, durationRef.current);
  };

  // ── Start Speech Recognition (STT Mode) ────
  const startSttRecording = () => {
    // Web Speech API types are not available in all TypeScript versions
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setModalMessage('您的瀏覽器不支援 Web Speech API。\n請使用 Chrome 或 Edge 瀏覽器，並確保在 HTTPS 或 localhost 環境下運行。');
      return;
    }

    const continuing = hasStoppedOnce && !isViewingHistory;
    if (!continuing) {
      setLiveTranscript('');
      setAnalysisResult('');
      liveTranscriptRef.current = '';
      interimTranscriptRef.current = '';
      setDuration(0);
      durationRef.current = 0;
      setIsViewingHistory(false);
      replaceAudioAsset(null);
    } else if (liveTranscriptRef.current && !liveTranscriptRef.current.endsWith('\n')) {
      liveTranscriptRef.current = `${liveTranscriptRef.current}\n`;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition: any = new SpeechRecognitionAPI();
    // On Android Chrome, continuous=true frequently emits cumulative duplicates; single-turn + seamless restart is cleaner.
    recognition.continuous = !isAndroidBrowser();
    recognition.interimResults = true;
    recognition.lang = speechLang;
    recognitionRef.current = recognition;
    networkRetryCountRef.current = 0;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      networkRetryCountRef.current = 0;
      let interimTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const segment: string = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) {
          liveTranscriptRef.current = appendTranscriptSegment(
            liveTranscriptRef.current,
            segment,
            speechLangRef.current
          );
        } else {
          interimTranscript += segment;
        }
      }
      interimTranscriptRef.current = interimTranscript.trim();
      const combined =
        liveTranscriptRef.current +
        (interimTranscriptRef.current ? ` [${interimTranscriptRef.current}]` : '');
      setLiveTranscript(combined);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onerror = (event: any) => {
      const errCode: string = event?.error || 'unknown';
      console.error('Speech Recognition Error:', errCode);

      if (errCode === 'no-speech' || errCode === 'aborted') {
        return;
      }

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        abortSttRecordingOnError(
          '麥克風權限被拒絕或語音辨識服務未啟用。請點擊網址列左側的鎖頭圖示，選擇「允許使用麥克風」後重試。'
        );
        return;
      }

      if (errCode === 'audio-capture') {
        abortSttRecordingOnError(
          '找不到可用的麥克風，或麥克風正被其他應用程式佔用。請檢查音訊輸入裝置後重試。'
        );
        return;
      }

      if (errCode === 'language-not-supported') {
        abortSttRecordingOnError(`瀏覽器不支援目前選擇的語音辨識語言 (${speechLangRef.current})。`);
        return;
      }

      if (errCode === 'network') {
        networkRetryCountRef.current += 1;
        if (networkRetryCountRef.current > 2) {
          abortSttRecordingOnError(
            '語音辨識網路連線連續中斷。目前已保留先前辨識出的逐字稿，請確認網路恢復後繼續錄音。'
          );
        }
        return;
      }

      abortSttRecordingOnError(`語音辨識發生錯誤 (${errCode})，已保留目前逐字稿。`);
    };

    recognition.onend = () => {
      if (!recognitionRef.current || !isRecordingRef.current || isStoppingRef.current) {
        return;
      }

      // Preserve any mid-sentence interim transcript before Chrome's ~60s auto-restart
      if (interimTranscriptRef.current.trim()) {
        liveTranscriptRef.current = appendTranscriptSegment(
          liveTranscriptRef.current,
          interimTranscriptRef.current,
          speechLangRef.current
        );
        interimTranscriptRef.current = '';
        setLiveTranscript(liveTranscriptRef.current);
      }

      const delay = networkRetryCountRef.current > 0 ? 1000 : 80;
      restartTimeoutRef.current = window.setTimeout(() => {
        if (recognitionRef.current && isRecordingRef.current && !isStoppingRef.current) {
          try {
            recognitionRef.current.start();
          } catch {
            // Ignore InvalidStateError if already restarting
          }
        }
      }, delay);
    };

    try {
      recognition.start();
      isRecordingRef.current = true;
      setIsRecording(true);
      setStatus(
        continuing
          ? '🔴 繼續錄音中... 已合併先前內容並累計時長。'
          : '🔴 錄音中... 請開始說話，語音將即時轉換為文字。'
      );
      void requestWakeLock();

      timerRef.current = window.setInterval(() => {
        durationRef.current += 1;
        setDuration(durationRef.current);
      }, 1000);

      setSegmentTimer(0);
      segmentIntervalRef.current = window.setInterval(() => {
        setSegmentTimer((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('Failed to start speech recognition:', err);
      isRecordingRef.current = false;
      setIsRecording(false);
      recognitionRef.current = null;
      setModalMessage('無法啟動語音辨識，請確認麥克風權限後重試。');
    }
  };

  const handleStartRecording = () => {
    if (!validateProviderReady()) return;
    if (isRecordingRef.current || isStoppingRef.current || isProcessing) return;

    setIsEditingTranscript(false);
    setIsTranscriptEdited(false);
    if (effectiveMode === 'audio') {
      void startAudioRecording();
    } else {
      startSttRecording();
    }
  };

  const handleStopRecording = () => {
    if (isStoppingRef.current) return;
    if (effectiveMode === 'audio') {
      void stopAudioRecording();
    } else {
      void finishSttRecording(true);
    }
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!validateProviderReady()) return;
    if (aiProvider !== 'gemini') {
      setModalMessage('上傳錄音檔分析僅支援 Google AI Studio (Gemini) 模式。');
      return;
    }

    const mimeType = inferAudioMimeType(file);
    const asset: RecordedAudioAsset = {
      blob: file,
      mimeType,
      name: file.name,
      size: file.size,
      source: 'uploaded',
    };
    setDuration(0);
    durationRef.current = 0;
    setIsEditingTranscript(false);
    setIsTranscriptEdited(false);
    replaceAudioAsset(asset);
    setView('current');
    void analyzeAudioAsset(asset, 0);
  };

  const handleTranscriptEditChange = (nextValue: string) => {
    setLiveTranscript(nextValue);
    liveTranscriptRef.current = nextValue;
    setIsTranscriptEdited(true);
  };

  const handleReanalyze = () => {
    if (isRecording || isStopping || isProcessing) return;
    setIsEditingTranscript(false);
    if (recordedAudio && aiProvider === 'gemini' && !isTranscriptEdited) {
      void analyzeAudioAsset(recordedAudio, durationRef.current);
      return;
    }
    const text = liveTranscript.trim();
    if (!text) return;
    void analyzeTextTranscript(text, durationRef.current);
  };

  const remainingSegmentSeconds = Math.max(0, SEGMENT_LIMIT - segmentTimer);
  const canStartNewMeeting =
    !isRecording &&
    !isStopping &&
    !isProcessing &&
    Boolean(liveTranscript || analysisResult || recordedAudio || hasStoppedOnce);

  // ── UI ─────────────────────────────────────
  return (
    <div className="app-container">
      {/* ── Left Sidebar Controls ─────────────────── */}
      <aside className="sidebar glass-card">
        <header className="app-header">
          <h1>🎙️ MeetingSummary Pro</h1>
          <p>
            Powered by {aiProvider === 'gemini' ? 'Google AI Studio' : 'Agnes AI'} · {activeModelName}
          </p>
        </header>

        {/* AI Provider, Dynamic Model & Language Config */}
        <div className="api-config-wrapper">
          <div className="api-config">
            <label className="config-label" htmlFor="ai-provider">
              AI 服務供應商
            </label>
            <select
              id="ai-provider"
              value={aiProvider}
              onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
              className="provider-select"
              disabled={isRecording || isStopping || isProcessing}
              title="選擇 AI 服務供應商"
            >
              <option value="agnes">🤖 Agnes AI（內建）</option>
              <option value="gemini">✨ Google AI Studio (Gemini)</option>
            </select>

            {aiProvider === 'agnes' ? (
              <div className="gemini-config-group">
                {BUILTIN_KEY && (
                  <div className="key-badge-area">
                    <span className="key-badge">🔐 API Key 已內建</span>
                  </div>
                )}
                {!BUILTIN_KEY && (
                  <div className="key-input-area">
                    <p className="key-warning">⚠️ 請在 GitHub Actions Secrets 設定 VITE_AGNES_API_KEY</p>
                  </div>
                )}
                <div className="config-label-row">
                  <label className="config-label" htmlFor="agnes-model">
                    Agnes 模型（即時同步）
                  </label>
                  <button
                    type="button"
                    className={`sync-models-btn ${isLoadingAgnesModels ? 'loading' : ''}`}
                    onClick={handleManualSyncAgnesModels}
                    disabled={
                      isLoadingAgnesModels ||
                      !BUILTIN_KEY ||
                      isRecording ||
                      isStopping ||
                      isProcessing
                    }
                    title="向 Agnes AI 重新抓取最新可用模型清單"
                  >
                    <span className="sync-icon">🔄</span>
                    {isLoadingAgnesModels ? '同步中...' : '同步模型'}
                  </button>
                </div>
                <select
                  id="agnes-model"
                  value={selectedAgnesModel}
                  onChange={(e) => handleAgnesModelChange(e.target.value)}
                  className="provider-select"
                  disabled={isLoadingAgnesModels || isRecording || isStopping || isProcessing}
                  title="選擇 Agnes AI 模型"
                >
                  {agnesModels.length > 0 ? (
                    agnesModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.displayName} ({model.id})
                      </option>
                    ))
                  ) : (
                    <option value={selectedAgnesModel || AGNES_FALLBACK_MODEL}>
                      {isLoadingAgnesModels
                        ? '正在向 Agnes AI 同步最新模型...'
                        : `Agnes 3.0 Flash (${selectedAgnesModel || AGNES_FALLBACK_MODEL})`}
                    </option>
                  )}
                </select>
                {agnesModelsError && (
                  <p className="models-error">
                    ⚠️ 清單同步失敗（已預設使用 {selectedAgnesModel || AGNES_FALLBACK_MODEL}）
                  </p>
                )}
                {!agnesModelsError && agnesModels.length > 0 && (
                  <div className="model-meta-box">
                    <span className="model-sync-status">
                      ✅ 已同步 {agnesModels.length} 款模型
                      {agnesModelsSyncedAt ? ` · ${agnesModelsSyncedAt}` : ''}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="gemini-config-group">
                <div className="config-label-row">
                  <label className="config-label" htmlFor="gemini-api-key">
                    Google AI Studio API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="api-key-link"
                  >
                    取得 Key ↗
                  </a>
                </div>
                <div className="key-input-row">
                  <input
                    id="gemini-api-key"
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiApiKey}
                    onChange={(e) => handleGeminiKeyChange(e.target.value)}
                    placeholder="貼上 AIza... API Key"
                    className="api-key-input"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={isRecording || isStopping || isProcessing}
                  />
                  <button
                    type="button"
                    className="key-toggle-btn"
                    onClick={() => setShowGeminiKey((prev) => !prev)}
                    title={showGeminiKey ? '隱藏 API Key' : '顯示 API Key'}
                    aria-label={showGeminiKey ? '隱藏 API Key' : '顯示 API Key'}
                  >
                    {showGeminiKey ? '🙈' : '👁️'}
                  </button>
                </div>

                <div className="config-label-row">
                  <label className="config-label" htmlFor="gemini-model">
                    AI 模型（即時同步）
                  </label>
                  <button
                    type="button"
                    className={`sync-models-btn ${isLoadingModels ? 'loading' : ''}`}
                    onClick={handleManualSyncModels}
                    disabled={
                      isLoadingModels ||
                      !sanitizeApiKey(geminiApiKey) ||
                      isRecording ||
                      isStopping ||
                      isProcessing
                    }
                    title="向 Google AI Studio 重新抓取最新可用模型清單"
                  >
                    <span className="sync-icon">🔄</span>
                    {isLoadingModels ? '同步中...' : '同步模型'}
                  </button>
                </div>

                <select
                  id="gemini-model"
                  value={selectedGeminiModel}
                  onChange={(e) => handleGeminiModelChange(e.target.value)}
                  className="provider-select"
                  disabled={
                    isLoadingModels ||
                    geminiModels.length === 0 ||
                    isRecording ||
                    isStopping ||
                    isProcessing
                  }
                  title="選擇 Google AI Studio 模型"
                >
                  {!sanitizeApiKey(geminiApiKey) ? (
                    <option value="">請先輸入 API Key 以載入最新模型</option>
                  ) : isLoadingModels ? (
                    <option value="">正在向 Google AI Studio 同步模型...</option>
                  ) : geminiModels.length === 0 ? (
                    <option value="">尚無可用模型</option>
                  ) : (
                    geminiModels.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.displayName} ({model.id})
                      </option>
                    ))
                  )}
                </select>

                {modelsError && <p className="models-error">⚠️ {modelsError}</p>}

                {!modelsError && geminiModels.length > 0 && (
                  <div className="model-meta-box">
                    <span className="model-sync-status">
                      ✅ 已同步 {geminiModels.length} 款模型
                      {modelsSyncedAt ? ` · ${modelsSyncedAt}` : ''}
                    </span>
                    {selectedGeminiModelInfo?.inputTokenLimit && (
                      <span className="model-token-badge">
                        Context: {formatTokenLimit(selectedGeminiModelInfo.inputTokenLimit)}
                      </span>
                    )}
                  </div>
                )}

                <label className="config-label" htmlFor="recording-mode">
                  錄音與整合模式
                </label>
                <div id="recording-mode" className="mode-switch" role="group" aria-label="錄音模式">
                  <button
                    type="button"
                    className={`mode-switch-btn ${effectiveMode === 'audio' ? 'active' : ''}`}
                    onClick={() => handleRecordingModeChange('audio')}
                    disabled={isRecording || isStopping || isProcessing}
                    title="直接錄製真實音訊並直傳 Gemini，支援聲紋語者分離與音訊上傳"
                  >
                    🎙️ 原生音訊直傳
                  </button>
                  <button
                    type="button"
                    className={`mode-switch-btn ${effectiveMode === 'stt' ? 'active' : ''}`}
                    onClick={() => handleRecordingModeChange('stt')}
                    disabled={isRecording || isStopping || isProcessing}
                    title="由瀏覽器即時轉文字後送交 Gemini 摘要"
                  >
                    📝 即時語音轉字
                  </button>
                </div>
              </div>
            )}

            <label className="config-label" htmlFor="speech-lang">
              主要會議語言
            </label>
            <select
              id="speech-lang"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="provider-select"
              disabled={isRecording || isStopping}
              title="語音辨識語言"
            >
              <option value="zh-TW">🇹🇼 繁體中文</option>
              <option value="zh-CN">🇨🇳 簡體中文</option>
              <option value="en-US">🇺🇸 English (US)</option>
              <option value="ja-JP">🇯🇵 日本語</option>
            </select>
          </div>
          <p className="privacy-note">
            {aiProvider === 'gemini'
              ? effectiveMode === 'audio'
                ? '🔒 原生音訊模式：錄音直傳 Google AI Studio（>15MB 自動透過 Files API 上傳並於分析後自動刪除）'
                : '🔒 語音在瀏覽器本地辨識，API Key 僅存於本機，文字摘要請求直接傳送至 Google AI Studio'
              : '🔒 語音在瀏覽器本地辨識，僅文字摘要請求傳送至 Agnes AI'}
          </p>
        </div>

        {/* Recording Controls */}
        <div className="record-controls">
          <div className="recording-status">
            {isRecording && <span className="recording-indicator"></span>}
            <span className="timer">{formatTime(duration)}</span>
            {isRecording && effectiveMode === 'stt' && segmentTimer >= SEGMENT_WARN_TIME && (
              <span className="segment-warning">
                ⚠️ 本段剩餘 {remainingSegmentSeconds} 秒
              </span>
            )}
          </div>

          {isRecording && effectiveMode === 'audio' && (
            <div className="mic-level-wrapper" aria-label="即時收音音量">
              <div className="mic-level-label">
                <span>🎙️ 收音音量</span>
                <span>{audioLevel > 5 ? '收音中' : '待機 / 安靜'}</span>
              </div>
              <div className="mic-level-track">
                <div
                  className="mic-level-fill"
                  style={{ width: `${Math.max(4, audioLevel)}%` }}
                />
              </div>
            </div>
          )}

          <button
            id="record-btn"
            className={`record-btn ${isRecording ? 'active' : ''}`}
            onClick={isRecording ? handleStopRecording : handleStartRecording}
            disabled={isProcessing || isStopping}
          >
            {isStopping
              ? '⏳ 正在整理最後語句...'
              : isRecording
              ? '⏹ Stop & Analyze'
              : isProcessing
              ? '⏳ Analyzing...'
              : effectiveMode === 'stt' && hasStoppedOnce && !isViewingHistory
              ? '🎙️ Continue Recording'
              : effectiveMode === 'audio'
              ? '🎙️ Start Audio Recording'
              : '▶ Start Meeting'}
          </button>

          {isProcessing && (
            <button
              type="button"
              className="secondary-action-btn danger"
              onClick={handleCancelAnalysis}
            >
              ⏹ 取消分析
            </button>
          )}

          {aiProvider === 'gemini' && effectiveMode === 'audio' && !isRecording && !isProcessing && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.m4a,.wav,.webm,.ogg,.aac,.flac"
                onChange={handleAudioFileUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="secondary-action-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={isStopping}
              >
                📂 上傳會議錄音檔分析
              </button>
            </>
          )}

          {canStartNewMeeting && (
            <button
              type="button"
              className="secondary-action-btn"
              onClick={startNewMeeting}
              title="清空目前畫面並開始新會議（保留歷史紀錄與 API Key）"
            >
              ➕ 開始新會議
            </button>
          )}
        </div>

        <footer className="app-footer">
          <p>
            © 2026 MeetingSummary Pro · {aiProvider === 'gemini' ? 'Google AI Studio' : 'Agnes AI'} ·{' '}
            {effectiveMode === 'audio' ? 'Native Audio' : 'Web Speech API'}
          </p>
          <button onClick={resetAll} className="reset-btn" title="重置系統（將清除所有紀錄與設定）">
            🔄 Reset All
          </button>
        </footer>
      </aside>

      {/* ── Right Main Content Area ───────────────── */}
      <main className="main-content">
        <div className="view-toggle">
          <button
            className={view === 'current' ? 'active' : ''}
            onClick={() => setView('current')}
          >
            Current
          </button>
          <button
            className={view === 'history' ? 'active' : ''}
            onClick={() => setView('history')}
          >
            History ({history.length})
          </button>
        </div>

        {storageWarning && (
          <div className="storage-warning-banner" role="alert">
            <span>{storageWarning}</span>
            <button
              type="button"
              className="banner-dismiss-btn"
              onClick={() => setStorageWarning(null)}
              aria-label="關閉提醒"
            >
              ×
            </button>
          </div>
        )}

        {/* ── Content Grid ───────────────────── */}
        <div className="content-grid">
          {view === 'current' ? (
            <>
              {/* Live Transcript / Audio Panel */}
              <section className="transcript-panel glass-card">
                <div className="panel-header">
                  <h3>
                    {effectiveMode === 'audio' && recordedAudio
                      ? '🎧 Audio Capture'
                      : '📝 Live Transcript'}
                  </h3>
                  <div className="export-actions">
                    {!isRecording && !isStopping && (
                      <button
                        type="button"
                        onClick={() => setIsEditingTranscript((prev) => !prev)}
                        disabled={isProcessing}
                        title={isEditingTranscript ? '完成編修逐字稿' : '手動編修或貼上外部逐字稿'}
                        className={`icon-btn ${isEditingTranscript ? 'active' : ''}`}
                      >
                        {isEditingTranscript ? '✅ 完成' : '✏️ 編輯'}
                      </button>
                    )}
                    {(liveTranscript || recordedAudio) && !isRecording && !isStopping && (
                      <button
                        onClick={handleReanalyze}
                        disabled={isProcessing}
                        title="使用目前選擇的模型重新生成摘要"
                        className="icon-btn"
                      >
                        ✨ 重新分析
                      </button>
                    )}
                    <button
                      onClick={() => void copySummaryMarkdown()}
                      disabled={!analysisResult && !liveTranscript}
                      title="複製 Markdown"
                      className="icon-btn"
                    >
                      📋 複製
                    </button>
                    <button
                      onClick={exportToMarkdown}
                      disabled={!analysisResult && !liveTranscript}
                      title="Export Markdown"
                      className="icon-btn"
                    >
                      📄 MD
                    </button>
                    <button
                      onClick={exportToPDF}
                      disabled={!analysisResult && !liveTranscript}
                      title="Print PDF"
                      className="icon-btn"
                    >
                      🖨️ PDF
                    </button>
                  </div>
                </div>
                <div className="scroll-area">
                  {recordedAudio && audioPreviewUrl && (
                    <div className="audio-backup-card">
                      <div className="audio-backup-header">
                        <div>
                          <strong>🎵 {recordedAudio.name}</strong>
                          <span className="audio-backup-meta">
                            {formatFileSize(recordedAudio.size)} ·{' '}
                            {recordedAudio.size > INLINE_AUDIO_LIMIT_BYTES
                              ? 'Files API 長音訊直傳'
                              : 'Inline 原生音訊直傳'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={downloadRecordedAudio}
                          title="下載原始錄音檔備份"
                        >
                          💾 下載錄音
                        </button>
                      </div>
                      <audio controls src={audioPreviewUrl} className="audio-player" />
                    </div>
                  )}

                  {isEditingTranscript ? (
                    <div className="transcript-editor-wrap">
                      <textarea
                        className="transcript-editor"
                        value={liveTranscript}
                        onChange={(e) => handleTranscriptEditChange(e.target.value)}
                        placeholder="可在此修正專有名詞、人名與錯字，或直接貼上外部會議逐字稿，完成後點擊上方「✨ 重新分析」產生報告..."
                      />
                      <div className="transcript-editor-footer">
                        <span>字數：{liveTranscript.length}</span>
                        <span>修改後點擊「✨ 重新分析」將以文字內容重跑摘要</span>
                      </div>
                    </div>
                  ) : (
                    <>
                      {!liveTranscript && !recordedAudio && !isRecording && (
                        <div className="empty-state-guide">
                          <h4>📘 使用說明</h4>
                          <ol>
                            <li>選擇 <strong>AI 服務供應商</strong>（Agnes AI 3.0+ 或 Google AI Studio，均即時同步最新模型）</li>
                            <li>若使用 Google AI Studio，貼上 API Key 即自動同步最新可用模型</li>
                            <li>
                              選擇錄音模式：<strong>原生音訊直傳</strong>（支援長會議與錄音檔上傳、真實聲紋語者分離）或 <strong>即時語音轉字</strong>
                            </li>
                            <li>點擊 <strong>Start</strong> 開始錄音，或點上方 <strong>✏️ 編輯</strong> 直接貼上逐字稿分析</li>
                            <li>需要開啟下一場會議時，點擊左側 <strong>➕ 開始新會議</strong>（不影響歷史紀錄）</li>
                          </ol>
                          <p className="tip">💡 錄音期間系統會自動申請螢幕防休眠（Wake Lock），避免鎖屏中斷收音。</p>
                        </div>
                      )}
                      {liveTranscript && (
                        <div className={`summary-content ${isRecording ? 'live-mode' : 'markdown'}`}>
                          {liveTranscript}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* Analysis Result Panel */}
              <section ref={analysisPanelRef} className="summary-panel glass-card">
                <div className="panel-header">
                  <h3>{aiProvider === 'gemini' ? '✨ Gemini Analysis' : '🤖 Agnes Analysis'}</h3>
                </div>
                <div className="scroll-area">
                  <div className="summary-content">
                    {isProcessing && (
                      <div className="loading-spinner">
                        <span className="spinner-icon">⚙️</span>{' '}
                        {processingLabel || '正在生成會議摘要...'}
                      </div>
                    )}
                    {!isProcessing && !analysisResult && (
                      <p className="empty-state">{status}</p>
                    )}
                    {!isProcessing && analysisResult && (
                      <>
                        <p className="status-badge">{status}</p>
                        <div className="markdown">
                          <MarkdownRenderer content={analysisResult} />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className="history-panel glass-card full-width">
              <h3>📂 Meeting History</h3>
              <div className="scroll-area">
                {history.length === 0 ? (
                  <p className="empty-state">尚無儲存的會議紀錄。</p>
                ) : (
                  <div className="history-list">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="history-item"
                        onClick={() => loadHistoryItem(item)}
                      >
                        <div className="history-info">
                          <span className="history-date">{item.date}</span>
                          <span className="history-meta">
                            {item.model || AGNES_FALLBACK_MODEL}
                            {item.mode === 'audio' ? ' · 🎙️ 原生音訊' : ''}
                            {' · '}
                            {formatTime(item.duration)}
                          </span>
                        </div>
                        <button
                          className="delete-btn"
                          onClick={(e) => deleteHistoryItem(item.id, e)}
                          title="刪除此紀錄"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* ── Toast Notification ─────────────────── */}
      {showResultToast && (
        <div className="toast-notification">
          <span className="toast-icon">✅</span>
          <span className="toast-text">{toastText}</span>
        </div>
      )}

      {/* ── Error Modal ──────────────────────── */}
      {modalMessage && (
        <div
          className="modal-overlay"
          onClick={() => {
            setModalMessage(null);
            modalShownRef.current = false;
          }}
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <span className="modal-icon">⚠️</span>
            <p className="modal-text">{modalMessage}</p>
            <button
              className="modal-close-btn"
              onClick={() => {
                setModalMessage(null);
                modalShownRef.current = false;
              }}
            >
              確定
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
