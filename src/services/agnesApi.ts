export const AGNES_FALLBACK_MODEL = 'agnes-3.0-flash';

export interface AgnesModelInfo {
  id: string;
  displayName: string;
  ownedBy?: string;
}

export interface AgnesGenerationResult {
  text: string;
  truncated: boolean;
}

interface RawAgnesModel {
  id?: string;
  name?: string;
  display_name?: string;
  owned_by?: string;
}

interface AgnesModelsResponse {
  data?: RawAgnesModel[];
  models?: RawAgnesModel[];
}

// Exclude image/video/embedding/speech-only endpoints from text summarization list
const EXCLUDED_AGNES_MODEL_PATTERN =
  /(image|video|embedding|tts|whisper|dall-e|sora|flux|midjourney)/i;

function sanitizeBearerKey(key: string): string {
  return key.trim().replace(/[^\x20-\x7E]/g, '');
}

function formatAgnesDisplayName(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (/^\d/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function extractAgnesVersion(id: string): number {
  const match = id.match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
}

function getAgnesStabilityRank(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('alpha') || lower.includes('exp')) return 0;
  if (lower.includes('beta') || lower.includes('preview') || lower.includes('theta')) return 1;
  return 2;
}

function getAgnesTierRank(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('flash')) return 3;
  if (lower.includes('pro')) return 2.5;
  if (lower.includes('qwen')) return 2;
  return 1;
}

export function sortAgnesModels(models: AgnesModelInfo[]): AgnesModelInfo[] {
  return [...models].sort((a, b) => {
    const aIsAgnes = a.id.toLowerCase().startsWith('agnes-') ? 1 : 0;
    const bIsAgnes = b.id.toLowerCase().startsWith('agnes-') ? 1 : 0;
    if (aIsAgnes !== bIsAgnes) return bIsAgnes - aIsAgnes;

    const verDiff = extractAgnesVersion(b.id) - extractAgnesVersion(a.id);
    if (verDiff !== 0) return verDiff;

    const stabDiff = getAgnesStabilityRank(b.id) - getAgnesStabilityRank(a.id);
    if (stabDiff !== 0) return stabDiff;

    const tierDiff = getAgnesTierRank(b.id) - getAgnesTierRank(a.id);
    if (tierDiff !== 0) return tierDiff;

    return a.id.localeCompare(b.id);
  });
}

/**
 * Dynamically fetch currently available Agnes AI text/chat models from OpenAI-compatible GET /v1/models.
 */
export async function fetchAgnesModels(
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<AgnesModelInfo[]> {
  const cleanKey = sanitizeBearerKey(apiKey);
  if (!cleanKey) {
    throw new Error('Agnes API Key 未設定。');
  }

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/models`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${cleanKey}`,
    },
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Agnes Models API Error ${response.status}: ${errText || '無法取得模型清單'}`);
  }

  const data: AgnesModelsResponse = await response.json();
  const rawList = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.models)
    ? data.models
    : [];

  const seen = new Set<string>();
  const collected: AgnesModelInfo[] = [];

  for (const item of rawList) {
    const id = (item.id || item.name || '').trim();
    if (!id || seen.has(id) || EXCLUDED_AGNES_MODEL_PATTERN.test(id)) {
      continue;
    }
    seen.add(id);
    collected.push({
      id,
      displayName: item.display_name?.trim() || formatAgnesDisplayName(id),
      ownedBy: item.owned_by,
    });
  }

  return sortAgnesModels(collected);
}

/**
 * Call Agnes AI OpenAI-compatible /chat/completions endpoint with the selected model.
 */
export async function callAgnesChat(
  baseUrl: string,
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  userMessage: string,
  signal?: AbortSignal
): Promise<AgnesGenerationResult> {
  const cleanKey = sanitizeBearerKey(apiKey);
  if (!cleanKey) {
    throw new Error('Agnes API Key 未設定。');
  }

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${cleanKey}`,
    },
    body: JSON.stringify({
      model: modelId || AGNES_FALLBACK_MODEL,
      messages: [
        {
          role: 'system',
          content: systemPrompt,
        },
        {
          role: 'user',
          content: userMessage,
        },
      ],
      temperature: 0.4,
      max_tokens: 8192,
    }),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Agnes API Error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const choice = data?.choices?.[0];
  const content: string | undefined = choice?.message?.content;
  if (!content) throw new Error('Agnes API returned empty content.');
  return {
    text: content,
    truncated: choice?.finish_reason === 'length',
  };
}
