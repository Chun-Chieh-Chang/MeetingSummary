import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { safeReadJson, safeWriteJson } from '../src/utils/storage.ts';

describe('storage utilities', () => {
  it('recovers gracefully from corrupted JSON without throwing', () => {
    const originalWindow = globalThis.window;
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
          localStorage: {
            getItem: () => '{corrupted_json',
            setItem: () => undefined,
            removeItem: () => undefined,
          },
        },
      });

      const result = safeReadJson('meeting_history_v2', [{ id: 'fallback' }]);
      assert.deepEqual(result, [{ id: 'fallback' }]);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it('detects QuotaExceededError without crashing AI summary flow', () => {
    const originalWindow = globalThis.window;
    try {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
          localStorage: {
            getItem: () => null,
            setItem: () => {
              throw new DOMException('Quota exceeded', 'QuotaExceededError');
            },
            removeItem: () => undefined,
          },
        },
      });

      const writeResult = safeWriteJson('meeting_history_v2', [{ id: '1' }]);
      assert.equal(writeResult.ok, false);
      assert.equal(writeResult.quotaExceeded, true);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });
});
