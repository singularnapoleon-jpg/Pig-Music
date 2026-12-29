/**
 * Shared client-side API utility providing:
 * - Bounded LRU+TTL response caching
 * - In-flight request deduplication across components
 * - Timeouts & controlled backoff retry for transient failures
 * - Adaptive preloading budgets based on network & device memory
 * - Bounded artwork image preloading
 */

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
  scope: 'public' | 'user';
}

const MAX_CACHE_ENTRIES = 220;
const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();
const preloadedArtwork = new Set<string>();
const MAX_PRELOADED_ARTWORK = 80;

export function clearUserScopedCaches(): void {
  for (const [key, entry] of responseCache.entries()) {
    if (entry.scope === 'user') responseCache.delete(key);
  }
}

export function clearAllApiCaches(): void {
  responseCache.clear();
}

function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  // Touch LRU order
  responseCache.delete(key);
  responseCache.set(key, hit);
  return hit.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number, scope: 'public' | 'user'): void {
  if (ttlMs <= 0) return;
  if (responseCache.has(key)) {
    responseCache.delete(key);
  } else if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const now = Date.now();
    for (const [k, v] of responseCache.entries()) {
      if (v.expiresAt <= now) responseCache.delete(k);
    }
    while (responseCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = responseCache.keys().next().value;
      if (!oldest) break;
      responseCache.delete(oldest);
    }
  }
  responseCache.set(key, { data, expiresAt: Date.now() + ttlMs, scope });
}

export interface FetchJsonOptions {
  ttlMs?: number;
  timeoutMs?: number;
  retries?: number;
  signal?: AbortSignal;
  scope?: 'public' | 'user';
  init?: RequestInit;
  dedupeKey?: string;
}

const RETRYABLE_HTTP = new Set([429, 502, 503, 504]);

export async function cachedFetchJson<T>(
  url: string,
  options: FetchJsonOptions = {},
): Promise<T | null> {
  const {
    ttlMs = 0,
    timeoutMs = 10_000,
    retries = 1,
    signal,
    scope = 'public',
    init,
    dedupeKey,
  } = options;

  const key = dedupeKey || `${init?.method || 'GET'}:${url}`;
  if (ttlMs > 0) {
    const hit = getCached<T>(key);
    if (hit !== null) return hit;
  }

  // Only share in-flight promises when the caller hasn't supplied a custom abort signal
  // so one component cancelling a prefetch cannot cancel another active playback request.
  const canDedupe = !signal && (!init?.method || init.method === 'GET');
  if (canDedupe) {
    const pending = inFlightRequests.get(key) as Promise<T | null> | undefined;
    if (pending) return pending;
  }

  const runner = (async (): Promise<T | null> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const timeoutCtrl = new AbortController();
      const timeoutId = window.setTimeout(() => timeoutCtrl.abort(), timeoutMs);
      const onExternalAbort = () => timeoutCtrl.abort();
      if (signal) {
        if (signal.aborted) {
          window.clearTimeout(timeoutId);
          return null;
        }
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      try {
        const res = await fetch(url, {
          ...init,
          headers: {
            'X-Requested-With': 'CANTO-App',
            ...(init?.headers || {}),
          },
          signal: timeoutCtrl.signal,
        });

        if (res.ok) {
          const data = (await res.json()) as T;
          if (ttlMs > 0) setCached(key, data, ttlMs, scope);
          return data;
        }

        if (!RETRYABLE_HTTP.has(res.status) || attempt === retries || signal?.aborted) {
          return null;
        }

        const retryAfter = Number.parseInt(res.headers.get('retry-after') || '', 10);
        const waitMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 2000)
            : Math.min(280 * Math.pow(2, attempt), 1600);
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      } catch {
        if (signal?.aborted || attempt === retries) return null;
        const waitMs = Math.min(280 * Math.pow(2, attempt), 1200);
        await new Promise((resolve) => window.setTimeout(resolve, waitMs));
      } finally {
        window.clearTimeout(timeoutId);
        if (signal) signal.removeEventListener('abort', onExternalAbort);
      }
    }
    return null;
  })();

  if (canDedupe) {
    inFlightRequests.set(key, runner);
    void runner.finally(() => {
      if (inFlightRequests.get(key) === runner) {
        inFlightRequests.delete(key);
      }
    });
  }

  return runner;
}

/**
 * Determines how many upcoming queue tracks should be preloaded in the background
 * based on Data Saver mode, effective connection speed, and device memory.
 */
export function getPreloadBudget(): { count: number; preloadImages: boolean; staggerMs: number } {
  if (typeof navigator === 'undefined') {
    return { count: 2, preloadImages: true, staggerMs: 400 };
  }

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  const conn = nav.connection;
  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 8;

  if (conn?.saveData) {
    return { count: 1, preloadImages: false, staggerMs: 1200 };
  }

  const type = conn?.effectiveType || '4g';
  if (type === 'slow-2g' || type === '2g' || mem <= 2) {
    return { count: 1, preloadImages: false, staggerMs: 900 };
  }
  if (type === '3g' || mem <= 4) {
    return { count: 2, preloadImages: true, staggerMs: 550 };
  }
  return { count: 3, preloadImages: true, staggerMs: 350 };
}

/**
 * Preloads album artwork into the browser image cache with a strict cap so memory stays flat.
 */
export function preloadArtwork(url?: string | null): void {
  if (!url || typeof window === 'undefined') return;
  if (!/^https?:\/\//i.test(url)) return;
  if (preloadedArtwork.has(url)) return;

  if (preloadedArtwork.size >= MAX_PRELOADED_ARTWORK) {
    const oldest = preloadedArtwork.values().next().value;
    if (oldest) preloadedArtwork.delete(oldest);
  }
  preloadedArtwork.add(url);

  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = url;
}
