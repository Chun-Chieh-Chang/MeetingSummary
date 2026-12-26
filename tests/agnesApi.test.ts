import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGNES_FALLBACK_MODEL,
  callAgnesChat,
  fetchAgnesModels,
  sortAgnesModels,
} from '../src/services/agnesApi.ts';

describe('agnesApi', () => {
  it('fetches, filters out image/video models, and sorts Agnes 3.0+ models first', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        assert.equal(String(input), 'https://apihub.agnes-ai.com/v1/models');
        const headers = init?.headers as Record<string, string>;
        assert.equal(headers.Authorization, 'Bearer agnes-test-key');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              { id: 'agnes-2.0-flash' },
              { id: 'agnes-image-2.1' },
              { id: 'agnes-video-3.0-preview' },
              { id: 'agnes-2.5-pro-beta' },
              { id: 'agnes-3.0-pro' },
              { id: 'agnes-3.0-flash' },
            ],
          }),
        } as Response;
      }) as typeof fetch;

      const models = await fetchAgnesModels(
        'https://apihub.agnes-ai.com/v1/',
        '  agnes-test-key\u200B  '
      );

      assert.deepEqual(
        models.map((m) => m.id),
        ['agnes-3.0-flash', 'agnes-3.0-pro', 'agnes-2.5-pro-beta', 'agnes-2.0-flash']
      );
      assert.equal(models[0].displayName, 'Agnes 3.0 Flash');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('calls chat/completions with dynamic model ID and detects length truncation', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        assert.equal(String(input), 'https://apihub.agnes-ai.com/v1/chat/completions');
        const body = JSON.parse(String(init?.body));
        assert.equal(body.model, 'agnes-3.0-pro');
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: { content: '### 1. 執行摘要\n- 測試完成' },
                finish_reason: 'length',
              },
            ],
          }),
        } as Response;
      }) as typeof fetch;

      const res = await callAgnesChat(
        'https://apihub.agnes-ai.com/v1',
        'agnes-test-key',
        'agnes-3.0-pro',
        'sys',
        'user'
      );
      assert.equal(res.text, '### 1. 執行摘要\n- 測試完成');
      assert.equal(res.truncated, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uses agnes-3.0-flash as fallback default and sorts versions descending', () => {
    assert.equal(AGNES_FALLBACK_MODEL, 'agnes-3.0-flash');
    const sorted = sortAgnesModels([
      { id: 'agnes-2.0-flash', displayName: 'Agnes 2.0 Flash' },
      { id: 'agnes-4.0-flash', displayName: 'Agnes 4.0 Flash' },
      { id: 'agnes-3.0-pro', displayName: 'Agnes 3.0 Pro' },
    ]);
    assert.deepEqual(
      sorted.map((m) => m.id),
      ['agnes-4.0-flash', 'agnes-3.0-pro', 'agnes-2.0-flash']
    );
  });
});
