const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GEMINI_UPLOAD_BASE = 'https://generativelanguage.googleapis.com/upload/v1beta';
export const INLINE_AUDIO_LIMIT_BYTES = 15 * 1024 * 1024; // 15 MB

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  version?: string;
}

export interface GeminiGenerationResult {
  text: string;
  truncated: boolean;
}

interface RawGeminiModel {
  name?: string;
  displayName?: string;
  description?: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  version?: string;
  supportedGenerationMethods?: string[];
}

interface ListModelsResponse {
  models?: RawGeminiModel[];
  nextPageToken?: string;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface GenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
        thought?: boolean;
      }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

interface UploadedFileMetadata {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: 'STATE_UNSPECIFIED' | 'PROCESSING' | 'ACTIVE' | 'FAILED';
}

interface UploadFileResponse {
  file?: UploadedFileMetadata;
}

// Exclude specialized non-summarization endpoints (embedding, image/video gen, TTS, live audio, robotics, etc.)
const EXCLUDED_MODEL_PATTERN =
  /(embedding|imagen|veo|-tts\b|native-audio|image-generation|-image\b|robotics|computer-use|-live\b|\baqa\b)/i;

/**
 * Strip whitespace and non-ASCII characters so fetch headers never throw ISO-8859-1 errors.
 */
export function sanitizeApiKey(key: string): string {
  return key.trim().replace(/[^\x20-\x7E]/g, '');
}

/**
 * Normalize MIME type for Gemini API (strip codec parameters like ";codecs=opus").
 */
export function normalizeAudioMimeType(mimeType: string): string {
  const bare = (mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (bare === 'audio/x-m4a' || bare === 'audio/m4a') return 'audio/mp4';
  if (bare === 'audio/x-wav') return 'audio/wav';
  if (bare.startsWith('audio/')) return bare;
  return 'audio/webm';
}

function extractModelVersion(id: string): number {
  const match = id.match(/^gemini-(\d+(?:\.\d+)?)/i);
  if (match) {
    return parseFloat(match[1]);
  }
  if (id.endsWith('-latest')) {
    return Number.POSITIVE_INFINITY;
  }
  return 0;
}

function getTierRank(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('flash-lite')) return 2;
  if (lower.includes('flash')) return 3;
  if (lower.includes('pro')) return 2.5;
  return 1;
}

function getStabilityRank(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('exp')) return 0;
  if (lower.includes('preview')) return 1;
  if (/-\d{3,4}\b|-\d{2}-\d{2}\b/.test(lower)) return 2;
  return 3;
}

export function sortGeminiModels(models: GeminiModelInfo[]): GeminiModelInfo[] {
  return [...models].sort((a, b) => {
    const aIsRollingLatest = a.id.endsWith('-latest') && !/^gemini-\d/.test(a.id);
    const bIsRollingLatest = b.id.endsWith('-latest') && !/^gemini-\d/.test(b.id);
    if (aIsRollingLatest !== bIsRollingLatest) {
      return aIsRollingLatest ? -1 : 1;
    }

    const verDiff = extractModelVersion(b.id) - extractModelVersion(a.id);
    if (verDiff !== 0 && !Number.isNaN(verDiff)) return verDiff;

    const stabDiff = getStabilityRank(b.id) - getStabilityRank(a.id);
    if (stabDiff !== 0) return stabDiff;

    const tierDiff = getTierRank(b.id) - getTierRank(a.id);
    if (tierDiff !== 0) return tierDiff;

    return a.id.localeCompare(b.id);
  });
}

function formatGeminiError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText);
    const apiMsg: string | undefined = parsed?.error?.message;
    const reason: string | undefined = parsed?.error?.details?.[0]?.reason;
    if (reason === 'API_KEY_INVALID' || status === 401 || status === 403) {
      return 'API Key 無效或權限不足，請確認 Google AI Studio API Key 是否正確。';
    }
    if (apiMsg) {
      return `Google AI Studio Error (${status}): ${apiMsg}`;
    }
  } catch {
    // Non-JSON error body; fall through
  }
  return `Google AI Studio Error (${status}): ${bodyText || '請求失敗'}`;
}

function parseGenerationResponse(data: GenerateContentResponse): GeminiGenerationResult {
  if (data.promptFeedback?.blockReason) {
    throw new Error(`Google AI Studio 回應遭安全性過濾阻擋 (${data.promptFeedback.blockReason})。`);
  }

  const candidate = data.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const text = parts
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
    .trim();

  if (!text) {
    throw new Error('Google AI Studio 回傳空內容，請嘗試切換其他模型或重試。');
  }

  return {
    text,
    truncated: candidate?.finishReason === 'MAX_TOKENS',
  };
}

function blobToBase64(blob: Blob, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const reader = new FileReader();
    const onAbort = () => {
      reader.abort();
      reject(new DOMException('Aborted', 'AbortError'));
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    reader.onloadend = () => {
      signal?.removeEventListener('abort', onAbort);
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('音訊編碼失敗。'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };

    reader.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('讀取音訊資料失敗。'));
    };

    reader.readAsDataURL(blob);
  });
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function uploadAudioToGeminiFiles(
  cleanKey: string,
  audioBlob: Blob,
  mimeType: string,
  displayName: string,
  signal?: AbortSignal,
  onProgress?: (stage: string) => void
): Promise<{ fileName: string; fileUri: string }> {
  onProgress?.('正在初始化雲端音訊上傳通道...');

  const startRes = await fetch(`${GEMINI_UPLOAD_BASE}/files`, {
    method: 'POST',
    headers: {
      'x-goog-api-key': cleanKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(audioBlob.size),
      'X-Goog-Upload-Header-Content-Type': mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      file: {
        display_name: displayName,
      },
    }),
    signal,
  });

  if (!startRes.ok) {
    const errText = await startRes.text();
    throw new Error(formatGeminiError(startRes.status, errText));
  }

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!uploadUrl) {
    throw new Error('Google AI Studio 未回傳 Resumable Upload URL，無法上傳大型音訊檔。');
  }

  onProgress?.('正在上傳大型會議音訊至 Google AI Studio...');

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: audioBlob,
    signal,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(formatGeminiError(uploadRes.status, errText));
  }

  const uploadData: UploadFileResponse = await uploadRes.json();
  const uploaded = uploadData.file;
  if (!uploaded?.name || !uploaded?.uri) {
    throw new Error('Google AI Studio 音訊上傳完成但缺少檔案識別資訊。');
  }

  let state = uploaded.state;
  let attempts = 0;
  while (state === 'PROCESSING' && attempts < 30) {
    onProgress?.('Google AI Studio 正在處理音訊檔案...');
    await abortableDelay(2000, signal);
    const pollRes = await fetch(`${GEMINI_API_BASE}/${uploaded.name}`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
      signal,
    });
    if (!pollRes.ok) {
      const errText = await pollRes.text();
      throw new Error(formatGeminiError(pollRes.status, errText));
    }
    const polled: UploadedFileMetadata = await pollRes.json();
    state = polled.state;
    attempts += 1;
  }

  if (state === 'FAILED') {
    throw new Error('Google AI Studio 無法解碼此音訊格式，請嘗試轉換為 MP3 或 WAV 後重試。');
  }

  return { fileName: uploaded.name, fileUri: uploaded.uri };
}

async function deleteGeminiFileBestEffort(cleanKey: string, fileName: string): Promise<void> {
  try {
    await fetch(`${GEMINI_API_BASE}/${fileName}`, {
      method: 'DELETE',
      headers: {
        'x-goog-api-key': cleanKey,
      },
    });
  } catch {
    // Best-effort privacy cleanup; ignore errors
  }
}

/**
 * Dynamically fetch all currently available Gemini text-generation models from Google AI Studio.
 * Follows pagination via nextPageToken so newly released models are never truncated.
 */
export async function fetchGeminiModels(
  apiKey: string,
  signal?: AbortSignal
): Promise<GeminiModelInfo[]> {
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new Error('請先輸入 Google AI Studio API Key。');
  }

  const collected: GeminiModelInfo[] = [];
  const seenIds = new Set<string>();
  let pageToken: string | undefined;
  let pageGuard = 0;

  do {
    const params = new URLSearchParams({ pageSize: '1000' });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const response = await fetch(`${GEMINI_API_BASE}/models?${params.toString()}`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': cleanKey,
      },
      signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(formatGeminiError(response.status, errText));
    }

    const data: ListModelsResponse = await response.json();
    const rawModels = data.models ?? [];

    for (const raw of rawModels) {
      if (!raw.name) continue;
      const id = raw.name.replace(/^models\//, '');
      const methods = raw.supportedGenerationMethods ?? [];

      if (
        !id.toLowerCase().startsWith('gemini-') ||
        !methods.includes('generateContent') ||
        EXCLUDED_MODEL_PATTERN.test(id) ||
        seenIds.has(id)
      ) {
        continue;
      }

      seenIds.add(id);
      collected.push({
        id,
        displayName: raw.displayName?.trim() || id,
        description: raw.description?.trim() || '',
        inputTokenLimit: raw.inputTokenLimit,
        outputTokenLimit: raw.outputTokenLimit,
        version: raw.version,
      });
    }

    pageToken = data.nextPageToken;
    pageGuard += 1;
  } while (pageToken && pageGuard < 10);

  return sortGeminiModels(collected);
}

/**
 * Call Google AI Studio generateContent REST endpoint with text transcript.
 */
export async function callGeminiGenerateContent(
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  userMessage: string,
  signal?: AbortSignal
): Promise<GeminiGenerationResult> {
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new Error('請先輸入 Google AI Studio API Key。');
  }
  if (!modelId) {
    throw new Error('請先選擇要使用的 Gemini 模型。');
  }

  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userMessage }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 8192,
      },
    }),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(formatGeminiError(response.status, errText));
  }

  const data: GenerateContentResponse = await response.json();
  return parseGenerationResponse(data);
}

/**
 * Native Audio direct-to-Gemini multimodal summarization.
 * Automatically uses inline_data (<=15MB) or Gemini Files API (>15MB with post-run deletion).
 */
export async function callGeminiWithAudio(
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  audioPrompt: string,
  audioBlob: Blob,
  audioMimeType: string,
  displayName: string,
  signal?: AbortSignal,
  onProgress?: (stage: string) => void
): Promise<GeminiGenerationResult> {
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new Error('請先輸入 Google AI Studio API Key。');
  }
  if (!modelId) {
    throw new Error('請先選擇要使用的 Gemini 模型。');
  }

  const normalizedMime = normalizeAudioMimeType(audioMimeType || audioBlob.type);
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;

  let remoteFileName: string | null = null;
  let audioPart: Record<string, unknown>;

  try {
    if (audioBlob.size <= INLINE_AUDIO_LIMIT_BYTES) {
      onProgress?.('正在編碼音訊並傳送至 Gemini 多模態模型...');
      const base64Data = await blobToBase64(audioBlob, signal);
      audioPart = {
        inline_data: {
          mime_type: normalizedMime,
          data: base64Data,
        },
      };
    } else {
      const uploaded = await uploadAudioToGeminiFiles(
        cleanKey,
        audioBlob,
        normalizedMime,
        displayName,
        signal,
        onProgress
      );
      remoteFileName = uploaded.fileName;
      audioPart = {
        file_data: {
          mime_type: normalizedMime,
          file_uri: uploaded.fileUri,
        },
      };
    }

    onProgress?.(`Gemini (${modelId}) 正在直接聆聽音訊、辨識語者與撰寫摘要...`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [audioPart, { text: audioPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 8192,
        },
      }),
      signal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(formatGeminiError(response.status, errText));
    }

    const data: GenerateContentResponse = await response.json();
    return parseGenerationResponse(data);
  } finally {
    if (remoteFileName) {
      void deleteGeminiFileBestEffort(cleanKey, remoteFileName);
    }
  }
}

export function formatTokenLimit(tokens?: number): string {
  if (!tokens || tokens <= 0) return '';
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    const formatted = Number.isInteger(millions) ? String(millions) : millions.toFixed(1).replace(/\.0$/, '');
    return `${formatted}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`;
  }
  return String(tokens);
}
