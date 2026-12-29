import type { NextFunction, Request, Response } from 'express';
import { getExpectedOrigin } from './oauthHelpers.ts';

/**
 * Security headers compatible with AI Studio iframe embedding and YouTube/Spotify playback.
 * Deliberately omits X-Frame-Options so the preview iframe continues to load normally.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'on');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  // Permissive enough for Vite dev scripts/styles, YouTube IFrame API, fonts, and album artwork CDNs
  // while blocking <object>, <embed>, unsafe base-uri hijacking, and unexpected form targets.
  res.setHeader(
    'Content-Security-Policy',
    [
      "base-uri 'self'",
      "object-src 'none'",
      "form-action 'self' https://accounts.spotify.com",
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://accounts.spotify.com",
    ].join('; '),
  );
  next();
}

/**
 * Prevents browsers and intermediate proxies from caching authenticated or session-scoped API data.
 */
export function noStoreMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
}

/**
 * Verifies that state-changing or cookie-authenticated requests come from an expected origin.
 * Accepts exact APP_URL origin, forwarded host/origin match, or custom X-Requested-With header.
 */
export function isTrustedMutationRequest(req: Request): boolean {
  const origin = req.headers.origin;
  const expected = getExpectedOrigin();
  if (origin) {
    if (origin === expected) return true;
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    try {
      const originUrl = new URL(origin);
      if (forwardedHost && originUrl.host.toLowerCase() === forwardedHost) {
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  // Fallback for same-origin non-CORS fetch requests that omit Origin
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'same-origin') return true;
  if (req.headers['x-requested-with'] === 'CANTO-App') return true;

  // Reject cross-site requests lacking trusted origin markers
  return false;
}

export function requireTrustedOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!isTrustedMutationRequest(req)) {
    res.status(403).json({ error: 'Forbidden request origin.' });
    return;
  }
  next();
}

// ---------- Per-IP Sliding Window Rate Limiter ----------

interface RateBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  name: string;
  windowMs: number;
  maxRequests: number;
  maxTrackedKeys?: number;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

const limiterStores: Array<Map<string, RateBucket>> = [];

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();
  limiterStores.push(buckets);
  const maxKeys = options.maxTrackedKeys ?? 5000;

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const now = Date.now();
    const key = getClientIp(req);
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= maxKeys) {
        // Sweep expired buckets first, then evict oldest
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size >= maxKeys) {
          const oldest = buckets.keys().next().value;
          if (oldest) buckets.delete(oldest);
        }
      }
      bucket = { count: 1, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, options.maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      recordAnomaly(`rate_limit:${options.name}`);
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    next();
  };
}

// ---------- In-Memory API Metrics & Lightweight Health Summary ----------

interface RouteStat {
  count: number;
  errors: number;
  totalMs: number;
  maxMs: number;
  lastErrorAt: number | null;
}

const routeStats = new Map<string, RouteStat>();
const anomalyCounts = new Map<string, number>();
let totalRequests = 0;
let totalErrors = 0;
const serverStartedAt = Date.now();

export function recordAnomaly(label: string): void {
  anomalyCounts.set(label, (anomalyCounts.get(label) || 0) + 1);
}

function normalizeRouteLabel(req: Request): string {
  const pathOnly = (req.baseUrl || '') + (req.path || req.url.split('?')[0]);
  return pathOnly
    .replace(/\/[A-Za-z0-9_-]{20,}/g, '/:id')
    .replace(/\/\d{4,}/g, '/:num')
    .slice(0, 80);
}

export function apiMetricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api/')) {
    next();
    return;
  }
  const start = performance.now();
  totalRequests += 1;

  res.on('finish', () => {
    const durationMs = performance.now() - start;
    const label = `${req.method} ${normalizeRouteLabel(req)}`;
    const isError = res.statusCode >= 400;
    if (res.statusCode >= 500) totalErrors += 1;

    let stat = routeStats.get(label);
    if (!stat) {
      if (routeStats.size > 120) {
        const oldest = routeStats.keys().next().value;
        if (oldest) routeStats.delete(oldest);
      }
      stat = { count: 0, errors: 0, totalMs: 0, maxMs: 0, lastErrorAt: null };
      routeStats.set(label, stat);
    }
    stat.count += 1;
    stat.totalMs += durationMs;
    if (durationMs > stat.maxMs) stat.maxMs = durationMs;
    if (isError) {
      stat.errors += 1;
      stat.lastErrorAt = Date.now();
    }
  });

  next();
}

export function getApiHealthMetrics() {
  const slowRoutes: Array<{ route: string; avgMs: number; maxMs: number; count: number; errors: number }> = [];
  for (const [route, stat] of routeStats.entries()) {
    slowRoutes.push({
      route,
      avgMs: Math.round(stat.totalMs / Math.max(1, stat.count)),
      maxMs: Math.round(stat.maxMs),
      count: stat.count,
      errors: stat.errors,
    });
  }
  slowRoutes.sort((a, b) => b.avgMs - a.avgMs);
  return {
    uptimeSeconds: Math.round((Date.now() - serverStartedAt) / 1000),
    totalApiRequests: totalRequests,
    totalServerErrors: totalErrors,
    slowestRoutes: slowRoutes.slice(0, 6),
    rateLimitHits: Array.from(anomalyCounts.values()).reduce((sum, n) => sum + n, 0),
  };
}

// ---------- Outbound Fetch Resilience (Timeouts, Exponential Backoff, In-Flight Dedupe) ----------

const inFlightMap = new Map<string, Promise<unknown>>();

export function dedupeInFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlightMap.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fn().finally(() => {
    if (inFlightMap.get(key) === promise) {
      inFlightMap.delete(key);
    }
  });
  inFlightMap.set(key, promise);
  return promise;
}

export interface ResilientFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  backoffBaseMs?: number;
}

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

export async function fetchWithResilience(
  url: string,
  options: ResilientFetchOptions = {},
): Promise<globalThis.Response> {
  const { timeoutMs = 8000, retries = 1, backoffBaseMs = 250, ...init } = options;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });

      if (!RETRYABLE_STATUSES.has(response.status) || attempt === retries) {
        return response;
      }

      // Respect upstream Retry-After when available (capped to avoid stalling handlers)
      const retryAfter = Number.parseInt(response.headers.get('retry-after') || '', 10);
      const waitMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 2000)
          : Math.min(backoffBaseMs * Math.pow(2, attempt) + Math.floor(Math.random() * 80), 2000);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    } catch (err) {
      lastError = err;
      if (attempt === retries) throw err;
      const waitMs = Math.min(backoffBaseMs * Math.pow(2, attempt), 1500);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Upstream request failed');
}

// ---------- Bounded LRU + TTL Cache ----------

export class BoundedTTLCache<T> {
  private readonly store = new Map<string, { expiresAt: number; data: T }>();
  private readonly maxSize: number;

  constructor(maxSize = 500) {
    this.maxSize = maxSize;
  }

  get(key: string): T | null {
    const hit = this.store.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      this.store.delete(key);
      return null;
    }
    // Refresh LRU position
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.data;
  }

  set(key: string, data: T, ttlMs: number): void {
    const now = Date.now();
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      for (const [k, v] of this.store.entries()) {
        if (v.expiresAt <= now) this.store.delete(k);
      }
      while (this.store.size >= this.maxSize) {
        const oldest = this.store.keys().next().value;
        if (!oldest) break;
        this.store.delete(oldest);
      }
    }
    this.store.set(key, { data, expiresAt: now + ttlMs });
  }

  size(): number {
    return this.store.size;
  }
}

// Periodically prune expired rate-limit buckets so memory stays flat over long uptimes
const pruneTimer = setInterval(() => {
  const now = Date.now();
  for (const store of limiterStores) {
    for (const [key, bucket] of store.entries()) {
      if (bucket.resetAt <= now) store.delete(key);
    }
  }
}, 5 * 60 * 1000);
if (typeof pruneTimer.unref === 'function') pruneTimer.unref();

// ---------- Input Sanitization Helpers ----------

export function sanitizeString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function isSafeHttpUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
