import React, { useState, useRef, useEffect, useCallback } from 'react';
import './App.css';
import {
  type GeminiModelInfo,
  callGeminiGenerateContent,
  fetchGeminiModels,
  formatTokenLimit,
  sanitizeApiKey,
} from './services/geminiApi';

// ─────────────────────────────────────────────
// Agnes AI Configuration
// ─────────────────────────────────────────────
const AGNES_BASE_URL = import.meta.env.VITE_AGNES_BASE_URL || 'https://apihub.agnes-ai.com/v1';
const AGNES_CHAT_MODEL = import.meta.env.VITE_AGNES_CHAT_MODEL || 'agnes-2.0-flash';
// Built-in key injected at CI build time (not in source code)
const BUILTIN_KEY: string = import.meta.env.VITE_AGNES_API_KEY || '';

const SYSTEM_PROMPT =
  '你是一位專業的行政助理與戰略分析師。使用者會提供一份會議逐字稿，請依照指定的 Markdown 格式輸出分析報告，使用繁體中文 (zh-TW)，保持專業、簡潔的語氣。';

const STORAGE_KEYS = {
  history: 'meeting_history_v2',
  provider: 'meeting_ai_provider',
  geminiApiKey: 'meeting_gemini_api_key',
  geminiModel: 'meeting_gemini_model',
} as const;

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
type AIProvider = 'agnes' | 'gemini';

interface MeetingRecord {
  id: string;
  date: string;
  duration: number;
  transcript: string;
  summary: string;
  provider?: AIProvider;
  model?: string;
}

// Web Speech API is accessed via window at runtime; typed as any to avoid lib.dom coverage gaps.

// ─────────────────────────────────────────────
// Agnes AI Chat API caller
// ─────────────────────────────────────────────
async function callAgnesChat(apiKey: string, userMessage: string): Promise<string> {
  const response = await fetch(`${AGNES_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: AGNES_CHAT_MODEL,
      messages: [
        {
          role: 'system',
          content: SYSTEM_PROMPT,
        },
        {
          role: 'user',
          content: userMessage,
        },
      ],
      temperature: 0.4,
      max_tokens: 4096,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Agnes API Error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('Agnes API returned empty content.');
  return content;
}

// ─────────────────────────────────────────────
// Summary prompt builder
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

function getInitialStatus(provider: AIProvider): string {
  if (provider === 'gemini') {
    return '✨ 請輸入 Google AI Studio API Key，系統將自動同步最新可用模型。';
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
    const saved = localStorage.getItem(STORAGE_KEYS.provider);
    return saved === 'gemini' ? 'gemini' : 'agnes';
  });
  const [geminiApiKey, setGeminiApiKey] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.geminiApiKey) || ''
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiModels, setGeminiModels] = useState<GeminiModelInfo[]>([]);
  const [selectedGeminiModel, setSelectedGeminiModel] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.geminiModel) || ''
  );
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [modelsSyncedAt, setModelsSyncedAt] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [view, setView] = useState<'current' | 'history'>('current');
  const [history, setHistory] = useState<MeetingRecord[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.history);
    return saved ? JSON.parse(saved) : [];
  });
  const [liveTranscript, setLiveTranscript] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<string>('');
  const [status, setStatus] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.provider);
    return getInitialStatus(saved === 'gemini' ? 'gemini' : 'agnes');
  });
  const [duration, setDuration] = useState(0);
  const [speechLang, setSpeechLang] = useState('zh-TW');
  const [showResultToast, setShowResultToast] = useState(false);
  const [modalMessage, setModalMessage] = useState<string | null>(null);
  const [hasStoppedOnce, setHasStoppedOnce] = useState(false);
  const [segmentTimer, setSegmentTimer] = useState(0);
  const segmentIntervalRef = useRef<number | null>(null);
  const SEGMENT_LIMIT = 4 * 60; // 4 minutes per segment
  const SEGMENT_WARN_TIME = 3 * 60; // Warn at 3 minutes
  const analysisPanelRef = useRef<HTMLDivElement>(null);
  const modalShownRef = useRef<boolean>(false);
  const manualSyncAbortRef = useRef<AbortController | null>(null);

  // Effective Agnes key: always use built-in key
  const effectiveKey = BUILTIN_KEY;

  // Refs
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<number | null>(null);
  const liveTranscriptRef = useRef<string>('');
  const isRecordingRef = useRef<boolean>(false);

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
          localStorage.setItem(STORAGE_KEYS.geminiModel, next);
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
    localStorage.setItem(STORAGE_KEYS.provider, nextProvider);
    if (!isRecording && !isProcessing && !analysisResult) {
      setStatus(getInitialStatus(nextProvider));
    }
  };

  const handleGeminiKeyChange = (nextKey: string) => {
    setGeminiApiKey(nextKey);
    localStorage.setItem(STORAGE_KEYS.geminiApiKey, nextKey);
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
    localStorage.setItem(STORAGE_KEYS.geminiModel, nextModel);
  };

  const activeModelName =
    aiProvider === 'gemini' ? selectedGeminiModel || '未選擇模型' : AGNES_CHAT_MODEL;
  const selectedGeminiModelInfo = geminiModels.find((m) => m.id === selectedGeminiModel);

  // ── Auto-scroll to analysis result when analysis completes ──
  // The toast state update here is intentional to provide visual feedback
  useEffect(() => {
    if (analysisResult && !isProcessing && !isRecording) {
      // Show toast notification
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowResultToast(true);
      const timer = setTimeout(() => setShowResultToast(false), 4000);

      // Auto-scroll to analysis panel
      if (analysisPanelRef.current) {
        analysisPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }

      return () => clearTimeout(timer);
    }
  }, [analysisResult, isProcessing, isRecording]);

  // ── Helpers ────────────────────────────────
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const saveToHistory = (
    transcript: string,
    summary: string,
    provider: AIProvider,
    model: string
  ) => {
    const newRecord: MeetingRecord = {
      id: Date.now().toString(),
      date: new Date().toLocaleString('zh-TW'),
      duration,
      transcript,
      summary,
      provider,
      model,
    };
    const updated = [newRecord, ...history];
    setHistory(updated);
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(updated));
  };

  const deleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = history.filter((item) => item.id !== id);
    setHistory(updated);
    localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(updated));
  };

  const resetAll = () => {
    if (!confirm('確定要重置所有資料嗎？這將清除所有歷史紀錄與設定。')) return;
    manualSyncAbortRef.current?.abort();
    localStorage.removeItem(STORAGE_KEYS.history);
    localStorage.removeItem(STORAGE_KEYS.provider);
    localStorage.removeItem(STORAGE_KEYS.geminiApiKey);
    localStorage.removeItem(STORAGE_KEYS.geminiModel);
    setHistory([]);
    setAiProvider('agnes');
    setGeminiApiKey('');
    setShowGeminiKey(false);
    setGeminiModels([]);
    setSelectedGeminiModel('');
    setIsLoadingModels(false);
    setModelsError(null);
    setModelsSyncedAt(null);
    setLiveTranscript('');
    liveTranscriptRef.current = '';
    setAnalysisResult('');
    setDuration(0);
    setView('current');
    setHasStoppedOnce(false);
    setStatus(getInitialStatus('agnes'));
  };

  const loadHistoryItem = (item: MeetingRecord) => {
    setLiveTranscript(item.transcript);
    liveTranscriptRef.current = item.transcript;
    setAnalysisResult(item.summary);
    setDuration(item.duration);
    setView('current');
  };

  const exportToMarkdown = () => {
    const content = analysisResult || liveTranscript;
    if (!content) return;
    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Meeting_Summary_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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

  // ── Speech Recognition (STT) ───────────────
  const startRecording = () => {
    if (!validateProviderReady()) {
      return;
    }

    if (isRecordingRef.current) {
      console.warn('Recording is already in progress.');
      return;
    }

    // Web Speech API types are not available in all TypeScript versions
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      setModalMessage('您的瀏覽器不支援 Web Speech API。\n請使用 Chrome 或 Edge 瀏覽器，並確保在 HTTPS 或 localhost 環境下運行。');
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition: any = new SpeechRecognitionAPI();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = speechLang;
    recognitionRef.current = recognition;

    let finalTranscript = hasStoppedOnce ? liveTranscriptRef.current : '';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      let interimTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const segment = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += segment + '。';
        } else {
          interimTranscript += segment;
        }
      }
      const combined = finalTranscript + (interimTranscript ? `[${interimTranscript}]` : '');
      liveTranscriptRef.current = finalTranscript;
      setLiveTranscript(combined);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onerror = (event: any) => {
      console.error('Speech Recognition Error:', event.error);
      if (event.error === 'not-allowed' && !modalShownRef.current) {
        modalShownRef.current = true;
        setModalMessage('麥克風權限被拒絕。請點擊網址列左側的鎖頭圖示，選擇「允許使用麥克風」。');
      } else if (event.error === 'no-speech') {
        // Silently ignore no-speech in continuous mode
      } else if (!modalShownRef.current) {
        modalShownRef.current = true;
        setModalMessage(`語音辨識錯誤: ${event.error}`);
      }
    };

    recognition.onend = () => {
      // Auto-restart if still in recording state (handles browser auto-stops)
      if (recognitionRef.current && isRecordingRef.current) {
        try { recognition.start(); } catch { /* ignore */ }
      }
    };

    try {
      recognition.start();
      isRecordingRef.current = true;
      setIsRecording(true);
      if (!hasStoppedOnce) {
        setLiveTranscript('');
        setAnalysisResult('');
        liveTranscriptRef.current = '';
      }
      setStatus(hasStoppedOnce ? '🔴 繼續錄音中... 已合併先前內容。' : '🔴 錄音中... 請開始說話，語音將即時轉換為文字。');
      setDuration(0);

      timerRef.current = window.setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);

      // Segment timer - auto-stop at 4 minutes
      setSegmentTimer(0);
      segmentIntervalRef.current = window.setInterval(() => {
        setSegmentTimer((prev) => {
          if (prev >= SEGMENT_LIMIT && isRecordingRef.current) {
            // Auto-stop when reaching limit
            stopRecording();
            setModalMessage(`⏱️ 分段錄音限制：已連續錄音 ${Math.floor(SEGMENT_LIMIT / 60)} 分鐘。請點擊「繼續錄音」或「Stop & Analyze」。`);
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      console.error('Failed to start speech recognition:', err);
      isRecordingRef.current = false;
      setIsRecording(false);
      setModalMessage('無法啟動語音辨識，請重試。');
    }
  };

  const stopRecording = async () => {
    isRecordingRef.current = false;
    setIsRecording(false);

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null; // Prevent auto-restart
        recognitionRef.current.stop();
      } catch (err) {
        console.warn('Failed to stop speech recognition cleanly:', err);
      }
      recognitionRef.current = null;
    }

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (segmentIntervalRef.current) {
      clearInterval(segmentIntervalRef.current);
      segmentIntervalRef.current = null;
    }

    const capturedTranscript = liveTranscriptRef.current.trim();

    if (!capturedTranscript) {
      setStatus('⚠️ 未偵測到任何語音內容，請重試。');
      return;
    }

    setLiveTranscript(capturedTranscript);
    await analyzeTranscript(capturedTranscript);
  };

  const analyzeTranscript = async (transcript: string) => {
    if (!validateProviderReady()) {
      return;
    }

    const providerAtRun = aiProvider;
    const modelAtRun = providerAtRun === 'gemini' ? selectedGeminiModel : AGNES_CHAT_MODEL;

    setIsProcessing(true);
    setHasStoppedOnce(true);
    setStatus(
      providerAtRun === 'gemini'
        ? `✨ Google AI Studio (${modelAtRun}) 正在分析您的會議逐字稿...`
        : '🤖 Agnes AI 正在分析您的會議逐字稿...'
    );

    try {
      const prompt = buildSummaryPrompt(transcript);
      const result =
        providerAtRun === 'gemini'
          ? await callGeminiGenerateContent(geminiApiKey, modelAtRun, SYSTEM_PROMPT, prompt)
          : await callAgnesChat(effectiveKey, prompt);
      setAnalysisResult(result);
      setStatus(`✅ 分析完成 (${modelAtRun})｜${new Date().toLocaleTimeString('zh-TW')}`);
      saveToHistory(transcript, result, providerAtRun, modelAtRun);
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error('AI Analysis Error:', err);
      setStatus(`❌ 分析失敗：${errorMessage}`);
      const hint =
        providerAtRun === 'gemini'
          ? '請確認 Google AI Studio API Key 是否正確，或點擊同步按鈕切換其他最新可用模型。'
          : '請確認您的 Agnes API Key 是否正確。';
      setAnalysisResult(`## ❌ 分析失敗\n\n${errorMessage}\n\n${hint}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReanalyze = () => {
    const text = liveTranscript.trim();
    if (!text || isRecording || isProcessing) return;
    void analyzeTranscript(text);
  };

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
              disabled={isRecording || isProcessing}
              title="選擇 AI 服務供應商"
            >
              <option value="agnes">🤖 Agnes AI（內建）</option>
              <option value="gemini">✨ Google AI Studio (Gemini)</option>
            </select>

            {aiProvider === 'agnes' ? (
              <>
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
              </>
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
                    disabled={isRecording || isProcessing}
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
                    disabled={isLoadingModels || !sanitizeApiKey(geminiApiKey) || isRecording || isProcessing}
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
                    isLoadingModels || geminiModels.length === 0 || isRecording || isProcessing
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
              </div>
            )}

            <label className="config-label" htmlFor="speech-lang">
              語音辨識語言
            </label>
            <select
              id="speech-lang"
              value={speechLang}
              onChange={(e) => setSpeechLang(e.target.value)}
              className="provider-select"
              disabled={isRecording}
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
              ? '🔒 語音在瀏覽器本地辨識，API Key 僅存於本機，文字摘要請求直接傳送至 Google AI Studio'
              : '🔒 語音在瀏覽器本地辨識，僅文字摘要請求傳送至 Agnes AI'}
          </p>
        </div>

        {/* Recording Controls */}
        <div className="record-controls">
          <div className="recording-status">
            {isRecording && <span className="recording-indicator"></span>}
            <span className="timer">{formatTime(duration)}</span>
            {isRecording && segmentTimer >= SEGMENT_WARN_TIME && (
              <span className="segment-warning">
                ⚠️ 剩餘 {Math.floor((SEGMENT_LIMIT - segmentTimer) / 60)} 分鐘
              </span>
            )}
          </div>

          <button
            id="record-btn"
            className={`record-btn ${isRecording ? 'active' : ''}`}
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isProcessing}
          >
            {isRecording
              ? '⏹ Stop & Analyze'
              : isProcessing
              ? '⏳ Analyzing...'
              : hasStoppedOnce
              ? '🎙️ Continue Recording'
              : '▶ Start Meeting'}
          </button>
        </div>

        <footer className="app-footer">
          <p>
            © 2026 MeetingSummary Pro · {aiProvider === 'gemini' ? 'Google AI Studio' : 'Agnes AI'} · Web Speech API
          </p>
          <button onClick={resetAll} className="reset-btn" title="重置系統">
            🔄 Reset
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

        {/* ── Content Grid ───────────────────── */}
        <div className="content-grid">
          {view === 'current' ? (
            <>
              {/* Live Transcript Panel */}
              <section className="transcript-panel glass-card">
                <div className="panel-header">
                  <h3>📝 Live Transcript</h3>
                  <div className="export-actions">
                    {liveTranscript && !isRecording && (
                      <button
                        onClick={handleReanalyze}
                        disabled={isProcessing}
                        title="使用目前選擇的模型重新生成摘要"
                        className="icon-btn"
                      >
                        ✨ 重新分析
                      </button>
                    )}
                    <button onClick={exportToMarkdown} title="Export Markdown" className="icon-btn">
                      📄 MD
                    </button>
                    <button onClick={exportToPDF} title="Print PDF" className="icon-btn">
                      🖨️ PDF
                    </button>
                  </div>
                </div>
                <div className="scroll-area">
                  {!liveTranscript && !isRecording && (
                    <div className="empty-state-guide">
                      <h4>📘 使用說明</h4>
                      <ol>
                        <li>選擇 <strong>AI 服務供應商</strong>（Agnes AI 或 Google AI Studio）</li>
                        <li>若使用 Google AI Studio，貼上 API Key 即會自動同步最新可用模型</li>
                        <li>選擇語音辨識語言</li>
                        <li>點擊 <strong>▶ Start Meeting</strong> 開始錄音，說話內容將即時轉換為逐字稿</li>
                        <li>點擊 <strong>⏹ Stop &amp; Analyze</strong> 生成 AI 摘要</li>
                      </ol>
                      <p className="tip">💡 需使用 Chrome / Edge 瀏覽器，並允許麥克風存取。</p>
                    </div>
                  )}
                  {liveTranscript && (
                    <div className={`summary-content ${isRecording ? 'live-mode' : 'markdown'}`}>
                      {liveTranscript}
                    </div>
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
                        {aiProvider === 'gemini'
                          ? `Google AI Studio (${selectedGeminiModel}) 正在生成會議摘要...`
                          : 'Agnes AI 正在生成會議摘要...'}
                      </div>
                    )}
                    {!isProcessing && !analysisResult && (
                      <p className="empty-state">{status}</p>
                    )}
                    {!isProcessing && analysisResult && (
                      <>
                        <p className="status-badge">{status}</p>
                        <div className="markdown">{analysisResult}</div>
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
                            {item.model || AGNES_CHAT_MODEL} · {formatTime(item.duration)}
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
          <span className="toast-text">分析完成！已自動捲動至結果區域</span>
        </div>
      )}

      {/* ── Error Modal ──────────────────────── */}
      {modalMessage && (
        <div className="modal-overlay" onClick={() => { setModalMessage(null); modalShownRef.current = false; }}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <span className="modal-icon">⚠️</span>
            <p className="modal-text">{modalMessage}</p>
            <button className="modal-close-btn" onClick={() => { setModalMessage(null); modalShownRef.current = false; }}>
              確定
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
