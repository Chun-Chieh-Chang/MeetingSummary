const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export interface GeminiModelInfo {
  id: string;
  displayName: string;
  description: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  version?: string;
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
 * Parse a numeric version from a Gemini model ID (e.g. "gemini-2.5-flash" -> 2.5).
 * Unversioned "-latest" rolling aliases receive a high sentinel value so they sort near the top.
 */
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
  // Dated snapshots like -001, -05-20, -2025-... rank slightly below canonical aliases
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
 * Call Google AI Studio generateContent REST endpoint with the user-selected model.
 */
export async function callGeminiGenerateContent(
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  userMessage: string
): Promise<string> {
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
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(formatGeminiError(response.status, errText));
  }

  const data: GenerateContentResponse = await response.json();

  if (data.promptFeedback?.blockReason) {
    throw new Error(`Google AI Studio 回應遭安全性過濾阻擋 (${data.promptFeedback.blockReason})。`);
  }

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
    .trim();

  if (!text) {
    throw new Error('Google AI Studio 回傳空內容，請嘗試切換其他模型或重試。');
  }

  return text;
}

export function formatTokenLimit(tokens?: number): string {
  if (!tokens || tokens <= 0) return '';
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M`;
  }
  if (tokens >= 1_000) {
    return `${Math.round(tokens / 1_000)}K`;
  }
  return String(tokens);
}
