import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  callGeminiGenerateContent,
  fetchGeminiModels,
  formatTokenLimit,
  normalizeAudioMimeType,
  sanitizeApiKey,
} from '../src/services/geminiApi.ts';

describe('geminiApi', () => {
  it('follows pagination, excludes non-summary models, and prioritizes -latest and newest versions', async () => {
    const originalFetch = globalThis.fetch;
    const pages = [
      {
        models: [
          {
            name: 'models/gemini-2.0-flash',
            displayName: 'Gemini 2.0 Flash',
            supportedGenerationMethods: ['generateContent'],
            inputTokenLimit: 1048576,
          },
          {
            name: 'models/gemini-embedding-001',
            displayName: 'Gemini Embedding',
            supportedGenerationMethods: ['embedContent', 'generateContent'],
          },
          {
            name: 'models/gemma-3-27b-it',
            displayName: 'Gemma 3',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash-tts',
            displayName: 'Gemini TTS',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash-image',
            displayName: 'Gemini Image',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
        nextPageToken: 'page-2',
      },
      {
        models: [
          {
            name: 'models/gemini-3.1-pro-preview',
            displayName: 'Gemini 3.1 Pro Preview',
            supportedGenerationMethods: ['generateContent'],
          },
          {
            name: 'models/gemini-flash-latest',
            displayName: 'Gemini Flash Latest',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      },
    ];

    let callIndex = 0;
    try {
      globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
        const headers = init?.headers as Record<string, string>;
        assert.equal(headers['x-goog-api-key'], 'AIzaCleanKey');
        const payload = pages[callIndex++];
        return {
          ok: true,
          status: 200,
          json: async () => payload,
        } as Response;
      }) as typeof fetch;

      const models = await fetchGeminiModels('  AIzaCleanKey\u200B  ');
      assert.deepEqual(
        models.map((m) => m.id),
        [
          'gemini-flash-latest',
          'gemini-3.1-pro-preview',
          'gemini-2.5-flash',
          'gemini-2.0-flash',
        ]
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('filters out thinking parts and reports MAX_TOKENS truncation', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    { text: 'internal thought...', thought: true },
                    { text: '### 1. 執行摘要\n- 重點結論' },
                  ],
                },
                finishReason: 'MAX_TOKENS',
              },
            ],
          }),
        }) as Response) as typeof fetch;

      const result = await callGeminiGenerateContent(
        'AIzaCleanKey',
        'gemini-2.5-flash',
        'sys',
        'prompt'
      );
      assert.equal(result.text, '### 1. 執行摘要\n- 重點結論');
      assert.equal(result.truncated, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('sanitizes keys, normalizes audio MIME types, and formats token limits', () => {
    assert.equal(sanitizeApiKey('  AIzaKey\n\t\u200B '), 'AIzaKey');
    assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm');
    assert.equal(normalizeAudioMimeType('audio/x-m4a'), 'audio/mp4');
    assert.equal(normalizeAudioMimeType('audio/x-wav'), 'audio/wav');
    assert.equal(formatTokenLimit(1048576), '1M');
    assert.equal(formatTokenLimit(2000000), '2M');
    assert.equal(formatTokenLimit(65536), '66K');
  });
});
