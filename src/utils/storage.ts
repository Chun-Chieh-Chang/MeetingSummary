export interface StorageWriteResult {
  ok: boolean;
  quotaExceeded: boolean;
  error?: string;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!(err instanceof DOMException)) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

export function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSetItem(key: string, value: string): StorageWriteResult {
  try {
    window.localStorage.setItem(key, value);
    return { ok: true, quotaExceeded: false };
  } catch (err: unknown) {
    return {
      ok: false,
      quotaExceeded: isQuotaExceededError(err),
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function safeRemoveItem(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors in private/restricted modes
  }
}

export function safeReadJson<T>(
  key: string,
  fallback: T,
  validator?: (value: unknown) => value is T
): T {
  const raw = safeGetItem(key);
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function safeWriteJson(key: string, value: unknown): StorageWriteResult {
  try {
    const serialized = JSON.stringify(value);
    return safeSetItem(key, serialized);
  } catch (err: unknown) {
    return {
      ok: false,
      quotaExceeded: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
