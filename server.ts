import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSpotifySession,
  getRedirectUri,
  getSpotifySession,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSpotifySession,
} from './server/oauthHelpers.ts';
import {
  GENRE_CATALOG,
  findGenreById,
  matchGenresForQuery,
  resolveGenreFromMetadata,
  type GenreDefinition,
} from './src/lib/genres.ts';
import {
  BoundedTTLCache,
  apiMetricsMiddleware,
  createRateLimiter,
  dedupeInFlight,
  fetchWithResilience,
  getApiHealthMetrics,
  noStoreMiddleware,
  requireTrustedOrigin,
  sanitizeString,
  securityHeadersMiddleware,
} from './server/security.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const GENIUS_ACCESS_TOKEN = process.env.GENIUS_ACCESS_TOKEN?.trim() || '';

const YT_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const YT_PLAYLIST_REGEX = /^[A-Za-z0-9_-]{10,80}$/;

const YT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

const ALLOWED_YT_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

// Bounded LRU + TTL cache to avoid hammering legitimate public music APIs and keep memory flat
const responseCache = new BoundedTTLCache<unknown>(800);

function getCached<T>(key: string): T | null {
  return responseCache.get(key) as T | null;
}

function setCached(key: string, data: unknown, ttlMs: number): void {
  responseCache.set(key, data, ttlMs);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number.parseInt(n, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    });
}

function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (YT_ID_REGEX.test(trimmed)) return trimmed;

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) return null;

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0];
      return seg && YT_ID_REGEX.test(seg) ? seg : null;
    }

    const vParam = parsed.searchParams.get('v');
    if (vParam && YT_ID_REGEX.test(vParam)) return vParam;

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(parts[0])) {
      return YT_ID_REGEX.test(parts[1]) ? parts[1] : null;
    }
  } catch {
    return null;
  }

  return null;
}

function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (
    YT_PLAYLIST_REGEX.test(trimmed) &&
    (trimmed.startsWith('PL') || trimmed.startsWith('OLAK') || trimmed.startsWith('RD'))
  ) {
    return trimmed;
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  try {
    const parsed = new URL(candidateUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_YT_HOSTS.has(host)) return null;
    const list = parsed.searchParams.get('list');
    if (list && YT_PLAYLIST_REGEX.test(list)) return list;
  } catch {
    return null;
  }

  return null;
}

function parseDurationText(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function cleanMetadata(rawTitle: string, channelName: string): { title: string; artist: string } {
  let title = rawTitle
    .replace(
      /\s*[\(\[](?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer|hd|4k|mv)|lyrics?|audio|hd|4k|hq|remastered(?:\s*\d{4})?|full\s*version|performance\s*video|dance\s*practice)[\)\]]/gi,
      '',
    )
    .replace(/\s*\bOfficial\s+(?:Music\s+)?(?:Video|MV|Audio)\b\s*/gi, ' ')
    .replace(/\s*\|\s*(?:official.*|colors\s*show|live.*|audio.*|video.*|mv.*)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  let artist = channelName.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();

  const dashMatch = title.match(/^(.{2,60}?)\s[-–—]\s(.{2,100})$/);
  if (dashMatch) {
    const left = dashMatch[1].trim();
    const right = dashMatch[2].trim();
    if (
      left.length > 0 &&
      right.length > 0 &&
      !/^(remix|acoustic|live|slowed|instrumental|cover|version)$/i.test(right)
    ) {
      artist = left;
      title = right;
    }
  }

  return {
    title: title.slice(0, 140) || rawTitle.slice(0, 140) || 'Untitled Track',
    artist: artist.slice(0, 100) || 'YouTube Artist',
  };
}

function classifyYouTubeMedia(rawTitle: string, channelName: string): 'audio' | 'video' {
  const lower = rawTitle.toLowerCase();
  const chLower = channelName.toLowerCase();

  // Official Topic channels or explicit audio/lyric uploads -> audio
  if (
    chLower.endsWith('- topic') ||
    /\b(official\s+audio|audio\s+only|lyric\s+video|\(lyrics?\)|\[lyrics?\]|letra|full\s+audio|provided\s+to\s+youtube)\b/.test(
      lower,
    )
  ) {
    return 'audio';
  }

  // Explicit music videos, MVs, performance videos, live sessions -> video
  if (
    /\b(official\s+music\s+video|official\s+mv|music\s+video|official\s+video|performance\s+video|live\s+from|live\s+performance|visualizer|dance\s+practice|\bmv\b|m\/v|mtv\s+vmas|tiny\s+desk|vevo\s+live|colors\s+show)\b/.test(
      lower,
    ) ||
    chLower.includes('vevo')
  ) {
    return 'video';
  }

  return 'audio';
}

type MediaVersionKind =
  | 'official-audio'
  | 'official-video'
  | 'lyric-video'
  | 'live'
  | 'remix'
  | 'visualizer'
  | 'alternate-video';

function classifyMediaVersion(
  rawTitle: string,
  channelName: string,
  isOfficialHint = false,
): { versionKind: MediaVersionKind; versionLabel: string; mediaType: 'audio' | 'video' } {
  const lower = rawTitle.toLowerCase();
  const chLower = channelName.toLowerCase();
  const hasTopic = chLower.endsWith('- topic');
  const hasVevo = chLower.includes('vevo');

  if (/\b(lyric\s*video|lyrics?\s*video|\(lyrics?\)|\[lyrics?\]|letra|with\s+lyrics)\b/.test(lower)) {
    return { versionKind: 'lyric-video', versionLabel: 'Lyric Video', mediaType: 'video' };
  }
  if (/\b(remix|rework|vip\s*mix|club\s*mix|mashup|edit\s*mix|flip)\b/.test(lower)) {
    return { versionKind: 'remix', versionLabel: 'Remix', mediaType: 'audio' };
  }
  if (
    /\b(live\s+(?:at|from|in|on|performance|session|version|recording|tour)|tiny\s+desk|mtv\s+vmas|vevo\s+live|colors\s+show|concert|acoustic\s+live)\b/.test(
      lower,
    )
  ) {
    return { versionKind: 'live', versionLabel: 'Live Performance', mediaType: 'video' };
  }
  if (/\bvisualizer\b/.test(lower)) {
    return { versionKind: 'visualizer', versionLabel: 'Visualizer', mediaType: 'video' };
  }
  if (
    hasTopic ||
    /\b(official\s+audio|audio\s+only|\(audio\)|\[audio\]|full\s+audio|provided\s+to\s+youtube)\b/.test(lower)
  ) {
    return {
      versionKind: 'official-audio',
      versionLabel: hasTopic || isOfficialHint ? 'Official Audio' : 'Audio',
      mediaType: 'audio',
    };
  }
  if (
    /\b(official\s*(?:music\s*)?(?:video|mv)|music\s*video|m\/v)\b/.test(lower) ||
    (hasVevo && !/audio|lyric/.test(lower))
  ) {
    return {
      versionKind: 'official-video',
      versionLabel: hasVevo || isOfficialHint ? 'Official Music Video' : 'Music Video',
      mediaType: 'video',
    };
  }
  if (/\b(performance\s+video|dance\s+practice|choreography|alternate\s+video|special\s+video)\b/.test(lower)) {
    return { versionKind: 'alternate-video', versionLabel: 'Alternate Video', mediaType: 'video' };
  }

  const baseType = classifyYouTubeMedia(rawTitle, channelName);
  return {
    versionKind: baseType === 'video' ? 'alternate-video' : 'official-audio',
    versionLabel: baseType === 'video' ? 'Alternate Video' : 'Audio',
    mediaType: baseType,
  };
}

function extractInitialData(html: string): Record<string, unknown> | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) continue;
    const jsonStart = startIdx + marker.length;
    const endIdx = html.indexOf(';</script>', jsonStart);
    if (endIdx === -1) continue;
    const raw = html.slice(jsonStart, endIdx).trim();
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      continue;
    }
  }
  return null;
}

function getRunsText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof n.simpleText === 'string') return n.simpleText;
  if (Array.isArray(n.runs)) {
    return n.runs.map((r) => (typeof r?.text === 'string' ? r.text : '')).join('');
  }
  return '';
}

function pickBestThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

interface RawYtResult {
  youtubeId: string;
  title: string;
  originalTitle: string;
  artist: string;
  channelName: string;
  durationSeconds: number;
  isLive: boolean;
  thumbnailUrl: string;
  viewsText: string;
  mediaType: 'audio' | 'video';
}

function parseVideoRendererList(
  sections: Array<Record<string, unknown>> | undefined,
  limit: number,
): RawYtResult[] {
  const results: RawYtResult[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(sections)) return results;

  for (const section of sections) {
    const items = (section.itemSectionRenderer as Record<string, unknown>)?.contents as
      | Array<Record<string, unknown>>
      | undefined;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      const v = item.videoRenderer as Record<string, unknown> | undefined;
      if (!v || typeof v.videoId !== 'string' || !YT_ID_REGEX.test(v.videoId)) continue;
      if (seen.has(v.videoId)) continue;

      const lengthText = getRunsText(v.lengthText);
      const badges = Array.isArray(v.badges) ? v.badges : [];
      const isLive =
        !lengthText &&
        badges.some((b) => {
          const label = ((b as Record<string, unknown>)?.metadataBadgeRenderer as Record<string, unknown>)
            ?.label;
          return typeof label === 'string' && label.toUpperCase().includes('LIVE');
        });

      const rawTitle = getRunsText(v.title);
      if (!rawTitle) continue;
      const channelName = getRunsText(v.ownerText) || getRunsText(v.shortBylineText) || 'YouTube';
      const viewsText = getRunsText(v.shortViewCountText) || getRunsText(v.viewCountText) || '';
      const cleaned = cleanMetadata(rawTitle, channelName);
      const mediaType = classifyYouTubeMedia(rawTitle, channelName);

      seen.add(v.videoId);
      results.push({
        youtubeId: v.videoId,
        title: cleaned.title,
        originalTitle: rawTitle,
        artist: cleaned.artist,
        channelName,
        durationSeconds: parseDurationText(lengthText),
        isLive,
        thumbnailUrl: pickBestThumbnail(v.videoId),
        viewsText,
        mediaType,
      });

      if (results.length >= limit) return results;
    }
  }
  return results;
}

async function searchYouTubeInnerTube(query: string, limit: number): Promise<RawYtResult[]> {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': YT_HEADERS['User-Agent'],
      'Accept-Language': 'en-US,en;q=0.9',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'en',
          gl: 'US',
        },
      },
      query,
    }),
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Record<string, unknown>;
  const primary = (
    (data.contents as Record<string, unknown>)?.twoColumnSearchResultsRenderer as Record<string, unknown>
  )?.primaryContents as Record<string, unknown>;
  const sections = (primary?.sectionListRenderer as Record<string, unknown>)?.contents as
    | Array<Record<string, unknown>>
    | undefined;
  return parseVideoRendererList(sections, limit);
}

async function searchYouTubeInternal(query: string, limit = 16): Promise<RawYtResult[]> {
  const cacheKey = `yt_search:${query.toLowerCase()}:${limit}`;
  const cached = getCached<RawYtResult[]>(cacheKey);
  if (cached) return cached;

  let results: RawYtResult[] = [];

  // Primary: InnerTube JSON POST API (avoids YouTube HTML consent/region redirect loops)
  try {
    results = await searchYouTubeInnerTube(query, limit);
  } catch {
    results = [];
  }

  // Secondary fallback: HTML results page (guarded against redirect count exceeded)
  if (results.length === 0) {
    try {
      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`;
      const ytRes = await fetch(searchUrl, {
        headers: {
          ...YT_HEADERS,
          Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+411;',
        },
        signal: AbortSignal.timeout(7000),
      });
      if (ytRes.ok) {
        const html = await ytRes.text();
        const data = extractInitialData(html);
        if (data) {
          const primary = (
            (data.contents as Record<string, unknown>)?.twoColumnSearchResultsRenderer as Record<
              string,
              unknown
            >
          )?.primaryContents as Record<string, unknown>;
          const sections = (primary?.sectionListRenderer as Record<string, unknown>)?.contents as
            | Array<Record<string, unknown>>
            | undefined;
          results = parseVideoRendererList(sections, limit);
        }
      }
    } catch {
      results = [];
    }
  }

  if (results.length > 0) {
    setCached(cacheKey, results, 10 * 60 * 1000);
  }
  return results;
}

async function fetchExactDurationSeconds(
  videoId: string,
): Promise<{ durationSeconds: number; isLive: boolean; title?: string; artist?: string }> {
  const hits = await searchYouTubeInternal(videoId, 6).catch(() => []);
  const hit = hits.find((h) => h.youtubeId === videoId);
  if (!hit) return { durationSeconds: 0, isLive: false };
  return {
    durationSeconds: hit.durationSeconds,
    isLive: hit.isLive,
    title: hit.originalTitle,
    artist: hit.channelName,
  };
}

// Parse LRC formatted synced lyrics into sorted timestamped lines
function parseLrc(lrc: string): Array<{ time: number; text: string }> {
  const lines: Array<{ time: number; text: string }> = [];
  for (const rawLine of lrc.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (matches.length === 0) continue;
    const text = rawLine.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim();
    if (!text) continue;
    for (const m of matches) {
      const mins = Number.parseInt(m[1], 10);
      const secs = Number.parseInt(m[2], 10);
      const fracRaw = m[3] || '0';
      const frac = Number.parseInt(fracRaw, 10) / Math.pow(10, fracRaw.length);
      lines.push({ time: Number((mins * 60 + secs + frac).toFixed(2)), text });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

// ---------- Discovery Charts Registry ----------

interface ChartTrackItem {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds?: number;
  youtubeId?: string;
  lastWeek?: number | null;
  peakPosition?: number | null;
  weeksOnChart?: number | null;
  year?: string;
  releaseDate?: string;
}

interface ChartDefinition {
  id: string;
  title: string;
  subtitle: string;
  source: string;
  category: 'billboard' | 'genre' | 'trending' | 'albums' | 'awards' | 'decades';
  accentColor: string;
}

const CHART_DEFINITIONS: ChartDefinition[] = [
  {
    id: 'billboard-hot-100',
    title: 'Billboard Hot 100',
    subtitle: 'Official weekly ranking of the hottest songs in the United States.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#1a4f38',
  },
  {
    id: 'apple-most-played',
    title: 'Current Popular Songs',
    subtitle: 'Most streamed and popular songs right now on Apple Music.',
    source: 'Apple Music',
    category: 'trending',
    accentColor: '#5c2638',
  },
  {
    id: 'youtube-trending',
    title: 'Trending on YouTube',
    subtitle: 'Top trending music videos worldwide right now on YouTube.',
    source: 'YouTube Trending',
    category: 'trending',
    accentColor: '#662626',
  },
  {
    id: 'new-releases',
    title: 'New & Trending Albums',
    subtitle: 'Fresh releases and top played albums across streaming right now.',
    source: 'Apple Music',
    category: 'albums',
    accentColor: '#253959',
  },
  {
    id: 'billboard-pop',
    title: 'Billboard Pop Airplay',
    subtitle: 'This week’s top 40 mainstream pop chart songs.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#4c2b59',
  },
  {
    id: 'billboard-hiphop',
    title: 'Billboard Hot R&B / Hip-Hop',
    subtitle: 'Leading rap, hip-hop, and R&B tracks on Billboard.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#573a1f',
  },
  {
    id: 'billboard-rock',
    title: 'Billboard Hot Rock & Alternative',
    subtitle: 'Top rock, indie, and alternative hits on Billboard.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#2d3748',
  },
  {
    id: 'billboard-country',
    title: 'Billboard Hot Country',
    subtitle: 'Biggest country songs charting this week.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#5c4120',
  },
  {
    id: 'billboard-dance',
    title: 'Billboard Dance / Electronic',
    subtitle: 'Top club, dance, and electronic tracks this week.',
    source: 'Billboard',
    category: 'billboard',
    accentColor: '#154d59',
  },
  {
    id: 'top-50-pop',
    title: 'Top 50 Pop',
    subtitle: 'Live Top 50 Pop songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#592941',
  },
  {
    id: 'top-50-hiphop',
    title: 'Top 50 Hip-Hop',
    subtitle: 'Live Top 50 Hip-Hop & Rap songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#4a351d',
  },
  {
    id: 'top-50-rock',
    title: 'Top 50 Rock',
    subtitle: 'Live Top 50 Rock songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#2a333d',
  },
  {
    id: 'top-50-rnb',
    title: 'Top 50 R&B',
    subtitle: 'Live Top 50 R&B & Soul songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#3e274f',
  },
  {
    id: 'top-50-country',
    title: 'Top 50 Country',
    subtitle: 'Live Top 50 Country songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#5c4422',
  },
  {
    id: 'top-50-electronic',
    title: 'Top 50 Electronic',
    subtitle: 'Live Top 50 Electronic & Dance songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#164552',
  },
  {
    id: 'top-50-alternative',
    title: 'Top 50 Alternative',
    subtitle: 'Live Top 50 Alternative songs chart.',
    source: 'iTunes Top Songs',
    category: 'genre',
    accentColor: '#1e423d',
  },
  {
    id: 'mtv-vma-winners',
    title: 'MTV VMAs Video of the Year',
    subtitle: 'Historical MTV Video Music Award winners from 1984 to the present.',
    source: 'MTV VMAs Archive',
    category: 'awards',
    accentColor: '#4f2159',
  },
  {
    id: 'decade-2010s',
    title: '2010s Chart Classics',
    subtitle: 'Billboard Hot 100 snapshot from summer 2015.',
    source: 'Billboard Archive',
    category: 'decades',
    accentColor: '#1f4959',
  },
  {
    id: 'decade-2000s',
    title: '2000s Chart Classics',
    subtitle: 'Billboard Hot 100 snapshot from summer 2005.',
    source: 'Billboard Archive',
    category: 'decades',
    accentColor: '#3b325c',
  },
  {
    id: 'decade-1990s',
    title: '1990s Chart Classics',
    subtitle: 'Billboard Hot 100 snapshot from summer 1995.',
    source: 'Billboard Archive',
    category: 'decades',
    accentColor: '#4d3a24',
  },
  {
    id: 'decade-1980s',
    title: '1980s Chart Classics',
    subtitle: 'Billboard Hot 100 snapshot from summer 1985.',
    source: 'Billboard Archive',
    category: 'decades',
    accentColor: '#5c2833',
  },
];

const ITUNES_GENRE_IDS: Record<string, { genreId: number; label: string }> = {
  'top-50-pop': { genreId: 14, label: 'Pop' },
  'top-50-hiphop': { genreId: 18, label: 'Hip-Hop/Rap' },
  'top-50-rock': { genreId: 21, label: 'Rock' },
  'top-50-rnb': { genreId: 15, label: 'R&B/Soul' },
  'top-50-country': { genreId: 6, label: 'Country' },
  'top-50-electronic': { genreId: 7, label: 'Electronic' },
  'top-50-alternative': { genreId: 20, label: 'Alternative' },
};

const BILLBOARD_SLUGS: Record<string, { slug: string; genre: string }> = {
  'billboard-pop': { slug: 'pop-songs', genre: 'Pop' },
  'billboard-hiphop': { slug: 'r-b-hip-hop-songs', genre: 'Hip-Hop / R&B' },
  'billboard-rock': { slug: 'rock-songs', genre: 'Rock / Alternative' },
  'billboard-country': { slug: 'country-songs', genre: 'Country' },
  'billboard-dance': { slug: 'dance-electronic-songs', genre: 'Electronic' },
};

const DECADE_DATES: Record<string, string> = {
  'decade-2010s': '2015-07-04',
  'decade-2000s': '2005-07-02',
  'decade-1990s': '1995-07-01',
  'decade-1980s': '1985-07-06',
};

async function fetchBillboardArchive(datePath: string, limit = 50): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const url = `https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main/${datePath}.json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Billboard archive unavailable');
  const json = (await res.json()) as {
    date: string;
    data: Array<{
      song: string;
      artist: string;
      this_week: number;
      last_week?: number | null;
      peak_position?: number | null;
      weeks_on_chart?: number | null;
    }>;
  };
  const tracks: ChartTrackItem[] = (json.data || []).slice(0, limit).map((row) => ({
    id: `bb_${datePath}_${row.this_week}`,
    rank: row.this_week,
    title: row.song,
    artist: row.artist,
    lastWeek: row.last_week ?? null,
    peakPosition: row.peak_position ?? null,
    weeksOnChart: row.weeks_on_chart ?? null,
  }));
  return { date: json.date, tracks };
}

async function fetchBillboardLivePage(slug: string, genre: string): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const url = `https://www.billboard.com/charts/${slug}/`;
  const res = await fetch(url, {
    headers: YT_HEADERS,
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error('Billboard chart page unavailable');
  const html = await res.text();
  const rows = [...html.matchAll(/<ul class="o-chart-results-list-row[^>]*>([\s\S]*?)<\/ul>/g)];
  const tracks: ChartTrackItem[] = [];
  for (let i = 0; i < rows.length && tracks.length < 40; i++) {
    const block = rows[i][1];
    const titleM = block.match(/<h3[^>]*id="title-of-a-story"[^>]*>([\s\S]*?)<\/h3>/);
    const title = titleM ? decodeHtmlEntities(titleM[1].replace(/<[^>]+>/g, '').trim()) : '';
    const artistM = block.match(
      /<h3[^>]*id="title-of-a-story"[^>]*>[\s\S]*?<\/h3>\s*<span[^>]*>([\s\S]*?)<\/span>/,
    );
    const artist = artistM ? decodeHtmlEntities(artistM[1].replace(/<[^>]+>/g, '').trim()) : '';
    if (!title || !artist) continue;
    const rank = tracks.length + 1;
    tracks.push({
      id: `bblive_${slug}_${rank}`,
      rank,
      title,
      artist,
      genre,
    });
  }
  return { date: new Date().toISOString().slice(0, 10), tracks };
}

async function fetchItunesTopGenre(genreId: number, genreLabel: string): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const url = `https://itunes.apple.com/us/rss/topsongs/limit=50/genre=${genreId}/json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('iTunes genre chart unavailable');
  const json = (await res.json()) as {
    feed?: {
      updated?: { label?: string };
      entry?: Array<{
        id?: { attributes?: { 'im:id'?: string } };
        'im:name'?: { label?: string };
        'im:artist'?: { label?: string };
        'im:collection'?: { 'im:name'?: { label?: string } };
        'im:image'?: Array<{ label?: string }>;
        'im:releaseDate'?: { label?: string };
        category?: { attributes?: { label?: string } };
      }>;
    };
  };
  const entries = json.feed?.entry || [];
  const tracks: ChartTrackItem[] = entries.map((e, i) => {
    const imgs = e['im:image'] || [];
    const rawImg = imgs[imgs.length - 1]?.label || '';
    const artworkUrl = rawImg.replace(/\/\d+x\d+bb\./, '/400x400bb.');
    return {
      id: `itunes_${genreId}_${e.id?.attributes?.['im:id'] || i}`,
      rank: i + 1,
      title: e['im:name']?.label || 'Unknown',
      artist: e['im:artist']?.label || 'Unknown Artist',
      album: e['im:collection']?.['im:name']?.label,
      genre: e.category?.attributes?.label || genreLabel,
      artworkUrl: artworkUrl || undefined,
      releaseDate: e['im:releaseDate']?.label?.slice(0, 10),
    };
  });
  return {
    date: json.feed?.updated?.label?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    tracks,
  };
}

async function fetchAppleMostPlayed(kind: 'songs' | 'albums'): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const url = `https://rss.marketingtools.apple.com/api/v2/us/music/most-played/50/${kind}.json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Apple Music chart unavailable');
  const json = (await res.json()) as {
    feed?: {
      updated?: string;
      results?: Array<{
        id: string;
        name: string;
        artistName: string;
        artworkUrl100?: string;
        releaseDate?: string;
        genres?: Array<{ name?: string }>;
      }>;
    };
  };
  const results = json.feed?.results || [];
  const tracks: ChartTrackItem[] = results.map((r, i) => ({
    id: `apple_${kind}_${r.id}`,
    rank: i + 1,
    title: r.name,
    artist: r.artistName,
    genre: r.genres?.[0]?.name,
    releaseDate: r.releaseDate,
    artworkUrl: r.artworkUrl100 ? r.artworkUrl100.replace(/\/\d+x\d+bb\./, '/400x400bb.') : undefined,
  }));
  return {
    date: json.feed?.updated?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    tracks,
  };
}

async function fetchYouTubeTrendingChart(): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const res = await fetch('https://kworb.net/youtube/trending.html', {
    headers: YT_HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('YouTube trending chart unavailable');
  const html = await res.text();
  const tableM = html.match(/<table id="trendingoverall">([\s\S]*?)<\/table>/);
  const scope = tableM ? tableM[1] : html;
  const rows = [
    ...scope.matchAll(
      /<tr><td>(\d+)<\/td><td>[^<]*<\/td><td[^>]*><div><a href="\/youtube\/trending\/video\/([A-Za-z0-9_-]{11})\.html">([\s\S]*?)<\/a><\/div><\/td>/g,
    ),
  ];

  const tracks: ChartTrackItem[] = rows.slice(0, 35).map((m) => {
    const rank = Number.parseInt(m[1], 10);
    const youtubeId = m[2];
    const rawTitle = decodeHtmlEntities(m[3].replace(/<[^>]+>/g, '').trim());
    const cleaned = cleanMetadata(rawTitle, 'YouTube');
    return {
      id: `yt_trend_${youtubeId}`,
      rank,
      title: cleaned.title,
      artist: cleaned.artist,
      youtubeId,
      artworkUrl: pickBestThumbnail(youtubeId),
    };
  });

  return {
    date: new Date().toISOString().slice(0, 10),
    tracks,
  };
}

async function fetchMtvVmaWinners(): Promise<{ date: string; tracks: ChartTrackItem[] }> {
  const url =
    'https://en.wikipedia.org/w/api.php?action=parse&page=MTV_Video_Music_Award_for_Video_of_the_Year&prop=text&format=json&origin=*';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CANTOMusicApp/1.0' },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error('MTV VMAs archive unavailable');
  const json = (await res.json()) as { parse?: { text?: { '*': string } } };
  const html = json?.parse?.text?.['*'] || '';

  const tables = html.match(/<table class="wikitable[\s\S]*?<\/table>/g) || [];
  const winnersTable = tables.find((tbl) => /Winner\(s\)|Video of the Year/i.test(tbl) && tbl.includes('1984')) || tables[1] || '';

  const tracks: ChartTrackItem[] = [];
  const rowMatches = [...winnersTable.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)];

  for (const rm of rowMatches) {
    const rowHtml = rm[1];
    const yearCell = rowHtml.match(/<th[^>]*>[\s\S]*?\b(19[89]\d|20[0-2]\d)\b[\s\S]*?<\/th>/);
    if (!yearCell) continue;
    const year = yearCell[1];

    const tds = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) =>
      decodeHtmlEntities(
        m[1]
          .replace(/<style[\s\S]*?<\/style>/gi, '')
          .replace(/\[[^\]]*\]/g, '')
          .replace(/<[^>]+>/g, '')
          .replace(/[†*]/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
      ),
    );
    if (tds.length < 2) continue;

    const artist = tds[0].replace(/^"|"$/g, '').replace(/\s*\(.*?\)\s*$/, '').trim();
    const song = tds[1].replace(/^"|"$/g, '').trim();
    if (!artist || !song || artist.length > 80 || song.length > 100) continue;

    if (tracks.some((t) => t.year === year && t.title.toLowerCase() === song.toLowerCase())) {
      continue;
    }

    tracks.push({
      id: `vma_${year}_${tracks.length}`,
      rank: tracks.length + 1,
      title: song,
      artist,
      year,
      genre: `MTV VMAs ${year}`,
    });
  }

  // Sort most recent winners first
  tracks.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  tracks.forEach((t, idx) => {
    t.rank = idx + 1;
  });

  return {
    date: tracks[0]?.year ? `${tracks[0].year} Archive` : '1984–Present',
    tracks,
  };
}

// Enrich top tracks of a chart with artwork from iTunes Search when missing (cached)
async function enrichArtwork(tracks: ChartTrackItem[], maxEnrich = 15): Promise<ChartTrackItem[]> {
  const needsArt = tracks.slice(0, maxEnrich).filter((t) => !t.artworkUrl);
  if (needsArt.length === 0) return tracks;

  await Promise.all(
    needsArt.map(async (t) => {
      const cacheKey = `art:${t.artist.toLowerCase()}:${t.title.toLowerCase()}`;
      const cached = getCached<{ artworkUrl?: string; album?: string; genre?: string }>(cacheKey);
      if (cached) {
        if (cached.artworkUrl) t.artworkUrl = cached.artworkUrl;
        if (cached.album && !t.album) t.album = cached.album;
        if (cached.genre && !t.genre) t.genre = cached.genre;
        return;
      }
      try {
        const q = `${t.artist} ${t.title}`.slice(0, 80);
        const r = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=1`,
          { signal: AbortSignal.timeout(4500) },
        );
        if (!r.ok) return;
        const j = (await r.json()) as {
          results?: Array<{ artworkUrl100?: string; collectionName?: string; primaryGenreName?: string }>;
        };
        const hit = j.results?.[0];
        if (hit) {
          const artworkUrl = hit.artworkUrl100
            ? hit.artworkUrl100.replace(/\/\d+x\d+bb\./, '/400x400bb.')
            : undefined;
          setCached(
            cacheKey,
            { artworkUrl, album: hit.collectionName, genre: hit.primaryGenreName },
            6 * 60 * 60 * 1000,
          );
          if (artworkUrl) t.artworkUrl = artworkUrl;
          if (hit.collectionName && !t.album) t.album = hit.collectionName;
          if (hit.primaryGenreName && !t.genre) t.genre = hit.primaryGenreName;
        }
      } catch {
        // leave unenriched gracefully
      }
    }),
  );

  return tracks;
}

// ---------- Express App & Routes ----------

const app = express();
app.disable('x-powered-by');
// Nginx terminates TLS upstream; trust proxy so Secure cookies and client IP rate limiting work accurately
app.set('trust proxy', 1);
app.use(securityHeadersMiddleware);
app.use(apiMetricsMiddleware);
app.use(express.json({ limit: '150kb' }));
app.use(cookieParser());

// Tiered per-IP rate limits protecting upstream quotas and blocking API abuse
const apiGeneralLimiter = createRateLimiter({ name: 'api_general', windowMs: 60_000, maxRequests: 240 });
const apiSearchPairLimiter = createRateLimiter({ name: 'api_search_pair', windowMs: 60_000, maxRequests: 120 });
const apiAuthLimiter = createRateLimiter({ name: 'api_auth', windowMs: 60_000, maxRequests: 30 });
const apiProxyLimiter = createRateLimiter({ name: 'api_proxy', windowMs: 60_000, maxRequests: 100 });

app.use('/api/', apiGeneralLimiter);
app.use(['/api/auth/', '/auth/callback'], noStoreMiddleware, apiAuthLimiter);
app.use('/api/spotify/', noStoreMiddleware);
app.use(['/api/youtube/search', '/api/youtube/pair', '/api/youtube/resolve', '/api/youtube/playlist'], apiSearchPairLimiter);
app.use('/api/artwork-proxy', apiProxyLimiter);

const SPOTIFY_CLIENT_ID = () => (process.env['SPOTIFY_CLIENT_ID'] || '').trim();
const SPOTIFY_CLIENT_SECRET = () => (process.env['SPOTIFY_CLIENT_SECRET'] || '').trim();
const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPE = 'playlist-read-private playlist-read-collaborative user-read-private';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

async function getValidSpotifyAccessToken(sessionId: string | undefined): Promise<string | null> {
  if (!sessionId) return null;
  const sess = getSpotifySession(sessionId);
  if (!sess) return null;
  // Return cached access token if still valid with 60s buffer
  if (sess.accessToken && sess.accessTokenExpiresAt > Date.now() + 60_000) {
    return sess.accessToken;
  }
  const clientId = SPOTIFY_CLIENT_ID();
  const clientSecret = SPOTIFY_CLIENT_SECRET();
  if (!sess.refreshToken || !clientId || !clientSecret) return null;

  // Deduplicate concurrent refresh attempts per session so rotating refresh tokens aren't invalidated
  return dedupeInFlight(`sp_refresh:${sessionId}`, async () => {
    const latest = getSpotifySession(sessionId);
    if (latest?.accessToken && latest.accessTokenExpiresAt > Date.now() + 60_000) {
      return latest.accessToken;
    }
    if (!latest?.refreshToken) return null;
    try {
      const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
      const r = await fetchWithResilience(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: latest.refreshToken,
        }),
        timeoutMs: 8000,
        retries: 1,
      });
      if (!r.ok) {
        if (r.status === 400 || r.status === 401) {
          // Revoked or expired refresh token — clear stale session cleanly
          deleteSpotifySession(sessionId);
        }
        return null;
      }
      const data = (await r.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!data.access_token) return null;
      saveSpotifySession(sessionId, {
        ...latest,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || latest.refreshToken,
        accessTokenExpiresAt: Date.now() + Math.max(300, Number(data.expires_in) || 3600) * 1000,
      });
      return data.access_token;
    } catch {
      return null;
    }
  });
}

let spotifyAppTokenCache: { token: string; expiresAt: number } | null = null;

async function getSpotifyAppAccessToken(): Promise<string | null> {
  if (spotifyAppTokenCache && spotifyAppTokenCache.expiresAt > Date.now() + 60_000) {
    return spotifyAppTokenCache.token;
  }
  const clientId = SPOTIFY_CLIENT_ID();
  const clientSecret = SPOTIFY_CLIENT_SECRET();
  if (!clientId || !clientSecret) return null;

  return dedupeInFlight('sp_app_token', async () => {
    if (spotifyAppTokenCache && spotifyAppTokenCache.expiresAt > Date.now() + 60_000) {
      return spotifyAppTokenCache.token;
    }
    try {
      const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');
      const r = await fetchWithResilience(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
        timeoutMs: 6000,
        retries: 1,
      });
      if (!r.ok) return null;
      const data = (await r.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) return null;
      spotifyAppTokenCache = {
        token: data.access_token,
        expiresAt: Date.now() + Math.max(300, Number(data.expires_in) || 3600) * 1000,
      };
      return data.access_token;
    } catch {
      return null;
    }
  });
}

app.get('/api/health', (_req: Request, res: Response) => {
  const internal = getApiHealthMetrics();
  res.json({
    status: 'ok',
    geniusConfigured: Boolean(GENIUS_ACCESS_TOKEN),
    spotifyConfigured: Boolean(SPOTIFY_CLIENT_ID() && SPOTIFY_CLIENT_SECRET()),
    uptimeSeconds: internal.uptimeSeconds,
  });
});

// Official Spotify OAuth 2.0 Authorization Code + PKCE endpoints
app.get('/api/auth/url', (_req: Request, res: Response) => {
  const clientId = SPOTIFY_CLIENT_ID();
  const clientSecret = SPOTIFY_CLIENT_SECRET();
  if (!clientId || !clientSecret) {
    res.status(503).json({
      error:
        'Spotify OAuth is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: SPOTIFY_SCOPE,
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    show_dialog: 'true',
  });
  res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const consumed = consumeOAuthState(state, stateNonce);
  if (error || !code || !consumed.valid || !consumed.codeVerifier) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
    return;
  }

  try {
    const clientId = SPOTIFY_CLIENT_ID();
    const clientSecret = SPOTIFY_CLIENT_SECRET();
    const basic = Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64');

    const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri('/auth/callback'),
        code_verifier: consumed.codeVerifier,
      }),
      signal: AbortSignal.timeout(9000),
    });

    const tokenData = (await tokenResp.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
    }

    // Fetch minimal user profile for display
    let displayName: string | undefined;
    let avatarUrl: string | undefined;
    let userId: string | undefined;
    try {
      const meResp = await fetch('https://api.spotify.com/v1/me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
        signal: AbortSignal.timeout(5000),
      });
      if (meResp.ok) {
        const me = (await meResp.json()) as {
          id?: string;
          display_name?: string;
          images?: Array<{ url?: string }>;
        };
        userId = me.id;
        displayName = me.display_name || me.id;
        avatarUrl = me.images?.[0]?.url;
      }
    } catch {
      // profile is optional
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSpotifySession(sessionId, {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      accessTokenExpiresAt: Date.now() + Math.max(300, Number(tokenData.expires_in) || 3600) * 1000,
      displayName,
      avatarUrl,
      userId,
    });

    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Spotify OAuth callback error:', err);
    // Avoid 502/503/504 because the proxy intercepts those with warmup HTML
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Spotify token exchange failed'));
  }
});

app.get('/api/auth/status', async (req: Request, res: Response) => {
  const configured = Boolean(SPOTIFY_CLIENT_ID() && SPOTIFY_CLIENT_SECRET());
  const redirectUri = getRedirectUri('/auth/callback');
  const devRedirectUri =
    'https://ais-dev-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';
  const sharedRedirectUri =
    'https://ais-pre-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const sess = getSpotifySession(sid);
  if (!sess) {
    res.json({ configured, connected: false, redirectUri, devRedirectUri, sharedRedirectUri });
    return;
  }
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.json({ configured, connected: false, redirectUri, devRedirectUri, sharedRedirectUri });
    return;
  }
  res.json({
    configured,
    connected: true,
    redirectUri,
    devRedirectUri,
    sharedRedirectUri,
    user: {
      displayName: sess.displayName || 'Spotify Account',
      avatarUrl: sess.avatarUrl,
      userId: sess.userId,
    },
  });
});

app.post('/api/auth/logout', requireTrustedOrigin, (req: Request, res: Response) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSpotifySession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

// Resolve single YouTube URL or ID
app.post('/api/youtube/resolve', async (req: Request, res: Response) => {
  const input = typeof req.body?.url === 'string' ? req.body.url : '';
  const videoId = extractYouTubeVideoId(input);
  if (!videoId) {
    res.status(400).json({
      error: 'Please enter a valid YouTube video URL or 11-character video ID.',
    });
    return;
  }

  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`,
    )}&format=json`;

    const [oembedRes, meta] = await Promise.all([
      fetch(oembedUrl, {
        headers: YT_HEADERS,
        signal: AbortSignal.timeout(7000),
      }).catch(() => null),
      fetchExactDurationSeconds(videoId),
    ]);

    if (oembedRes && (oembedRes.status === 401 || oembedRes.status === 403)) {
      res.status(422).json({
        error: 'This YouTube video has embedding disabled by the uploader and cannot play inside the app.',
        videoId,
        embeddable: false,
      });
      return;
    }

    if (oembedRes && oembedRes.status === 404) {
      res.status(404).json({
        error: 'Could not find a YouTube video matching that URL or ID.',
      });
      return;
    }

    let rawTitle = meta.title ?? '';
    let rawAuthor = meta.artist ?? '';
    let thumbnailUrl = pickBestThumbnail(videoId);

    if (oembedRes && oembedRes.ok) {
      const oembed = (await oembedRes.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
      };
      if (oembed.title) rawTitle = oembed.title;
      if (oembed.author_name) rawAuthor = oembed.author_name;
      if (typeof oembed.thumbnail_url === 'string' && oembed.thumbnail_url.startsWith('https://')) {
        thumbnailUrl = oembed.thumbnail_url;
      }
    }

    if (!rawTitle) {
      rawTitle = `YouTube Track (${videoId})`;
    }

    const cleaned = cleanMetadata(rawTitle, rawAuthor || 'YouTube');
    const mediaType = classifyYouTubeMedia(rawTitle, rawAuthor || '');

    res.json({
      youtubeId: videoId,
      title: cleaned.title,
      artist: cleaned.artist,
      originalTitle: rawTitle,
      channelName: rawAuthor || cleaned.artist,
      durationSeconds: meta.durationSeconds,
      isLive: meta.isLive,
      thumbnailUrl,
      embeddable: true,
      mediaType,
    });
  } catch (err) {
    console.error('YouTube resolve error:', err);
    res.status(502).json({
      error: 'Unable to reach YouTube right now. Please try again in a moment.',
    });
  }
});

// Resolve public YouTube playlist (InnerTube browse supporting lockupViewModel + HTML fallback)
app.post('/api/youtube/playlist', async (req: Request, res: Response) => {
  const input = typeof req.body?.url === 'string' ? req.body.url : '';
  const playlistId = extractYouTubePlaylistId(input);
  if (!playlistId) {
    res.status(400).json({
      error: 'Please enter a valid public YouTube playlist URL (containing list=...).',
    });
    return;
  }

  type PlaylistTrackItem = {
    youtubeId: string;
    title: string;
    artist: string;
    channelName: string;
    durationSeconds: number;
    thumbnailUrl: string;
  };

  const tracks: PlaylistTrackItem[] = [];
  const seen = new Set<string>();
  let playlistTitle = '';
  let playlistDescription = '';

  const pushTrack = (
    videoId: string,
    rawTitle: string,
    rawChannel: string,
    durationSeconds: number,
  ) => {
    if (!videoId || !YT_ID_REGEX.test(videoId) || seen.has(videoId) || tracks.length >= 100) {
      return;
    }
    const trimmedTitle = rawTitle.trim();
    if (!trimmedTitle || /^\[(deleted|private)\s+video\]$/i.test(trimmedTitle)) return;
    seen.add(videoId);
    const channel = rawChannel.trim() || 'YouTube';
    const cleaned = cleanMetadata(trimmedTitle, channel);
    tracks.push({
      youtubeId: videoId,
      title: cleaned.title,
      artist: cleaned.artist,
      channelName: channel,
      durationSeconds: Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0,
      thumbnailUrl: pickBestThumbnail(videoId),
    });
  };

  const walkForPlaylistVideos = (node: unknown, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 24 || tracks.length >= 100) return;
    if (Array.isArray(node)) {
      for (const item of node) walkForPlaylistVideos(item, depth + 1);
      return;
    }
    const obj = node as Record<string, unknown>;

    // Modern YouTube playlist renderer (lockupViewModel)
    if (obj.lockupViewModel && typeof obj.lockupViewModel === 'object') {
      const lv = obj.lockupViewModel as Record<string, unknown>;
      const contentId = typeof lv.contentId === 'string' ? lv.contentId : '';
      if (contentId && YT_ID_REGEX.test(contentId)) {
        const metaVm = (lv.metadata as Record<string, unknown>)?.lockupMetadataViewModel as
          | Record<string, unknown>
          | undefined;
        const rawTitle =
          typeof (metaVm?.title as Record<string, unknown>)?.content === 'string'
            ? String((metaVm?.title as Record<string, unknown>).content)
            : '';
        const rows = (
          (metaVm?.metadata as Record<string, unknown>)?.contentMetadataViewModel as
            | Record<string, unknown>
            | undefined
        )?.metadataRows as Array<Record<string, unknown>> | undefined;
        const firstParts = rows?.[0]?.metadataParts as Array<Record<string, unknown>> | undefined;
        const rawChannel =
          typeof (firstParts?.[0]?.text as Record<string, unknown>)?.content === 'string'
            ? String((firstParts?.[0]?.text as Record<string, unknown>).content)
            : 'YouTube';
        const overlays = (
          (lv.contentImage as Record<string, unknown>)?.thumbnailViewModel as
            | Record<string, unknown>
            | undefined
        )?.overlays as Array<Record<string, unknown>> | undefined;
        const badges = (
          overlays?.[0]?.thumbnailBottomOverlayViewModel as Record<string, unknown> | undefined
        )?.badges as Array<Record<string, unknown>> | undefined;
        const badgeText =
          typeof (badges?.[0]?.thumbnailBadgeViewModel as Record<string, unknown>)?.text === 'string'
            ? String((badges?.[0]?.thumbnailBadgeViewModel as Record<string, unknown>).text)
            : '';
        pushTrack(contentId, rawTitle, rawChannel, parseDurationText(badgeText));
        return;
      }
    }

    // Legacy playlistVideoRenderer
    if (obj.playlistVideoRenderer && typeof obj.playlistVideoRenderer === 'object') {
      const pv = obj.playlistVideoRenderer as Record<string, unknown>;
      const videoId = typeof pv.videoId === 'string' ? pv.videoId : '';
      const rawTitle = getRunsText(pv.title);
      const channel = getRunsText(pv.shortBylineText) || 'YouTube';
      const lengthSecondsRaw = Number.parseInt(String(pv.lengthSeconds ?? '0'), 10);
      const durationSeconds =
        Number.isFinite(lengthSecondsRaw) && lengthSecondsRaw > 0
          ? lengthSecondsRaw
          : parseDurationText(getRunsText(pv.lengthText));
      pushTrack(videoId, rawTitle, channel, durationSeconds);
      return;
    }

    // Radio / Mix panel renderer (playlistPanelVideoRenderer)
    if (obj.playlistPanelVideoRenderer && typeof obj.playlistPanelVideoRenderer === 'object') {
      const pp = obj.playlistPanelVideoRenderer as Record<string, unknown>;
      const videoId = typeof pp.videoId === 'string' ? pp.videoId : '';
      const rawTitle = getRunsText(pp.title);
      const channel = getRunsText(pp.shortBylineText) || getRunsText(pp.longBylineText) || 'YouTube';
      pushTrack(videoId, rawTitle, channel, parseDurationText(getRunsText(pp.lengthText)));
      return;
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') {
        walkForPlaylistVideos(value, depth + 1);
      }
    }
  };

  const extractTitleAndDesc = (data: Record<string, unknown>) => {
    const metadata = (data.metadata as Record<string, unknown>)?.playlistMetadataRenderer as
      | Record<string, unknown>
      | undefined;
    const header =
      ((data.header as Record<string, unknown>)?.playlistHeaderRenderer as Record<string, unknown>) ||
      ((data.header as Record<string, unknown>)?.pageHeaderRenderer as Record<string, unknown>);
    const pageVm = (header?.content as Record<string, unknown>)?.pageHeaderViewModel as
      | Record<string, unknown>
      | undefined;
    const vmTitle =
      typeof ((pageVm?.title as Record<string, unknown>)?.dynamicTextViewModel as Record<string, unknown>)
        ?.text === 'object'
        ? String(
            (
              (
                (pageVm?.title as Record<string, unknown>)?.dynamicTextViewModel as Record<
                  string,
                  unknown
                >
              )?.text as Record<string, unknown>
            )?.content ?? '',
          )
        : '';

    if (!playlistTitle) {
      playlistTitle =
        (typeof metadata?.title === 'string' && metadata.title.trim()) ||
        vmTitle.trim() ||
        getRunsText(header?.title).trim() ||
        '';
    }
    if (!playlistDescription && typeof metadata?.description === 'string') {
      playlistDescription = metadata.description.trim().slice(0, 220);
    }
  };

  try {
    // 1. Primary path: YouTube InnerTube browse endpoint (fast, avoids consent redirects, supports lockupViewModel)
    const browseId = playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`;
    try {
      const itRes = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': YT_HEADERS['User-Agent'],
          'Accept-Language': 'en-US,en;q=0.9',
          Origin: 'https://www.youtube.com',
          Referer: `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`,
        },
        body: JSON.stringify({
          context: {
            client: {
              hl: 'en',
              gl: 'US',
              clientName: 'WEB',
              clientVersion: '2.20260401.00.00',
            },
          },
          browseId,
        }),
        signal: AbortSignal.timeout(9000),
      });

      if (itRes.ok) {
        const itData = (await itRes.json()) as Record<string, unknown>;
        extractTitleAndDesc(itData);
        walkForPlaylistVideos(itData);
      }
    } catch (innerErr) {
      console.warn('InnerTube playlist browse failed, falling back to HTML:', innerErr);
    }

    // 2. Fallback path: public playlist HTML scrape (handles both lockupViewModel and playlistVideoRenderer)
    if (tracks.length === 0) {
      const playlistUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
      const ytRes = await fetch(playlistUrl, {
        headers: {
          ...YT_HEADERS,
          Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+411;',
        },
        signal: AbortSignal.timeout(9000),
      });

      if (ytRes.ok) {
        const html = await ytRes.text();
        const data = extractInitialData(html);
        if (data) {
          extractTitleAndDesc(data);
          walkForPlaylistVideos(data);
        }
      }
    }

    if (tracks.length === 0) {
      res.status(404).json({
        error: 'No playable tracks were found in that playlist. Verify it is public and try again.',
      });
      return;
    }

    res.json({
      playlistId,
      title: (playlistTitle || 'Imported YouTube Playlist').slice(0, 100),
      description: playlistDescription,
      tracks,
    });
  } catch (err) {
    console.error('YouTube playlist error:', err);
    res.status(502).json({
      error: 'Unable to load playlist from YouTube right now.',
    });
  }
});

// Enhanced search returning separated audio songs & music videos + real album/artist info
type ReleaseType =
  | 'album'
  | 'ep'
  | 'single'
  | 'compilation'
  | 'live'
  | 'remix'
  | 'soundtrack'
  | 'feature'
  | 'other';

interface ServerAlbumEdition {
  collectionId: number;
  title: string;
  year?: string;
  trackCount: number;
}

interface ServerAlbumResult {
  collectionId: number;
  title: string;
  artist: string;
  artworkUrl: string;
  genre?: string;
  year?: string;
  releaseDate?: string;
  releaseType: ReleaseType;
  trackCount: number;
  editionCount?: number;
  alternateEditions?: ServerAlbumEdition[];
  matchScore: number;
}

// Compute canonical base album/release title so Deluxe / Clean / Anniversary / Instrumental / Commentary group together
function canonicalReleaseBase(rawTitle: string): { base: string; isVariant: boolean; penalty: number } {
  let s = rawTitle.trim();
  const orig = s;
  let penalty = 0;

  s = s.replace(/\s*-\s*(EP|Single)$/i, '').trim();

  // Explicit variant subtitles after colon or dash (e.g. "eternal sunshine deluxe: brighter days ahead")
  if (/\b(instrumental version|a cappella version|acapella version|commentary)\b/i.test(s)) {
    penalty += 55;
  }
  if (/\b(clean edit|edited|clean version)\b/i.test(s)) {
    penalty += 30;
  }
  if (/\b(karaoke|tribute|backing track)\b/i.test(s)) {
    penalty += 120;
  }
  if (/\b(slightly deluxe|super deluxe|deluxe edition|deluxe version|\(deluxe\)|\[deluxe\]|expanded edition|tenth anniversary|10th anniversary|anniversary edition|special edition|collector'?s edition|bonus track|tour edition|platinum edition|international edition|japan edition|complete edition|reissue|remastered|remaster|standard edition)\b/i.test(s)) {
    penalty += 12;
  }

  // Strip trailing edition descriptors in parens/brackets
  let stripped = s.replace(
    /\s*[\[(][^\]\)]*(?:deluxe|anniversary|expanded|edition|version|edited|clean|explicit|instrumental|a\s*cappella|acapella|commentary|remaster(?:ed)?|bonus|reissue|standard|special|platinum|japan|international|collector|live|mono|stereo|holiday)[^\]\)]*[\])]/gi,
    '',
  );

  // Strip trailing "deluxe: ..." or "deluxe" suffix (e.g. "eternal sunshine deluxe: brighter days ahead" -> "eternal sunshine")
  stripped = stripped
    .replace(/\s+deluxe(?:\s*:.*)?$/i, '')
    .replace(/\s*:\s*(?:the\s+)?(?:deluxe|expanded|anniversary|commentary|instrumental|a\s*cappella|special|collector'?s|complete|bonus)(?:\s+.*)?$/i, '')
    .replace(/\s*-\s*(?:deluxe|expanded|anniversary|remastered|edited|clean|commentary|instrumental)(?:\s+.*)?$/i, '')
    .replace(/\s*\(\s*ft\.[^)]*\)/gi, '')
    .replace(/\s*\(\s*feat\.[^)]*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Handle "Wicked: For Good – The Soundtrack" vs commentary variant
  stripped = stripped.replace(/\s*[–—-]\s*the soundtrack$/i, ' soundtrack').trim();

  const base = normSearchText(stripped || s);
  const isVariant = base !== normSearchText(orig.replace(/\s*-\s*(EP|Single)$/i, '').trim()) || penalty > 0;
  return { base, isVariant, penalty };
}

function classifyItunesRelease(
  collectionName: string,
  trackCount: number,
  deezerRecordType?: string,
  releaseArtist?: string,
  targetArtistName?: string,
): {
  cleanTitle: string;
  releaseType: ReleaseType;
} {
  const name = collectionName.trim();
  const lower = name.toLowerCase();
  const isEpSuffix = /\s*-\s*EP$/i.test(name);
  const isSingleSuffix = /\s*-\s*Single$/i.test(name);
  const cleanTitle = name.replace(/\s*-\s*(EP|Single)$/i, '').trim();

  // 1. Check Featured Artist / Various Artists appearance when evaluating an artist's own discography
  if (targetArtistName && releaseArtist) {
    const tNorm = normSearchText(targetArtistName);
    const rNorm = normSearchText(releaseArtist);
    const isVarious = /\b(various artists|original .* cast|soundtrack cast|broadway cast)\b/.test(rNorm);
    const primaryOwner = rNorm.split(/\b(?:feat|ft|with|&|and|x)\b/)[0].trim();
    if (isVarious) {
      if (/\b(soundtrack|ost|original\s+(?:motion\s+picture|television|series|film|movie|broadway|game))\b/i.test(lower)) {
        return { cleanTitle, releaseType: 'soundtrack' };
      }
      return { cleanTitle, releaseType: 'feature' };
    }
    if (tNorm && primaryOwner && primaryOwner !== tNorm && !primaryOwner.includes(tNorm)) {
      return { cleanTitle, releaseType: 'feature' };
    }
  }

  // 2. Soundtracks (never studio albums)
  if (
    /\b(soundtrack|o\.s\.t\.|ost|original\s+(?:motion\s+picture|television|series|film|movie|broadway|game|score)|from\s+the\s+(?:netflix|hbo|disney|apple\s+tv|motion\s+picture|film|movie|series)|motion\s+picture\s+soundtrack|cast\s+recording)\b/i.test(
      lower,
    )
  ) {
    return { cleanTitle, releaseType: 'soundtrack' };
  }

  // 3. Remix albums / collections (single remixes stay Singles)
  const looksLikeRemixCollection =
    /\b(the\s+remixes|remix\s+album|remix\s+collection|club\s+remixes|reimagined|reworked)\b/i.test(lower) ||
    (/\bremixes\b/i.test(lower) && (trackCount >= 3 || deezerRecordType === 'album' || deezerRecordType === 'ep'));
  if (looksLikeRemixCollection) {
    return { cleanTitle, releaseType: 'remix' };
  }

  // 4. Live albums (not studio albums; exclude "slightly deluxe and also live" edition of a studio album)
  const isStudioDeluxeWithLiveBonus = /\bdeluxe\b.*\band also live\b/i.test(lower);
  const looksLikeLiveAlbum =
    !isStudioDeluxeWithLiveBonus &&
    (/\b(live\s+(?:at|from|in|on|album|tour|session|recording|concert|version|performances?)|official\s+live|tour\s+live|swt\s+live|unplugged|tiny\s+desk|in\s+concert|mtv\s+unplugged|\(live\)|\[live\]|live\s+in\s+[a-z])\b/i.test(
      lower,
    ) ||
      /\blive$/i.test(cleanTitle));
  if (looksLikeLiveAlbum && (trackCount >= 4 || deezerRecordType === 'album' || deezerRecordType === 'ep')) {
    return { cleanTitle, releaseType: 'live' };
  }

  // 5. Compilation albums
  if (
    deezerRecordType === 'compile' ||
    /\b(greatest\s+hits|best\s+of|the\s+collection|anthology|essentials|platinum\s+collection|definitive\s+collection|gold\s+hits|complete\s+collection|singles\s+collection|compilation|box\s+set|the\s+singles|ultimate\s+collection)\b/i.test(
      lower,
    )
  ) {
    return { cleanTitle, releaseType: 'compilation' };
  }

  // 6. Use authoritative Deezer record_type when available
  if (deezerRecordType === 'ep') return { cleanTitle, releaseType: 'ep' };
  if (deezerRecordType === 'single') return { cleanTitle, releaseType: 'single' };
  if (deezerRecordType === 'album') {
    if (isEpSuffix || (trackCount > 0 && trackCount <= 6 && !isSingleSuffix)) {
      return { cleanTitle, releaseType: 'ep' };
    }
    if (isSingleSuffix || (trackCount > 0 && trackCount <= 2)) {
      return { cleanTitle, releaseType: 'single' };
    }
    return { cleanTitle, releaseType: 'album' };
  }

  // 7. Reliable iTunes heuristic fallback when Deezer record_type is unavailable
  if (isEpSuffix || (trackCount >= 3 && trackCount <= 6 && !isSingleSuffix)) {
    return { cleanTitle, releaseType: 'ep' };
  }
  if (isSingleSuffix || (trackCount > 0 && trackCount <= 2)) {
    return { cleanTitle, releaseType: 'single' };
  }
  if (trackCount >= 7) {
    return { cleanTitle, releaseType: 'album' };
  }
  return { cleanTitle, releaseType: 'other' };
}

function deduplicateAndGroupReleases(releases: ServerAlbumResult[]): ServerAlbumResult[] {
  const groups = new Map<string, ServerAlbumResult[]>();

  for (const rel of releases) {
    const aNorm = normSearchText(rel.artist.split(/\b(?:feat|ft|with|&|and)\b/)[0] || rel.artist);
    const { base } = canonicalReleaseBase(rel.title);
    const bucket = rel.releaseType === 'single' ? 'single' : rel.releaseType;
    const key = `${aNorm}::${base}::${bucket}`;
    const list = groups.get(key) || [];
    list.push(rel);
    groups.set(key, list);
  }

  const output: ServerAlbumResult[] = [];

  for (const group of groups.values()) {
    // Pick the cleanest original edition as canonical (avoid commentary, instrumental, edited, clean)
    const ranked = [...group].sort((a, b) => {
      const pa = canonicalReleaseBase(a.title).penalty;
      const pb = canonicalReleaseBase(b.title).penalty;
      if (pa !== pb) return pa - pb;
      // Prefer genuine iTunes collectionId (> 0) for playback
      const hasItA = a.collectionId > 0 ? 1 : 0;
      const hasItB = b.collectionId > 0 ? 1 : 0;
      if (hasItA !== hasItB) return hasItB - hasItA;
      // Prefer earlier original release date for same penalty tier
      const dateA = a.releaseDate || a.year || '9999';
      const dateB = b.releaseDate || b.year || '9999';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return b.trackCount - a.trackCount;
    });

    const primary = ranked[0];
    const alternates: ServerAlbumEdition[] = ranked
      .slice(1)
      .filter((ed) => ed.collectionId !== primary.collectionId && normSearchText(ed.title) !== normSearchText(primary.title))
      .map((ed) => ({
        collectionId: ed.collectionId,
        title: ed.title,
        year: ed.year,
        trackCount: ed.trackCount,
      }));

    output.push({
      ...primary,
      editionCount: ranked.length,
      alternateEditions: alternates.length > 0 ? alternates.slice(0, 6) : undefined,
    });
  }

  return output;
}

const ORIGIN_MAP: Array<[RegExp, string]> = [
  [/\blos angeles\b/i, 'Los Angeles, US'],
  [/\bnew york(?:\s+city)?\b/i, 'New York, US'],
  [/\batlanta\b/i, 'Atlanta, US'],
  [/\bchicago\b/i, 'Chicago, US'],
  [/\bhouston\b/i, 'Houston, US'],
  [/\bseattle\b/i, 'Seattle, US'],
  [/\btoronto\b/i, 'Toronto, Canada'],
  [/\blondon\b/i, 'London, UK'],
  [/\bmanchester\b/i, 'Manchester, UK'],
  [/\bseoul\b/i, 'Seoul, South Korea'],
  [/\btokyo\b/i, 'Tokyo, Japan'],
  [/\bsydney\b/i, 'Sydney, Australia'],
  [/\bmelbourne\b/i, 'Melbourne, Australia'],
  [/\bpuerto rican\b|\bpuerto rico\b/i, 'Puerto Rico'],
  [/\bamerican\b|\bunited states\b/i, 'United States'],
  [/\bbritish\b|\benglish\b|\bscottish\b|\bwelsh\b|\bunited kingdom\b/i, 'United Kingdom'],
  [/\bcanadian\b|\bcanada\b/i, 'Canada'],
  [/\bsouth korean\b|\bkorean\b/i, 'South Korea'],
  [/\bjapanese\b|\bjapan\b/i, 'Japan'],
  [/\baustralian\b|\baustralia\b/i, 'Australia'],
  [/\birish\b|\bireland\b/i, 'Ireland'],
  [/\bcolombian\b|\bcolombia\b/i, 'Colombia'],
  [/\bbrazilian\b|\bbrazil\b/i, 'Brazil'],
  [/\bmexican\b|\bmexico\b/i, 'Mexico'],
  [/\bfrench\b|\bfrance\b/i, 'France'],
  [/\bgerman\b|\bgermany\b/i, 'Germany'],
  [/\bswedish\b|\bsweden\b/i, 'Sweden'],
  [/\bnigerian\b|\bnigeria\b/i, 'Nigeria'],
  [/\bbarbadian\b|\bbarbados\b/i, 'Barbados'],
  [/\bspanish\b|\bspain\b/i, 'Spain'],
];

async function fetchArtistWikiSummary(artistName: string): Promise<{
  bio: string | null;
  shortBio: string | null;
  origin: string | null;
  bioSource: string | null;
}> {
  const cleanName = artistName.trim();
  if (!cleanName) return { bio: null, shortBio: null, origin: null, bioSource: null };

  const cacheKey = `artist_wiki_v1:${cleanName.toLowerCase()}`;
  const cached = getCached<{
    bio: string | null;
    shortBio: string | null;
    origin: string | null;
    bioSource: string | null;
  }>(cacheKey);
  if (cached) return cached;

  let result = {
    bio: null as string | null,
    shortBio: null as string | null,
    origin: null as string | null,
    bioSource: null as string | null,
  };

  try {
    const candidates = [
      cleanName,
      `${cleanName} (singer)`,
      `${cleanName} (band)`,
      `${cleanName} (group)`,
      `${cleanName} (musician)`,
    ];
    for (const title of candidates) {
      const r = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
        {
          headers: { 'User-Agent': 'CANTOMusicApp/1.0' },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (!r.ok) continue;
      const j = (await r.json()) as {
        extract?: string;
        type?: string;
        description?: string;
        content_urls?: { desktop?: { page?: string } };
      };
      if (j.type === 'disambiguation' || !j.extract) continue;
      const combined = `${j.description || ''} ${j.extract}`;
      if (
        !/singer|musician|band|group|rapper|songwriter|producer|artist|pop|rock|hip hop|r&b|music|girl group|boy band|album|recording|duo|dj/i.test(
          combined,
        )
      ) {
        continue;
      }

      const fullBio = j.extract.replace(/\s+/g, ' ').trim();
      // Pick first 1–2 crisp sentences for search results (never mid-sentence cut)
      const sentences = fullBio.match(/[^.!?]+[.!?]+/g) || [fullBio];
      let shortBio = sentences[0].trim();
      if (shortBio.length < 105 && sentences[1] && shortBio.length + sentences[1].trim().length <= 230) {
        shortBio = `${shortBio} ${sentences[1].trim()}`;
      }
      if (shortBio.length > 240) {
        shortBio = `${shortBio.slice(0, 237).replace(/\s+\S*$/, '')}…`;
      }

      const originSource = `${j.description || ''} ${sentences[0] || ''}`;
      let origin: string | null = null;
      for (const [re, label] of ORIGIN_MAP) {
        if (re.test(originSource)) {
          origin = label;
          break;
        }
      }

      result = {
        bio: fullBio.slice(0, 560),
        shortBio,
        origin,
        bioSource: j.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
      };
      break;
    }
  } catch {
    // optional enrichment
  }

  setCached(cacheKey, result, 6 * 60 * 60 * 1000);
  return result;
}

function normalizeAlbumQuery(raw: string): { full: string; titlePart: string; artistPart: string } {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  const byMatch = cleaned.match(/^(.+?)\s+by\s+(.+)$/i);
  if (byMatch) {
    return {
      full: `${byMatch[1].trim()} ${byMatch[2].trim()}`,
      titlePart: byMatch[1].trim(),
      artistPart: byMatch[2].trim(),
    };
  }
  const dashMatch = cleaned.match(/^(.+?)\s+-\s+(.+)$/);
  if (dashMatch) {
    return {
      full: `${dashMatch[1].trim()} ${dashMatch[2].trim()}`,
      titlePart: dashMatch[2].trim(),
      artistPart: dashMatch[1].trim(),
    };
  }
  return { full: cleaned, titlePart: cleaned, artistPart: '' };
}

interface SpotifyListenerEntry {
  rank: number;
  name: string;
  monthlyListeners: number;
  dailyChange: number;
  peakRank: number;
  peakListeners: number;
}

interface ServerArtistResult {
  id: string;
  deezerId?: number;
  name: string;
  imageUrl?: string;
  fans?: number;
  spotifyMonthlyListeners?: number | null;
  dailyListenerChange?: number | null;
  trend?: 'up' | 'down' | 'steady' | null;
  genre?: string;
  origin?: string;
  bio?: string;
  bioSource?: string;
  matchScore: number;
}

interface ServerSongResult {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds: number;
  popularity: number;
  explicit?: boolean;
  matchScore: number;
}

function normSearchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘‛`´]/g, '')
    .replace(/\s*-\s*(ep|single)$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripParenNoise(s: string): string {
  return s.replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, '').trim();
}

function hasWholeWord(haystack: string, word: string): boolean {
  if (!word) return false;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i').test(haystack);
}

// Cached verified Spotify monthly listeners table (public Kworb aggregation, 6h TTL)
let kworbListenersCache: { data: Map<string, SpotifyListenerEntry>; exp: number } | null = null;
let kworbFetchInFlight: Promise<Map<string, SpotifyListenerEntry>> | null = null;

async function fetchSpotifyMonthlyListenersMap(): Promise<Map<string, SpotifyListenerEntry>> {
  if (kworbListenersCache && kworbListenersCache.exp > Date.now()) {
    return kworbListenersCache.data;
  }
  if (kworbFetchInFlight) return kworbFetchInFlight;

  kworbFetchInFlight = (async () => {
    const map = new Map<string, SpotifyListenerEntry>();
    try {
      const resp = await fetch('https://kworb.net/spotify/listeners.html', {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CANTO/1.0)',
          Accept: 'text/html',
        },
        signal: AbortSignal.timeout(9000),
      });
      if (resp.ok) {
        const html = await resp.text();
        const rowRegex =
          /<tr>\s*<td>(\d+)<\/td>\s*<td class="text"><div><a[^>]*>([^<]+)<\/a><\/div><\/td>\s*<td>([\d,]+)<\/td>\s*<td>(-?[\d,]+)<\/td>\s*<td>(\d+)<\/td>\s*<td class="smaller">([\d,]+)<\/td>\s*<\/tr>/gi;
        let m: RegExpExecArray | null;
        while ((m = rowRegex.exec(html)) !== null) {
          const rank = Number.parseInt(m[1], 10);
          const name = decodeHtmlEntities(m[2]).trim();
          const monthlyListeners = Number.parseInt(m[3].replace(/,/g, ''), 10);
          const dailyChange = Number.parseInt(m[4].replace(/,/g, ''), 10);
          const peakRank = Number.parseInt(m[5], 10);
          const peakListeners = Number.parseInt(m[6].replace(/,/g, ''), 10);
          if (!name || !Number.isFinite(monthlyListeners)) continue;
          const key = normSearchText(name);
          if (!key || map.has(key)) continue;
          map.set(key, { rank, name, monthlyListeners, dailyChange, peakRank, peakListeners });
        }
      }
    } catch {
      // leave map empty if upstream unavailable — never invent metrics
    }
    if (map.size > 0) {
      kworbListenersCache = { data: map, exp: Date.now() + 6 * 60 * 60 * 1000 };
    } else if (kworbListenersCache) {
      return kworbListenersCache.data;
    }
    return map;
  })().finally(() => {
    kworbFetchInFlight = null;
  });

  return kworbFetchInFlight;
}

function lookupArtistMetricsFromMap(
  artistName: string,
  map: Map<string, SpotifyListenerEntry>,
) {
  const key = normSearchText(artistName);
  const entry = map.get(key);
  if (!entry) return null;
  const trend: 'up' | 'down' | 'steady' =
    entry.dailyChange > 5000 ? 'up' : entry.dailyChange < -5000 ? 'down' : 'steady';
  return {
    spotifyMonthlyListeners: entry.monthlyListeners,
    dailyListenerChange: entry.dailyChange,
    trend,
    globalRank: entry.rank,
    peakRank: entry.peakRank,
    peakListeners: entry.peakListeners,
    source: 'Spotify (via Kworb)',
  };
}

async function lookupBillboardArtistMovement(artistName: string) {
  const aNorm = normSearchText(artistName);
  if (!aNorm) return null;
  try {
    const cachedChart = getCached<{ tracks?: ChartTrackItem[] }>('chart:billboard-hot-100');
    let tracks = cachedChart?.tracks;
    if (!tracks) {
      const fetched = await fetchBillboardArchive('recent', 100);
      tracks = fetched.tracks;
    }
    const matching = (tracks || []).filter((t) => {
      const tArt = normSearchText(t.artist || '');
      return tArt === aNorm || hasWholeWord(tArt, aNorm);
    });
    if (matching.length === 0) return null;
    matching.sort((a, b) => a.rank - b.rank);
    const best = matching[0];
    const movement =
      typeof best.lastWeek === 'number' && best.lastWeek > 0 ? best.lastWeek - best.rank : null;
    return {
      title: best.title,
      rank: best.rank,
      lastWeek: best.lastWeek ?? null,
      peakPosition: best.peakPosition ?? best.rank,
      weeksOnChart: best.weeksOnChart ?? 1,
      movement,
    };
  } catch {
    return null;
  }
}

function isNoisyRemixOrEdit(title: string, seedTitle = ''): boolean {
  const tLow = title.toLowerCase();
  const sLow = seedTitle.toLowerCase();
  if (/karaoke|originally performed|tribute|kidz bop|lullaby|piano cover|instrumental version/.test(tLow)) {
    return true;
  }
  const seedWantsRemix = /remix|club|edit|vip|slowed|sped up|nightcore|extended/.test(sLow);
  if (seedWantsRemix) return false;
  return /\b(remix|club mix|extended mix|radio edit|dj edit|vip mix|slowed|sped up|nightcore|mashup|megamix|bootleg|rework|8d audio|farenthide|aligator|hardstyle|bass boosted)\b/.test(
    tLow,
  );
}

// Verified artist popularity metrics endpoint (Spotify monthly listeners + Billboard Hot 100 movement)
app.get('/api/artists/:name/metrics', async (req: Request, res: Response) => {
  const artistName = decodeURIComponent(String(req.params.name || '')).trim();
  if (!artistName) {
    res.status(400).json({ error: 'Artist name required.' });
    return;
  }
  const [listenersMap, billboard] = await Promise.all([
    fetchSpotifyMonthlyListenersMap(),
    lookupBillboardArtistMovement(artistName),
  ]);
  const kworb = lookupArtistMetricsFromMap(artistName, listenersMap);
  res.json({
    artist: artistName,
    spotifyMonthlyListeners: kworb?.spotifyMonthlyListeners ?? null,
    dailyListenerChange: kworb?.dailyListenerChange ?? null,
    trend: kworb?.trend ?? null,
    globalRank: kworb?.globalRank ?? null,
    peakRank: kworb?.peakRank ?? null,
    peakListeners: kworb?.peakListeners ?? null,
    source: kworb ? 'Spotify (via Kworb)' : null,
    billboardTopSong: billboard,
  });
});

async function searchArtistsInternal(rawQuery: string, limit = 16): Promise<ServerArtistResult[]> {
  const qNorm = normSearchText(rawQuery);
  if (!qNorm) return [];
  const cacheKey = `artists_v4:${qNorm}:${limit}`;
  const cached = getCached<ServerArtistResult[]>(cacheKey);
  if (cached) return cached;

  const [spToken, listenersMap] = await Promise.all([
    getSpotifyAppAccessToken(),
    fetchSpotifyMonthlyListenersMap(),
  ]);

  const spRes = spToken
    ? await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(rawQuery)}&type=artist&limit=20`,
        {
          headers: { Authorization: `Bearer ${spToken}` },
          signal: AbortSignal.timeout(6000),
        },
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    : null;

  const spList = (
    spRes as {
      artists?: {
        items?: Array<{
          id?: string;
          name?: string;
          popularity?: number;
          followers?: { total?: number };
          genres?: string[];
          images?: Array<{ url?: string }>;
        }>;
      };
    } | null
  )?.artists?.items || [];

  const byKey = new Map<string, ServerArtistResult>();
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 1);

  // 65% popularity / 35% name relevance (0–100 scale)
  const scoreArtist = (
    name: string,
    spotifyPop: number | null,
    monthlyListeners = 0,
    fans = 0,
  ): number => {
    const aNorm = normSearchText(name);
    if (!aNorm) return -100;
    let relevance = 0;
    if (aNorm === qNorm) relevance = 35;
    else if (aNorm.startsWith(qNorm)) relevance = 29;
    else if (hasWholeWord(aNorm, qNorm)) relevance = 25;
    else if (qTokens.length > 0 && qTokens.every((t) => aNorm.includes(t))) relevance = 21;
    else if (qTokens.length > 1 && qTokens.some((t) => t.length >= 2 && hasWholeWord(aNorm, t))) relevance = 12;
    else return -50;

    let popScore = 0;
    if (spotifyPop !== null && spotifyPop > 0) {
      popScore = Math.round((Math.min(100, spotifyPop) / 100) * 65);
    } else if (monthlyListeners > 0) {
      popScore = Math.min(65, Math.round((Math.log10(monthlyListeners + 1) / 8.2) * 65));
    } else if (fans > 0) {
      popScore = Math.min(58, Math.round((Math.log10(fans + 1) / 7.5) * 58));
    }
    return popScore + relevance;
  };

  for (const a of spList) {
    if (!a.id || !a.name) continue;
    const metrics = lookupArtistMetricsFromMap(a.name, listenersMap);
    const spPop = typeof a.popularity === 'number' ? a.popularity : null;
    const followers = Number(a.followers?.total) || 0;
    const score = scoreArtist(a.name, spPop, metrics?.spotifyMonthlyListeners || 0, followers);
    if (score < 12) continue;
    const key = normSearchText(a.name);
    const pic = a.images?.[0]?.url || a.images?.[1]?.url || undefined;
    const existing = byKey.get(key);
    if (!existing || score > existing.matchScore) {
      byKey.set(key, {
        id: `sp_${a.id}`,
        name: a.name,
        genre: a.genres?.[0],
        imageUrl: pic,
        fans: followers,
        spotifyMonthlyListeners: metrics?.spotifyMonthlyListeners ?? null,
        dailyListenerChange: metrics?.dailyListenerChange ?? null,
        trend: metrics?.trend ?? null,
        matchScore: score,
      });
    }
  }

  // Fallback to Deezer/iTunes only if Spotify returned no artists
  if (byKey.size === 0) {
    const [dzRes, itRes] = await Promise.all([
      fetch(`https://api.deezer.com/search/artist?q=${encodeURIComponent(rawQuery)}&limit=15`, {
        signal: AbortSignal.timeout(5500),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(rawQuery)}&entity=musicArtist&limit=10`, {
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const dzList = (dzRes as { data?: Array<{ id?: number; name?: string; nb_fan?: number; picture_xl?: string; picture_big?: string; picture_medium?: string }> } | null)?.data || [];
    for (const a of dzList) {
      if (!a.id || !a.name) continue;
      const fans = Number(a.nb_fan) || 0;
      const metrics = lookupArtistMetricsFromMap(a.name, listenersMap);
      const score = scoreArtist(a.name, null, metrics?.spotifyMonthlyListeners || 0, fans);
      if (score < 12) continue;
      const key = normSearchText(a.name);
      const pic = a.picture_xl || a.picture_big || a.picture_medium || undefined;
      const existing = byKey.get(key);
      if (!existing || score > existing.matchScore || fans > (existing.fans || 0)) {
        byKey.set(key, {
          id: `dz_${a.id}`,
          deezerId: a.id,
          name: a.name,
          imageUrl: pic,
          fans,
          spotifyMonthlyListeners: metrics?.spotifyMonthlyListeners ?? null,
          dailyListenerChange: metrics?.dailyListenerChange ?? null,
          trend: metrics?.trend ?? null,
          matchScore: score,
        });
      }
    }

    const itList = (itRes as { results?: Array<{ artistId?: number; artistName?: string; primaryGenreName?: string }> } | null)?.results || [];
    for (const a of itList) {
      if (!a.artistName) continue;
      const key = normSearchText(a.artistName);
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.genre && a.primaryGenreName) existing.genre = a.primaryGenreName;
        continue;
      }
      const metrics = lookupArtistMetricsFromMap(a.artistName, listenersMap);
      const score = scoreArtist(a.artistName, null, metrics?.spotifyMonthlyListeners || 0, 0);
      if (score < 24) continue;
      byKey.set(key, {
        id: `it_${a.artistId || key}`,
        name: a.artistName,
        genre: a.primaryGenreName,
        spotifyMonthlyListeners: metrics?.spotifyMonthlyListeners ?? null,
        dailyListenerChange: metrics?.dailyListenerChange ?? null,
        trend: metrics?.trend ?? null,
        matchScore: score,
      });
    }
  }

  const sorted = Array.from(byKey.values()).sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    const bPop = b.spotifyMonthlyListeners || b.fans || 0;
    const aPop = a.spotifyMonthlyListeners || a.fans || 0;
    return bPop - aPop;
  });

  const lead = sorted[0];
  const leadStrong = Boolean(lead && ((lead.spotifyMonthlyListeners || 0) >= 500_000 || (lead.fans || 0) >= 5000));
  const filtered = leadStrong
    ? sorted.filter((a, idx) => {
        if (idx === 0) return true;
        const fans = a.fans || 0;
        const low = a.name.toLowerCase();
        if (/\b(leak|leaks|unreleased|fan\s*page|updates|archive)\b/.test(low) && fans < 5000) return false;
        if (!a.spotifyMonthlyListeners && fans < 1000 && normSearchText(a.name).includes(qNorm)) return false;
        return true;
      })
    : sorted;

  const results = filtered.slice(0, limit);
  setCached(cacheKey, results, 15 * 60 * 1000);
  return results;
}

async function searchSongsInternal(
  _rawQuery: string,
  parsed: { full: string; titlePart: string; artistPart: string },
  limit = 40,
): Promise<ServerSongResult[]> {
  const qNorm = normSearchText(parsed.full);
  const titleNorm = normSearchText(parsed.titlePart);
  const artistNorm = normSearchText(parsed.artistPart);
  if (!qNorm) return [];

  const cacheKey = `songs_v5:${qNorm}:${limit}`;
  const cached = getCached<ServerSongResult[]>(cacheKey);
  if (cached) return cached;

  const spToken = await getSpotifyAppAccessToken();
  const spRes = spToken
    ? await fetch(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(parsed.full)}&type=track&limit=35`,
        {
          headers: { Authorization: `Bearer ${spToken}` },
          signal: AbortSignal.timeout(6000),
        },
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    : null;

  const spTracks = (
    spRes as {
      tracks?: {
        items?: Array<{
          id?: string;
          name?: string;
          duration_ms?: number;
          popularity?: number;
          explicit?: boolean;
          artists?: Array<{ name?: string }>;
          album?: { name?: string; images?: Array<{ url?: string }> };
        }>;
      };
    } | null
  )?.tracks?.items || [];

  const byKey = new Map<string, ServerSongResult>();
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 1);

  // Strict 65% Popularity / 35% Title Relevance ranking (0–100 scale)
  // Apostrophes/accents are normalized away so "its", "it's", and "it’s" match identically.
  const scoreSong = (title: string, artist: string, popularityNorm0To1M: number, isProxy = false): number => {
    const tNorm = normSearchText(title);
    const tBase = normSearchText(stripParenNoise(title));
    const aNorm = normSearchText(artist);
    const combined = `${tNorm} ${aNorm}`;
    let relevance = 0;

    if (artistNorm) {
      let aRel = 0;
      if (aNorm === artistNorm) aRel = 14;
      else if (hasWholeWord(aNorm, artistNorm) || aNorm.includes(artistNorm)) aRel = 9;
      else aRel = -12;

      let tRel = 0;
      if (tBase === titleNorm || tNorm === titleNorm) tRel = 21;
      else if (tBase.startsWith(titleNorm) || titleNorm.startsWith(tBase)) tRel = 16;
      else if (hasWholeWord(tNorm, titleNorm)) tRel = 12;
      else if (tNorm.includes(titleNorm)) tRel = 8;
      relevance = aRel + tRel;
    } else {
      if (tNorm === qNorm || tBase === qNorm) relevance = 35;
      else if (tBase.startsWith(qNorm) || tNorm.startsWith(qNorm)) relevance = 29;
      else if (hasWholeWord(tBase, qNorm) && tBase.split(' ').length <= 3) relevance = 26;
      else if (hasWholeWord(tNorm, qNorm)) relevance = 23;
      else if (aNorm === qNorm) relevance = 25;
      else if (aNorm.startsWith(qNorm)) relevance = 21;
      else if (aNorm.includes(qNorm)) relevance = 17;
      else if (tNorm.includes(qNorm)) relevance = 14;
      else {
        // Detect multi-word title+artist queries without "by" or "-" (e.g., "roar katy perry")
        const titleToks = tBase.split(' ').filter(Boolean);
        const artistToks = aNorm.split(' ').filter(Boolean);
        let inTitleCount = 0;
        let inArtistCount = 0;
        let matched = 0;
        for (const tok of qTokens) {
          const hitTitle = titleToks.some((tt) => tt === tok || (tok.length >= 3 && tt.startsWith(tok)));
          const hitArtist = artistToks.some((at) => at === tok || (tok.length >= 3 && at.startsWith(tok)));
          if (hitTitle) inTitleCount += 1;
          if (hitArtist) inArtistCount += 1;
          if (hitTitle || hitArtist || combined.includes(tok)) matched += 1;
        }
        if (qTokens.length >= 2 && matched === qTokens.length && inTitleCount >= 1 && inArtistCount >= 1) {
          const titleTightBonus = titleToks.length <= inTitleCount + 1 ? 35 : 31;
          relevance = titleTightBonus;
        } else if (qTokens.length > 0 && matched === qTokens.length) {
          relevance = 25;
        } else if (qTokens.length > 1 && matched > 0) {
          relevance = Math.round((matched / qTokens.length) * 18);
        } else {
          return -40;
        }
      }
    }

    // 65% popularity weight (0..65); unverified iTunes proxy capped at 24 pts
    const rawPopPts = popularityNorm0To1M > 0
      ? Math.min(65, Math.round((popularityNorm0To1M / 1_000_000) * 65))
      : 0;
    const popWeight = isProxy ? Math.min(24, rawPopPts) : rawPopPts;
    let score = popWeight + relevance;

    // Downrank karaoke / tribute / lullaby / cover noise unless explicitly searched
    const rawLow = `${title} ${artist}`.toLowerCase();
    if (/karaoke|originally performed|tribute|kidz bop|lullaby|piano cover|instrumental version/.test(rawLow)) {
      if (!/karaoke|tribute|lullaby|piano|instrumental/.test(qNorm)) {
        score -= 65;
      }
    }
    // Mildly nudge unrequested alternate edits below the canonical studio recording
    const variantTerms: Array<[RegExp, string]> = [
      [/\bsped\s*up\b|\bnightcore\b/, 'sped'],
      [/\bslowed\b|\breverb\b/, 'slowed'],
      [/\bremix\b/, 'remix'],
      [/\bacoustic\b/, 'acoustic'],
      [/\bcover\b/, 'cover'],
      [/\b8d\b/, '8d'],
      [/\blive\b/, 'live'],
    ];
    for (const [pat, kw] of variantTerms) {
      if (pat.test(rawLow) && !qNorm.includes(kw)) {
        score -= 10;
        break;
      }
    }

    return score;
  };

  for (const t of spTracks) {
    if (!t.id || !t.name || !t.artists?.[0]?.name) continue;
    const artistName = t.artists.map((a) => a.name).filter(Boolean).join(', ');
    const primaryArtist = t.artists[0].name;
    // Map Spotify native 0..100 popularity to 0..1_000_000 for consistent thresholds across server
    const spPop = typeof t.popularity === 'number' ? t.popularity : 0;
    const pop = Math.max(0, Math.min(100, spPop)) * 10_000;
    const score = scoreSong(t.name, artistName, pop, false);
    if (score < 10) continue;
    const key = `${normSearchText(primaryArtist)}::${normSearchText(stripParenNoise(t.name))}`;
    const art = t.album?.images?.[0]?.url || t.album?.images?.[1]?.url || undefined;
    const candidate: ServerSongResult = {
      id: `sp_${t.id}`,
      title: t.name,
      artist: artistName,
      album: t.album?.name,
      artworkUrl: art,
      durationSeconds: Math.round((Number(t.duration_ms) || 0) / 1000),
      popularity: pop,
      explicit: Boolean(t.explicit),
      matchScore: score,
    };
    const existing = byKey.get(key);
    if (!existing || candidate.matchScore > existing.matchScore) {
      byKey.set(key, candidate);
    }
  }

  // Fallback/enrich with Deezer + iTunes when Spotify returns no or sparse results
  if (byKey.size < 6) {
    const [dzRes, itRes] = await Promise.all([
      fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(parsed.full)}&limit=35`, {
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(parsed.full)}&entity=song&limit=35`, {
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const dzTracks = (dzRes as {
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        rank?: number;
        explicit_lyrics?: boolean;
        artist?: { name?: string };
        album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
      }>;
    } | null)?.data || [];

    for (const t of dzTracks) {
      if (!t.id || !t.title || !t.artist?.name) continue;
      const pop = Number(t.rank) || 0;
      const score = scoreSong(t.title, t.artist.name, pop, false);
      if (score < 10) continue;
      const key = `${normSearchText(t.artist.name)}::${normSearchText(stripParenNoise(t.title))}`;
      const art = t.album?.cover_big || t.album?.cover_xl || t.album?.cover_medium || undefined;
      const candidate: ServerSongResult = {
        id: `dz_${t.id}`,
        title: t.title,
        artist: t.artist.name,
        album: t.album?.title,
        artworkUrl: art,
        durationSeconds: Number(t.duration) || 0,
        popularity: pop,
        explicit: Boolean(t.explicit_lyrics),
        matchScore: score,
      };
      const existing = byKey.get(key);
      if (!existing || candidate.matchScore > existing.matchScore) {
        byKey.set(key, candidate);
      }
    }

    const itTracks = (itRes as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        primaryGenreName?: string;
        artworkUrl100?: string;
        trackTimeMillis?: number;
        trackExplicitness?: string;
      }>;
    } | null)?.results || [];

    for (let i = 0; i < itTracks.length; i++) {
      const t = itTracks[i];
      if (!t.trackId || !t.trackName || !t.artistName) continue;
      const key = `${normSearchText(t.artistName)}::${normSearchText(stripParenNoise(t.trackName))}`;
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.genre && t.primaryGenreName) existing.genre = t.primaryGenreName;
        continue;
      }
      // Unverified iTunes position proxy capped strictly at 24/65 pts so real hits always stay above
      const proxyPop = Math.max(60_000, 340_000 - i * 10_000);
      const score = scoreSong(t.trackName, t.artistName, proxyPop, true);
      if (score < 12) continue;
      const art = t.artworkUrl100 ? t.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : undefined;
      byKey.set(key, {
        id: `it_${t.trackId}`,
        title: t.trackName,
        artist: t.artistName,
        album: t.collectionName,
        genre: t.primaryGenreName,
        artworkUrl: art,
        durationSeconds: Math.round((Number(t.trackTimeMillis) || 0) / 1000),
        popularity: proxyPop,
        explicit: t.trackExplicitness === 'explicit',
        matchScore: score,
      });
    }
  }

  const results = Array.from(byKey.values())
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return b.popularity - a.popularity;
    })
    .slice(0, limit);

  setCached(cacheKey, results, 15 * 60 * 1000);
  return results;
}

async function searchItunesAlbums(
  rawQuery: string,
  limit = 50,
  knownArtistFans?: Map<string, number>,
  knownSongPopularity?: Map<string, number>,
): Promise<ServerAlbumResult[]> {
  const parsed = normalizeAlbumQuery(rawQuery);
  const hintKey = `${knownArtistFans?.size || 0}_${knownSongPopularity?.size || 0}`;
  const cacheKey = `itunes_albums_v4:${parsed.full.toLowerCase()}:${limit}:${hintKey}`;
  const cached = getCached<ServerAlbumResult[]>(cacheKey);
  if (cached) return cached;

  const queries = [parsed.full];
  if (parsed.artistPart && parsed.titlePart) {
    queries.push(`${parsed.artistPart} ${parsed.titlePart}`);
    queries.push(parsed.artistPart);
  }

  const responses = await Promise.all(
    queries.map((q) =>
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=${limit}`,
        { signal: AbortSignal.timeout(6000) },
      )
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ),
  );

  const rawItems: Array<Record<string, unknown>> = [];
  for (const resp of responses) {
    const list = (resp as { results?: Array<Record<string, unknown>> } | null)?.results;
    if (Array.isArray(list)) rawItems.push(...list);
  }

  const fullTokens = normSearchText(parsed.full)
    .split(' ')
    .filter((t) => t.length >= 2);
  const titleNorm = normSearchText(parsed.titlePart);
  const artistNorm = normSearchText(parsed.artistPart);

  const bestByKey = new Map<string, ServerAlbumResult>();

  for (const item of rawItems) {
    const collectionId = Number(item.collectionId);
    const collectionName = typeof item.collectionName === 'string' ? item.collectionName : '';
    const artistName = typeof item.artistName === 'string' ? item.artistName : '';
    if (!collectionId || !collectionName || !artistName) continue;

    const trackCount = Number(item.trackCount) || 1;
    const { cleanTitle, releaseType } = classifyItunesRelease(collectionName, trackCount);
    const artRaw = typeof item.artworkUrl100 === 'string' ? item.artworkUrl100 : '';
    const artworkUrl = artRaw ? artRaw.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
    const releaseDate = typeof item.releaseDate === 'string' ? item.releaseDate.slice(0, 10) : undefined;
    const year = releaseDate ? releaseDate.slice(0, 4) : undefined;
    const genre = typeof item.primaryGenreName === 'string' ? item.primaryGenreName : undefined;

    const cNorm = normSearchText(cleanTitle);
    const cBase = normSearchText(stripParenNoise(cleanTitle));
    const aNorm = normSearchText(artistName);
    const combined = `${cNorm} ${aNorm}`;
    const rawLower = `${collectionName} ${artistName}`.toLowerCase();

    let score = 0;

    if (artistNorm) {
      if (aNorm === artistNorm) score += 110;
      else if (hasWholeWord(aNorm, artistNorm) || aNorm.includes(artistNorm)) score += 60;
      else score -= 45;

      if (cNorm === titleNorm || cBase === titleNorm) score += 145;
      else if (cBase.startsWith(titleNorm) || titleNorm.startsWith(cBase)) score += 80;
      else if (hasWholeWord(cNorm, titleNorm)) score += 50;
      else if (cNorm.includes(titleNorm)) score += 20;
    } else {
      if (cNorm === titleNorm) score += 155;
      else if (cBase === titleNorm) score += 130;
      else if (aNorm === titleNorm) score += 120;
      else if (hasWholeWord(cBase, titleNorm) && cBase.split(' ').length <= 3) score += 75;
      else if (cBase.startsWith(titleNorm)) score += 60;
      else if (hasWholeWord(cNorm, titleNorm)) score += 45;
      else if (aNorm.includes(titleNorm)) score += 40;
      else if (cNorm.includes(titleNorm)) score += 15;
    }

    if (fullTokens.length > 0) {
      let matched = 0;
      for (const tok of fullTokens) {
        if (combined.includes(tok)) matched += 1;
      }
      score += Math.round((matched / fullTokens.length) * 55);
      if (matched === fullTokens.length) score += 25;
    }

    // Artist popularity boost from Deezer fan count & popular song rankings (primary weight)
    const knownFans = knownArtistFans?.get(aNorm) || 0;
    if (knownFans > 0) {
      score += Math.min(75, Math.round(Math.log10(knownFans + 1) * 10.5));
    }
    const songPop = knownSongPopularity?.get(aNorm) || 0;
    if (songPop > 0) {
      score += Math.min(95, Math.round((songPop / 1_000_000) * 95));
    }

    if (releaseType === 'album') score += 16;
    else if (releaseType === 'ep') score += 12;

    if (/karaoke|originally performed by|tribute|kidz bop|instrumental version|piano version|lullaby/i.test(rawLower)) {
      score -= 120;
    }
    if (/\(clean edit\)|clean version/i.test(collectionName)) {
      score -= 6;
    }

    const dedupeKey = `${aNorm}::${cNorm}::${releaseType}`;
    const candidate: ServerAlbumResult = {
      collectionId,
      title: cleanTitle,
      artist: artistName,
      artworkUrl,
      genre,
      year,
      releaseDate,
      releaseType,
      trackCount,
      matchScore: score,
    };

    const existing = bestByKey.get(dedupeKey);
    if (
      !existing ||
      candidate.trackCount > existing.trackCount ||
      (candidate.trackCount === existing.trackCount && candidate.matchScore > existing.matchScore)
    ) {
      bestByKey.set(dedupeKey, candidate);
    }
  }

  const results = deduplicateAndGroupReleases(
    Array.from(bestByKey.values()).filter((a) => a.matchScore >= 18),
  ).sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return (b.year || '').localeCompare(a.year || '');
    })
    .slice(0, 48);

  setCached(cacheKey, results, 15 * 60 * 1000);
  return results;
}

// Fast lightweight autocomplete suggestions (no YouTube scrapes or Wikipedia calls)
app.get('/api/search/suggest', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQuery || rawQuery.length < 2) {
    res.json({ query: rawQuery, songs: [], artists: [], albums: [] });
    return;
  }
  const query = rawQuery.slice(0, 120);
  const parsed = normalizeAlbumQuery(query);
  const cacheKey = `suggest_v1:${normSearchText(parsed.full)}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  try {
    const [artists, songs] = await Promise.all([
      searchArtistsInternal(query, 6),
      searchSongsInternal(query, parsed, 10),
    ]);
    const fanMap = new Map<string, number>();
    for (const a of artists) {
      if (a.fans && a.fans > 0) fanMap.set(normSearchText(a.name), a.fans);
    }
    const songPopMap = new Map<string, number>();
    for (const s of songs) {
      if (s.popularity && s.popularity > 0) {
        const key = normSearchText(s.artist);
        songPopMap.set(key, Math.max(songPopMap.get(key) || 0, s.popularity));
      }
    }
    const albums = await searchItunesAlbums(query, 8, fanMap, songPopMap).catch(() => []);
    const payload = {
      query,
      songs: songs.slice(0, 5),
      artists: artists.slice(0, 2),
      albums: albums.slice(0, 2),
    };
    setCached(cacheKey, payload, 5 * 60 * 1000);
    res.json(payload);
  } catch {
    res.json({ query, songs: [], artists: [], albums: [] });
  }
});

app.get('/api/youtube/search', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!rawQuery || rawQuery.length < 2) {
    res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    return;
  }
  const query = rawQuery.slice(0, 120);
  const parsed = normalizeAlbumQuery(query);
  const qNorm = normSearchText(query);

  try {
    const [artists, songs, general, mvSearch] = await Promise.all([
      searchArtistsInternal(query, 14),
      searchSongsInternal(query, parsed, 40),
      searchYouTubeInternal(parsed.full, 18),
      searchYouTubeInternal(`${parsed.full} official music video`, 10),
    ]);

    const fanMap = new Map<string, number>();
    for (const a of artists) {
      if (a.fans && a.fans > 0) fanMap.set(normSearchText(a.name), a.fans);
    }
    const songPopMap = new Map<string, number>();
    for (const s of songs) {
      if (s.popularity && s.popularity > 0) {
        const key = normSearchText(s.artist);
        const prev = songPopMap.get(key) || 0;
        if (s.popularity > prev) songPopMap.set(key, s.popularity);
      }
    }
    const albums = await searchItunesAlbums(query, 50, fanMap, songPopMap);

    // Determine primary search intent: popularity primary, exact-name secondary
    const topArtist = artists[0];
    const topAlbum = albums[0];
    const topSong = songs[0];
    const exactArtist = Boolean(topArtist && normSearchText(topArtist.name) === qNorm);
    const artistIsMajor = Boolean(
      topArtist &&
        ((topArtist.spotifyMonthlyListeners || 0) >= 2_500_000 || (topArtist.fans || 0) >= 120_000),
    );
    const strongExactArtist = Boolean(exactArtist && artistIsMajor);
    const strongExactSong = Boolean(
      topSong &&
        normSearchText(stripParenNoise(topSong.title)) === qNorm &&
        (topSong.popularity || 0) >= 150_000,
    );
    const exactAlbum = Boolean(
      topAlbum &&
        !parsed.artistPart &&
        normSearchText(stripParenNoise(topAlbum.title)) === qNorm &&
        topAlbum.releaseType !== 'single',
    );
    const exactArtistAlbum = Boolean(
      parsed.artistPart && topAlbum && (topAlbum.matchScore || 0) >= 240,
    );

    // Genre / subgenre detection
    const genreMatches = matchGenresForQuery(query, 6);
    const topGenreMatch = genreMatches[0];

    let queryIntent: 'artist' | 'album' | 'song' | 'genre' | 'general' = 'general';
    if (topGenreMatch && topGenreMatch.score >= 100 && !strongExactArtist && !strongExactSong) {
      queryIntent = 'genre';
    } else if (strongExactSong && !strongExactArtist && !parsed.artistPart) {
      // Globally popular exact song (e.g., "Golden" by HUNTR/X) beats obscure exact-name artist (e.g., 8K fans)
      queryIntent = 'song';
    } else if (strongExactArtist && !parsed.artistPart) {
      queryIntent = 'artist';
    } else if (
      topGenreMatch &&
      topGenreMatch.score >= 68 &&
      !parsed.artistPart &&
      !exactArtist &&
      !strongExactSong
    ) {
      queryIntent = 'genre';
    } else if (
      exactArtistAlbum ||
      (exactAlbum && (!topSong || (topAlbum.matchScore || 0) > (topSong.matchScore || 0)))
    ) {
      queryIntent = 'album';
    } else if (topSong && normSearchText(stripParenNoise(topSong.title)) === qNorm) {
      queryIntent = 'song';
    } else if (exactArtist && !parsed.artistPart) {
      queryIntent = 'artist';
    }

    // Build matched genre collection cards (with real album artwork previews)
    const matchedGenres = await Promise.all(
      genreMatches.slice(0, 4).map(async (hit) => {
        const summary = await buildGenreSummary(hit.genre);
        return { ...summary, matchedTerm: hit.matchedTerm };
      }),
    );

    // If user searched a genre/subgenre/mood, enrich results with curated genre artists/albums/songs
    let finalArtists = artists;
    let finalSongs = songs;
    let finalAlbums = albums;

    if (queryIntent === 'genre' && topGenreMatch) {
      const genreDetail = await buildGenreCollectionDetail(topGenreMatch.genre);
      const seenArtistNames = new Set(artists.map((a) => normSearchText(a.name)));
      const mergedArtists = [
        ...genreDetail.artists
          .filter((a) => !seenArtistNames.has(normSearchText(a.name)))
          .map((a, idx) => ({ ...a, matchScore: 95 - idx })),
        ...artists,
      ].slice(0, 14);
      finalArtists = mergedArtists;

      const seenAlbumIds = new Set(albums.map((a) => a.collectionId));
      finalAlbums = [
        ...genreDetail.albums.filter((a) => !seenAlbumIds.has(a.collectionId)),
        ...albums,
      ].slice(0, 40);

      const seenSongKeys = new Set(
        songs.map((s) => `${normSearchText(s.artist)}::${normSearchText(s.title)}`),
      );
      finalSongs = [
        ...genreDetail.tracks
          .filter(
            (s) => !seenSongKeys.has(`${normSearchText(s.artist)}::${normSearchText(s.title)}`),
          )
          .map((s, idx) => ({ ...s, popularity: s.popularity ?? 0, matchScore: 95 - idx })),
        ...songs,
      ].slice(0, 32);
    }

    const seen = new Set<string>();
    const combined: RawYtResult[] = [];
    for (const item of [...general, ...mvSearch]) {
      if (seen.has(item.youtubeId)) continue;
      seen.add(item.youtubeId);
      combined.push(item);
    }

    const scoreYt = (r: RawYtResult, mode: 'audio' | 'video') => {
      const scored = scoreVideoCandidate(r, parsed.artistPart || (exactArtist ? topArtist.name : ''), parsed.titlePart || query, mode);
      const cls = classifyMediaVersion(r.originalTitle, r.channelName, scored.isOfficial);
      return { r, score: scored.score, isOfficial: scored.isOfficial, ...cls };
    };

    const audioResults = combined
      .map((r) => scoreYt(r, 'audio'))
      .filter((x) => x.mediaType === 'audio')
      .sort((a, b) => b.score - a.score)
      .slice(0, 16)
      .map(({ r, score, isOfficial, versionKind, versionLabel }) => ({
        ...r,
        isOfficial,
        matchScore: score,
        versionKind,
        versionLabel,
      }));

    const videoResults = combined
      .map((r) => scoreYt(r, 'video'))
      .filter((x) => x.mediaType === 'video')
      .sort((a, b) => b.score - a.score)
      .slice(0, 16)
      .map(({ r, score, isOfficial, versionKind, versionLabel }) => ({
        ...r,
        isOfficial,
        matchScore: score,
        versionKind,
        versionLabel,
      }));

    const enrichWithArt = <T extends RawYtResult>(list: T[]) =>
      list.map((r) => {
        const hit = finalAlbums.find(
          (a) =>
            normSearchText(r.title).includes(normSearchText(a.title).slice(0, Math.min(8, a.title.length))) &&
            (normSearchText(r.artist).includes(normSearchText(a.artist).slice(0, 5)) ||
              normSearchText(r.originalTitle).includes(normSearchText(a.artist).slice(0, 5))),
        );
        return {
          ...r,
          artworkUrl: hit?.artworkUrl || r.thumbnailUrl,
          album: hit?.title,
          genre: hit?.genre || (queryIntent === 'genre' ? topGenreMatch?.genre.name : undefined),
        };
      });

    // Enrich top matched artist with concise verified Wikipedia summary + origin for search cards
    const enrichedArtists = [...finalArtists];
    if (
      queryIntent !== 'genre' &&
      enrichedArtists.length > 0 &&
      (queryIntent === 'artist' || (enrichedArtists[0].fans || 0) >= 5000)
    ) {
      const top = enrichedArtists[0];
      const wiki = await fetchArtistWikiSummary(top.name);
      const inferredGenre =
        top.genre ||
        finalAlbums.find((a) => normSearchText(a.artist).includes(normSearchText(top.name)) && a.genre)?.genre ||
        finalSongs.find((s) => normSearchText(s.artist).includes(normSearchText(top.name)) && s.genre)?.genre;
      enrichedArtists[0] = {
        ...top,
        genre: inferredGenre,
        origin: wiki.origin || undefined,
        bio: wiki.shortBio || undefined,
        bioSource: wiki.bioSource || undefined,
      };
    }

    res.json({
      query,
      queryIntent,
      matchedGenres,
      artists: enrichedArtists,
      songs: finalSongs,
      albums: finalAlbums,
      results: enrichWithArt(combined.slice(0, 20)),
      audioResults: enrichWithArt(audioResults),
      videoResults: enrichWithArt(videoResults),
    });
  } catch (err) {
    console.error('Search error:', err);
    res.status(502).json({ error: 'Unable to reach search right now.' });
  }
});

// Dedicated Artist Profile Page Endpoint
app.get('/api/artists/:identifier', async (req: Request, res: Response) => {
  const rawId = decodeURIComponent(String(req.params.identifier || '')).trim();
  const queryName = typeof req.query.name === 'string' ? req.query.name.trim() : '';
  if (!rawId && !queryName) {
    res.status(400).json({ error: 'Artist identifier is required.' });
    return;
  }

  const numericDzId = /^\d+$/.test(rawId) ? Number.parseInt(rawId, 10) : 0;
  const cacheKey = `artist_detail_v2:${numericDzId || rawId.toLowerCase()}:${queryName.toLowerCase()}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    let dzArtist: {
      id?: number;
      name?: string;
      nb_fan?: number;
      picture_xl?: string;
      picture_big?: string;
      picture_medium?: string;
    } | null = null;

    if (numericDzId > 0) {
      dzArtist = await fetch(`https://api.deezer.com/artist/${numericDzId}`, {
        signal: AbortSignal.timeout(6000),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    }

    const searchName = queryName || dzArtist?.name || rawId;
    if (!dzArtist?.id) {
      const matches = await searchArtistsInternal(searchName, 5);
      const exact = matches.find((m) => normSearchText(m.name) === normSearchText(searchName)) || matches[0];
      if (exact?.deezerId) {
        dzArtist = await fetch(`https://api.deezer.com/artist/${exact.deezerId}`, {
          signal: AbortSignal.timeout(6000),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
      }
    }

    const artistName = dzArtist?.name || searchName;
    const artistId = dzArtist?.id || undefined;
    const artistNorm = normSearchText(artistName);

    // Fetch authoritative Deezer discography (with record_type), Wikipedia bio+origin, top songs, iTunes playable albums, related artists, and official MVs in parallel
    const [bioData, dzTop, dzRelated, dzAlbumsRaw, itAlbums, ytMvs] = await Promise.all([
      fetchArtistWikiSummary(artistName),
      artistId
        ? fetch(`https://api.deezer.com/artist/${artistId}/top?limit=25`, {
            signal: AbortSignal.timeout(6000),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      artistId
        ? fetch(`https://api.deezer.com/artist/${artistId}/related?limit=12`, {
            signal: AbortSignal.timeout(5500),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      artistId
        ? fetch(`https://api.deezer.com/artist/${artistId}/albums?limit=100`, {
            signal: AbortSignal.timeout(7000),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
      searchItunesAlbums(artistName, 100),
      searchYouTubeInternal(`${artistName} official music video`, 18),
    ]);

    const artistTracksList: ServerSongResult[] = [];
    const seenTrackKeys = new Set<string>();
    const dzTopList = (dzTop as {
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        rank?: number;
        explicit_lyrics?: boolean;
        artist?: { name?: string };
        album?: { title?: string; cover_big?: string; cover_medium?: string };
      }>;
    } | null)?.data || [];

    for (const t of dzTopList) {
      if (!t.id || !t.title) continue;
      const tArtist = t.artist?.name || artistName;
      const k = normSearchText(stripParenNoise(t.title));
      if (seenTrackKeys.has(k)) continue;
      seenTrackKeys.add(k);
      artistTracksList.push({
        id: `dz_${t.id}`,
        title: t.title,
        artist: tArtist,
        album: t.album?.title,
        artworkUrl: t.album?.cover_big || t.album?.cover_medium,
        durationSeconds: Number(t.duration) || 0,
        popularity: Number(t.rank) || 0,
        explicit: Boolean(t.explicit_lyrics),
        matchScore: 100,
      });
    }

    if (artistTracksList.length < 5) {
      const itSongs = await searchSongsInternal(
        artistName,
        { full: artistName, titlePart: '', artistPart: artistName },
        25,
      );
      for (const s of itSongs) {
        if (!normSearchText(s.artist).includes(artistNorm)) continue;
        const k = normSearchText(stripParenNoise(s.title));
        if (seenTrackKeys.has(k)) continue;
        seenTrackKeys.add(k);
        artistTracksList.push(s);
      }
    }

    // Build authoritative Deezer record_type lookup so iTunes editions map accurately
    const dzAlbumList = (
      (dzAlbumsRaw as {
        data?: Array<{
          id?: number;
          title?: string;
          release_date?: string;
          record_type?: string;
          cover_big?: string;
          cover_medium?: string;
        }>;
      } | null)?.data || []
    );

    const dzTypeByBase = new Map<string, string>();
    for (const da of dzAlbumList) {
      if (!da.title || !da.record_type) continue;
      const { base } = canonicalReleaseBase(da.title);
      if (base && !dzTypeByBase.has(base)) {
        dzTypeByBase.set(base, da.record_type);
      }
    }

    // Re-classify iTunes releases using Deezer's authoritative record_type + secondary type detection
    const ownItunesReleases: ServerAlbumResult[] = [];
    const seenItBase = new Set<string>();
    const primaryGenre =
      itAlbums.find((a) => normSearchText(a.artist) === artistNorm && a.genre)?.genre ||
      itAlbums.find((a) => a.genre)?.genre;

    const dzYears = dzAlbumList
      .map((da) => Number((da.release_date || '').slice(0, 4)))
      .filter((y) => Number.isFinite(y) && y >= 1950);
    const earliestDzYear = dzAlbumList.length >= 3 && dzYears.length > 0 ? Math.min(...dzYears) : 0;

    for (const alb of itAlbums) {
      const aNorm = normSearchText(alb.artist);
      if (!aNorm.includes(artistNorm) && aNorm !== artistNorm) continue;

      const { base } = canonicalReleaseBase(alb.title);
      const dzType = dzTypeByBase.get(base);
      const albYear = Number((alb.year || alb.releaseDate || '').slice(0, 4));
      // Filter unrelated artist-name collisions (e.g. a different band sharing the same name years before debut)
      if (!dzType && earliestDzYear > 0 && Number.isFinite(albYear) && albYear > 1950 && albYear < earliestDzYear - 3) {
        continue;
      }
      const { cleanTitle, releaseType } = classifyItunesRelease(
        alb.title,
        alb.trackCount,
        dzType,
        alb.artist,
        artistName,
      );

      seenItBase.add(`${base}::${releaseType}`);
      ownItunesReleases.push({
        ...alb,
        title: cleanTitle,
        releaseType,
      });
    }

    // Add notable Deezer albums/EPs missing from iTunes search so nothing important is lost (e.g. Sweetener, Positions, thank u, next)
    for (const da of dzAlbumList) {
      if (!da.title || !da.id) continue;
      const { base, penalty } = canonicalReleaseBase(da.title);
      if (penalty >= 50) continue; // skip instrumental/commentary/karaoke duplicates
      const { cleanTitle, releaseType } = classifyItunesRelease(
        da.title,
        da.record_type === 'album' ? 10 : da.record_type === 'ep' ? 5 : 1,
        da.record_type,
        artistName,
        artistName,
      );
      if (seenItBase.has(`${base}::${releaseType}`)) continue;
      if (releaseType === 'single') continue; // keep singles clean from iTunes where playable

      // Quick match attempt against iTunes IDs with looser base substring
      const matchedIt = itAlbums.find((a) => {
        const aBase = canonicalReleaseBase(a.title).base;
        return (
          normSearchText(a.artist).includes(artistNorm) &&
          (aBase === base || aBase.startsWith(`${base} `) || base.startsWith(`${aBase} `))
        );
      });

      ownItunesReleases.push({
        collectionId: matchedIt?.collectionId || 0,
        title: cleanTitle,
        artist: artistName,
        artworkUrl: matchedIt?.artworkUrl || da.cover_big || da.cover_medium || '',
        genre: matchedIt?.genre || primaryGenre,
        year: da.release_date ? da.release_date.slice(0, 4) : matchedIt?.year,
        releaseDate: da.release_date || matchedIt?.releaseDate,
        releaseType,
        trackCount: matchedIt?.trackCount || (da.record_type === 'ep' ? 5 : 10),
        matchScore: 90,
      });
      seenItBase.add(`${base}::${releaseType}`);
    }

    // Group alternate editions (Deluxe, Edited, Tenth Anniversary, Instrumental, Commentary) cleanly under originals!
    const groupedRaw = deduplicateAndGroupReleases(ownItunesReleases).sort((a, b) =>
      (b.releaseDate || b.year || '').localeCompare(a.releaseDate || a.year || ''),
    );

    // Resolve any missing iTunes collectionId (so every Deezer-matched album/EP opens its exact playable tracklist)
    const missingIds = groupedRaw.filter((a) => !a.collectionId).slice(0, 12);
    if (missingIds.length > 0) {
      await Promise.all(
        missingIds.map(async (alb) => {
          try {
            const q = `${artistName} ${alb.title}`;
            const r = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=album&limit=5`,
              { signal: AbortSignal.timeout(4500) },
            );
            if (!r.ok) return;
            const j = (await r.json()) as {
              results?: Array<{
                collectionId?: number;
                collectionName?: string;
                artistName?: string;
                trackCount?: number;
                artworkUrl100?: string;
                primaryGenreName?: string;
              }>;
            };
            const targetBase = canonicalReleaseBase(alb.title).base;
            const match = (j.results || []).find((it) => {
              if (!it.collectionId || !it.collectionName || !it.artistName) return false;
              const itArtist = normSearchText(it.artistName);
              if (!itArtist.includes(artistNorm) && !artistNorm.includes(itArtist)) return false;
              const itBase = canonicalReleaseBase(it.collectionName).base;
              return itBase === targetBase || itBase.startsWith(targetBase) || targetBase.startsWith(itBase);
            });
            if (match?.collectionId) {
              alb.collectionId = Number(match.collectionId);
              if (match.trackCount) alb.trackCount = Number(match.trackCount);
              if (match.primaryGenreName && !alb.genre) alb.genre = match.primaryGenreName;
              if (match.artworkUrl100 && !alb.artworkUrl) {
                alb.artworkUrl = match.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.');
              }
            }
          } catch {
            // keep Deezer artwork/metadata fallback
          }
        }),
      );
    }

    const grouped = groupedRaw.filter((a) => a.collectionId > 0 || a.artworkUrl);

    const studioAlbums = grouped.filter((a) => a.releaseType === 'album');
    const eps = grouped.filter((a) => a.releaseType === 'ep');
    const singles = grouped.filter((a) => a.releaseType === 'single');
    const liveAlbums = grouped.filter((a) => a.releaseType === 'live');
    const compilations = grouped.filter((a) => a.releaseType === 'compilation');
    const remixAlbums = grouped.filter((a) => a.releaseType === 'remix');
    const soundtracks = grouped.filter((a) => a.releaseType === 'soundtrack');
    const otherReleases = grouped.filter(
      (a) => a.releaseType === 'feature' || a.releaseType === 'other',
    );
    const singlesAndEps = [...eps, ...singles].sort((a, b) =>
      (b.releaseDate || b.year || '').localeCompare(a.releaseDate || a.year || ''),
    );

    const musicVideos = ytMvs
      .map((r) => {
        const sc = scoreVideoCandidate(r, artistName, '', 'video');
        const cls = classifyMediaVersion(r.originalTitle, r.channelName, sc.isOfficial);
        return { r, score: sc.score, isOfficial: sc.isOfficial, ...cls };
      })
      .filter((x) => {
        const combined = normSearchText(`${x.r.originalTitle} ${x.r.channelName}`);
        return (
          combined.includes(artistNorm) &&
          (x.mediaType === 'video' ||
            x.versionKind === 'official-video' ||
            x.versionKind === 'visualizer')
        );
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 14)
      .map(({ r, score, isOfficial, versionKind, versionLabel }) => ({
        ...r,
        isOfficial,
        matchScore: score,
        versionKind,
        versionLabel,
      }));

    const [listenersMap, billboardTopSong] = await Promise.all([
      fetchSpotifyMonthlyListenersMap(),
      lookupBillboardArtistMovement(artistName),
    ]);

    const relatedArtists: ServerArtistResult[] = (
      (dzRelated as {
        data?: Array<{
          id?: number;
          name?: string;
          nb_fan?: number;
          picture_big?: string;
          picture_medium?: string;
        }>;
      } | null)?.data || []
    )
      .filter((a) => a.id && a.name && normSearchText(a.name) !== artistNorm)
      .slice(0, 12)
      .map((a) => {
        const relMetrics = lookupArtistMetricsFromMap(a.name!, listenersMap);
        return {
          id: `dz_${a.id}`,
          deezerId: a.id,
          name: a.name!,
          imageUrl: a.picture_big || a.picture_medium,
          fans: Number(a.nb_fan) || 0,
          spotifyMonthlyListeners: relMetrics?.spotifyMonthlyListeners ?? null,
          dailyListenerChange: relMetrics?.dailyListenerChange ?? null,
          trend: relMetrics?.trend ?? null,
          matchScore: 100,
        };
      });

    const kworbMetrics = lookupArtistMetricsFromMap(artistName, listenersMap);
    const metricsPayload = {
      spotifyMonthlyListeners: kworbMetrics?.spotifyMonthlyListeners ?? null,
      dailyListenerChange: kworbMetrics?.dailyListenerChange ?? null,
      trend: kworbMetrics?.trend ?? null,
      globalRank: kworbMetrics?.globalRank ?? null,
      peakRank: kworbMetrics?.peakRank ?? null,
      peakListeners: kworbMetrics?.peakListeners ?? null,
      source: kworbMetrics ? 'Spotify (via Kworb)' : null,
      billboardTopSong,
    };

    const payload = {
      id: artistId ? `dz_${artistId}` : `it_${artistNorm.replace(/\s+/g, '_')}`,
      deezerId: artistId,
      name: artistName,
      imageUrl:
        dzArtist?.picture_xl ||
        dzArtist?.picture_big ||
        dzArtist?.picture_medium ||
        studioAlbums[0]?.artworkUrl ||
        singlesAndEps[0]?.artworkUrl,
      fans: Number(dzArtist?.nb_fan) || 0,
      spotifyMonthlyListeners: metricsPayload.spotifyMonthlyListeners,
      dailyListenerChange: metricsPayload.dailyListenerChange,
      trend: metricsPayload.trend,
      metrics: metricsPayload,
      genre: primaryGenre,
      origin: bioData.origin,
      bio: bioData.bio,
      bioSource: bioData.bioSource,
      popularSongs: artistTracksList,
      albums: studioAlbums,
      eps,
      singles,
      liveAlbums,
      compilations,
      remixAlbums,
      soundtracks,
      otherReleases,
      singlesAndEps,
      musicVideos,
      relatedArtists,
    };

    setCached(cacheKey, payload, 30 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error('Artist profile error:', err);
    res.status(502).json({ error: 'Unable to load artist page right now.' });
  }
});

// Dedicated full album detail + exact ordered tracklist via iTunes Lookup API
app.get('/api/albums/:collectionId', async (req: Request, res: Response) => {
  const collectionId = Number.parseInt(String(req.params.collectionId || ''), 10);
  if (!Number.isFinite(collectionId) || collectionId <= 0) {
    res.status(400).json({ error: 'Invalid album ID.' });
    return;
  }

  const cacheKey = `album_detail:${collectionId}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const r = await fetch(
      `https://itunes.apple.com/lookup?id=${collectionId}&entity=song`,
      { signal: AbortSignal.timeout(7000) },
    );
    if (!r.ok) {
      res.status(502).json({ error: 'Could not load album details.' });
      return;
    }
    const json = (await r.json()) as { results?: Array<Record<string, unknown>> };
    const list = json.results || [];
    const col = list.find((item) => item.wrapperType === 'collection');
    if (!col) {
      res.status(404).json({ error: 'Album not found.' });
      return;
    }

    const rawName = typeof col.collectionName === 'string' ? col.collectionName : 'Untitled Album';
    const trackCount = Number(col.trackCount) || 0;
    const { cleanTitle, releaseType } = classifyItunesRelease(rawName, trackCount);
    const artworkRaw = typeof col.artworkUrl100 === 'string' ? col.artworkUrl100 : '';
    const artworkUrl = artworkRaw ? artworkRaw.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
    const releaseDate = typeof col.releaseDate === 'string' ? col.releaseDate.slice(0, 10) : undefined;
    const genre = typeof col.primaryGenreName === 'string' ? col.primaryGenreName : undefined;
    const artist = typeof col.artistName === 'string' ? col.artistName : 'Unknown Artist';

    const tracks = list
      .filter((item) => item.wrapperType === 'track' && typeof item.trackName === 'string')
      .map((t, i) => ({
        trackNumber: Number(t.trackNumber) || i + 1,
        title: String(t.trackName),
        artist: typeof t.artistName === 'string' ? t.artistName : artist,
        durationSeconds: Math.round((Number(t.trackTimeMillis) || 0) / 1000),
        collectionId,
        albumTitle: cleanTitle,
        artworkUrl,
        genre: typeof t.primaryGenreName === 'string' ? t.primaryGenreName : genre,
      }))
      .sort((a, b) => a.trackNumber - b.trackNumber);

    const payload = {
      collectionId,
      title: cleanTitle,
      artist,
      artworkUrl,
      genre,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      releaseDate,
      releaseType,
      trackCount: tracks.length || trackCount,
      copyright: typeof col.copyright === 'string' ? col.copyright : undefined,
      tracks,
    };

    setCached(cacheKey, payload, 60 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error('Album detail error:', err);
    res.status(502).json({ error: 'Unable to load album details right now.' });
  }
});

// Cohesive related songs for any album page (6-10 playable tracks, deduplicated)
app.get('/api/albums/:collectionId/recommendations', async (req: Request, res: Response) => {
  const collectionId = Number.parseInt(String(req.params.collectionId || ''), 10);
  if (!Number.isFinite(collectionId) || collectionId <= 0) {
    res.status(400).json({ error: 'Invalid album ID.' });
    return;
  }

  const cacheKey = `album_recs_v1:${collectionId}`;
  const cached = getCached<{ tracks: Array<Record<string, unknown>>; genre?: string }>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    let albumArtist = '';
    let albumGenre = '';
    let albumTrackTitles = new Set<string>();

    const detail = getCached<{
      artist?: string;
      genre?: string;
      tracks?: Array<{ title: string }>;
    }>(`album_detail:${collectionId}`);

    if (detail?.artist) {
      albumArtist = detail.artist;
      albumGenre = detail.genre || '';
      albumTrackTitles = new Set((detail.tracks || []).map((t) => normSearchText(stripParenNoise(t.title))));
    } else {
      const r = await fetch(`https://itunes.apple.com/lookup?id=${collectionId}&entity=song`, {
        signal: AbortSignal.timeout(6000),
      });
      if (r.ok) {
        const j = (await r.json()) as { results?: Array<Record<string, unknown>> };
        const col = (j.results || []).find((x) => x.wrapperType === 'collection');
        albumArtist = typeof col?.artistName === 'string' ? col.artistName : '';
        albumGenre = typeof col?.primaryGenreName === 'string' ? col.primaryGenreName : '';
        albumTrackTitles = new Set(
          (j.results || [])
            .filter((x) => x.wrapperType === 'track' && typeof x.trackName === 'string')
            .map((x) => normSearchText(stripParenNoise(String(x.trackName)))),
        );
      }
    }

    if (!albumArtist) {
      res.json({ tracks: [], genre: albumGenre || undefined });
      return;
    }

    const matchedGenreDef = resolveGenreFromMetadata(albumGenre, albumArtist) || findGenreById('pop')!;
    const out: Array<Record<string, unknown>> = [];
    const seenKeys = new Set<string>();
    const usedArtists = new Set<string>();
    const albumArtistNorm = normSearchText(albumArtist);

    const pushDz = (t: {
      id?: number;
      title?: string;
      duration?: number;
      artist?: { name?: string };
      album?: { title?: string; cover_big?: string; cover_medium?: string };
    }, reason: string, allowSameArtist = false) => {
      if (!t.title || !t.artist?.name) return;
      if (isNoisyRemixOrEdit(t.title)) return;
      const tNorm = normSearchText(stripParenNoise(t.title));
      const aNorm = normSearchText(t.artist.name);
      if (aNorm === albumArtistNorm && albumTrackTitles.has(tNorm)) return;
      if (!allowSameArtist && aNorm === albumArtistNorm) return;
      if (usedArtists.has(aNorm)) return;
      const key = `${aNorm}::${tNorm}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      usedArtists.add(aNorm);
      out.push({
        id: `albrec_dz_${t.id || key}`,
        title: t.title,
        artist: t.artist.name,
        album: t.album?.title,
        genre: albumGenre || matchedGenreDef.name,
        artworkUrl: t.album?.cover_big || t.album?.cover_medium,
        durationSeconds: Number(t.duration) || 0,
        reason,
      });
    };

    // 1. Artist radio & related artists via Deezer
    const sr = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(albumArtist)}&limit=1`,
      { signal: AbortSignal.timeout(4500) },
    ).catch(() => null);
    const dzArtistId = sr && sr.ok
      ? ((await sr.json()) as { data?: Array<{ id?: number }> }).data?.[0]?.id
      : undefined;

    if (dzArtistId) {
      const [radioRes, relRes] = await Promise.allSettled([
        fetch(`https://api.deezer.com/artist/${dzArtistId}/radio?limit=25`, {
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`https://api.deezer.com/artist/${dzArtistId}/related?limit=8`, {
          signal: AbortSignal.timeout(4500),
        }),
      ]);

      if (relRes.status === 'fulfilled' && relRes.value.ok) {
        const rels = ((await relRes.value.json()) as { data?: Array<{ id?: number; name?: string }> }).data || [];
        await Promise.allSettled(
          rels.slice(0, 5).map(async (rel) => {
            if (!rel.id) return;
            const tr = await fetch(`https://api.deezer.com/artist/${rel.id}/top?limit=3`, {
              signal: AbortSignal.timeout(4000),
            });
            if (!tr.ok) return;
            const tj = (await tr.json()) as { data?: Array<{ id?: number; title?: string; duration?: number; artist?: { name?: string }; album?: { title?: string; cover_big?: string; cover_medium?: string } }> };
            for (const tk of tj.data || []) pushDz(tk, `Similar to ${albumArtist}`);
          }),
        );
      }

      if (radioRes.status === 'fulfilled' && radioRes.value.ok) {
        const rad = ((await radioRes.value.json()) as { data?: Array<{ id?: number; title?: string; duration?: number; artist?: { name?: string }; album?: { title?: string; cover_big?: string; cover_medium?: string } }> }).data || [];
        for (const tk of rad) {
          if (out.length >= 10) break;
          pushDz(tk, `From ${albumArtist} radio`);
        }
      }
    }

    // 2. Fallback to same-genre mainstream artists/chart if Deezer returned < 8
    if (out.length < 8) {
      const chartId = matchedGenreDef.deezerGenreId || 132;
      const cr = await fetch(`https://api.deezer.com/chart/${chartId}/tracks?limit=25`, {
        signal: AbortSignal.timeout(4500),
      }).catch(() => null);
      if (cr && cr.ok) {
        const cj = (await cr.json()) as { data?: Array<{ id?: number; title?: string; duration?: number; artist?: { name?: string }; album?: { title?: string; cover_big?: string; cover_medium?: string } }> };
        for (const tk of cj.data || []) {
          if (out.length >= 8) break;
          pushDz(tk, `Popular in ${matchedGenreDef.name}`);
        }
      }
    }

    const payload = { tracks: out.slice(0, 8), genre: albumGenre || matchedGenreDef.name };
    setCached(cacheKey, payload, 30 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error('Album recommendations error:', err);
    res.status(502).json({ error: 'Unable to load related songs right now.' });
  }
});

// ---------------------------------------------------------------------------
// Dedicated Genre Collections API (album-style discovery across 19 genres)
// ---------------------------------------------------------------------------
interface GenreSummaryPayload {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  subgenres: string[];
  moods: string[];
  coverUrls: string[];
  albumCount: number;
}

const genreSummaryCache = new Map<string, { value: GenreSummaryPayload; exp: number }>();
const genreDetailCache = new Map<string, { value: Record<string, unknown>; exp: number }>();

async function fetchArtistTopAlbum(artistName: string, genreName: string): Promise<ServerAlbumResult | null> {
  const hits = await searchItunesAlbums(artistName, 8).catch(() => []);
  const firstWord = artistName.toLowerCase().split(/\s+/)[0] || '';
  const match =
    hits.find((h) => h.artworkUrl && h.releaseType === 'album' && firstWord && h.artist.toLowerCase().includes(firstWord)) ||
    hits.find((h) => h.artworkUrl && h.releaseType !== 'single' && firstWord && h.artist.toLowerCase().includes(firstWord)) ||
    hits.find((h) => h.artworkUrl && h.releaseType === 'album');
  if (!match) return null;
  return { ...match, genre: match.genre || genreName };
}

async function buildGenreSummary(genre: GenreDefinition): Promise<GenreSummaryPayload> {
  const cached = genreSummaryCache.get(genre.id);
  if (cached && cached.exp > Date.now()) return cached.value;

  const sampleArtists = genre.mainstreamArtists.slice(0, 4);
  const albumResults = await Promise.allSettled(
    sampleArtists.map((a) => fetchArtistTopAlbum(a, genre.name)),
  );
  const covers: string[] = [];
  for (const res of albumResults) {
    if (res.status === 'fulfilled' && res.value?.artworkUrl) {
      if (!covers.includes(res.value.artworkUrl)) covers.push(res.value.artworkUrl);
    }
  }

  const value: GenreSummaryPayload = {
    id: genre.id,
    name: genre.name,
    tagline: genre.tagline,
    description: genre.description,
    accentColor: genre.accentColor,
    subgenres: genre.subgenres,
    moods: genre.moods,
    coverUrls: covers.slice(0, 4),
    albumCount: genre.mainstreamArtists.length + genre.nicheArtists.length,
  };
  genreSummaryCache.set(genre.id, { value, exp: Date.now() + 30 * 60 * 1000 });
  return value;
}

async function buildGenreCollectionDetail(genre: GenreDefinition): Promise<{
  id: string;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  subgenres: string[];
  moods: string[];
  coverUrls: string[];
  albumCount: number;
  relatedGenres: GenreSummaryPayload[];
  albums: ServerAlbumResult[];
  nicheAlbums: ServerAlbumResult[];
  tracks: Array<{
    id: string;
    title: string;
    artist: string;
    album?: string;
    genre: string;
    artworkUrl?: string;
    durationSeconds: number;
    popularity?: number;
  }>;
  artists: Array<{
    id: string;
    deezerId?: number;
    name: string;
    imageUrl?: string;
    fans?: number;
    spotifyMonthlyListeners?: number | null;
    dailyListenerChange?: number | null;
    trend?: 'up' | 'down' | 'steady' | null;
    genre: string;
  }>;
}> {
  const cached = genreDetailCache.get(genre.id);
  if (cached && cached.exp > Date.now()) {
    return cached.value as Awaited<ReturnType<typeof buildGenreCollectionDetail>>;
  }

  const [listenersMap, mainAlbumsRes, nicheAlbumsRes, artistCardsRes] = await Promise.all([
    fetchSpotifyMonthlyListenersMap(),
    Promise.allSettled(genre.mainstreamArtists.slice(0, 10).map((a) => fetchArtistTopAlbum(a, genre.name))),
    Promise.allSettled(genre.nicheArtists.slice(0, 8).map((a) => fetchArtistTopAlbum(a, genre.name))),
    Promise.allSettled(
      [...genre.mainstreamArtists.slice(0, 6), ...genre.nicheArtists.slice(0, 4)].map(async (name) => {
        const sr = await fetch(
          `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`,
          { signal: AbortSignal.timeout(4500) },
        );
        if (!sr.ok) return null;
        const j = (await sr.json()) as {
          data?: Array<{ id: number; name: string; picture_big?: string; picture_medium?: string; nb_fan?: number }>;
        };
        const targetNorm = normSearchText(name);
        // Require exact normalized name match so e.g. "DEAN" never pulls "Olivia Dean" into K-Pop
        const exactMatch = (j.data || []).find((cand) => normSearchText(cand.name || '') === targetNorm);
        const a = exactMatch ?? (j.data || []).find((cand) => normSearchText(cand.name || '').startsWith(targetNorm) && targetNorm.length >= 4);
        if (!a?.id) return null;
        return {
          id: `dz_${a.id}`,
          deezerId: a.id,
          name: a.name || name,
          imageUrl: a.picture_big || a.picture_medium,
          fans: a.nb_fan,
          genre: genre.name,
        };
      }),
    ),
  ]);

  const seenAlbIds = new Set<number>();
  const albums: ServerAlbumResult[] = [];
  for (const r of mainAlbumsRes) {
    if (r.status === 'fulfilled' && r.value && !seenAlbIds.has(r.value.collectionId)) {
      seenAlbIds.add(r.value.collectionId);
      albums.push(r.value);
    }
  }

  const nicheAlbums: ServerAlbumResult[] = [];
  for (const r of nicheAlbumsRes) {
    if (r.status === 'fulfilled' && r.value && !seenAlbIds.has(r.value.collectionId)) {
      seenAlbIds.add(r.value.collectionId);
      nicheAlbums.push(r.value);
    }
  }

  const artists: Array<{
    id: string;
    deezerId?: number;
    name: string;
    imageUrl?: string;
    fans?: number;
    spotifyMonthlyListeners?: number | null;
    dailyListenerChange?: number | null;
    trend?: 'up' | 'down' | 'steady' | null;
    genre: string;
  }> = [];
  const seenArtists = new Set<string>();
  for (const r of artistCardsRes) {
    if (r.status === 'fulfilled' && r.value && !seenArtists.has(r.value.name.toLowerCase())) {
      seenArtists.add(r.value.name.toLowerCase());
      const m = lookupArtistMetricsFromMap(r.value.name, listenersMap);
      artists.push({
        ...r.value,
        spotifyMonthlyListeners: m?.spotifyMonthlyListeners ?? null,
        dailyListenerChange: m?.dailyListenerChange ?? null,
        trend: m?.trend ?? null,
      });
    }
  }

  // Pull signature playable tracks from featured genre artists via Deezer top tracks
  const trackPool: Array<{
    id: string;
    title: string;
    artist: string;
    album?: string;
    genre: string;
    artworkUrl?: string;
    durationSeconds: number;
    popularity?: number;
  }> = [];
  const seenTracks = new Set<string>();
  await Promise.allSettled(
    artists.slice(0, 8).map(async (art) => {
      if (!art.deezerId) return;
      const tr = await fetch(`https://api.deezer.com/artist/${art.deezerId}/top?limit=3`, {
        signal: AbortSignal.timeout(4500),
      });
      if (!tr.ok) return;
      const tj = (await tr.json()) as {
        data?: Array<{
          id: number;
          title: string;
          duration?: number;
          rank?: number;
          artist?: { name?: string };
          album?: { title?: string; cover_big?: string; cover_medium?: string };
        }>;
      };
      for (const t of tj.data || []) {
        const key = `${(t.artist?.name || art.name).toLowerCase()}::${t.title.toLowerCase()}`;
        if (seenTracks.has(key)) continue;
        seenTracks.add(key);
        trackPool.push({
          id: `dz_trk_${t.id}`,
          title: t.title,
          artist: t.artist?.name || art.name,
          album: t.album?.title,
          genre: genre.name,
          artworkUrl: t.album?.cover_big || t.album?.cover_medium,
          durationSeconds: t.duration || 0,
          popularity: t.rank || 0,
        });
      }
    }),
  );

  // Interleave tracks across artists for rich variety
  const sortedTracks = trackPool.sort((a, b) => (b.popularity || 0) - (a.popularity || 0)).slice(0, 24);
  const coverUrls = [...albums, ...nicheAlbums]
    .map((a) => a.artworkUrl)
    .filter((u): u is string => Boolean(u))
    .slice(0, 4);

  const relatedDefs = genre.relatedGenreIds
    .map((id) => findGenreById(id))
    .filter((g): g is GenreDefinition => Boolean(g));
  const relatedGenres = await Promise.all(relatedDefs.slice(0, 4).map((g) => buildGenreSummary(g)));

  const detail = {
    id: genre.id,
    name: genre.name,
    tagline: genre.tagline,
    description: genre.description,
    accentColor: genre.accentColor,
    subgenres: genre.subgenres,
    moods: genre.moods,
    coverUrls,
    albumCount: albums.length + nicheAlbums.length,
    relatedGenres,
    albums,
    nicheAlbums,
    tracks: sortedTracks,
    artists,
  };

  genreDetailCache.set(genre.id, { value: detail, exp: Date.now() + 25 * 60 * 1000 });
  return detail;
}

app.get('/api/genres', async (_req: Request, res: Response) => {
  try {
    const quick = _req.query.quick === '1';
    if (quick) {
      res.json({
        genres: GENRE_CATALOG.map((g) => {
          const cached = genreSummaryCache.get(g.id);
          return (
            cached?.value ?? {
              id: g.id,
              name: g.name,
              tagline: g.tagline,
              description: g.description,
              accentColor: g.accentColor,
              subgenres: g.subgenres,
              moods: g.moods,
              coverUrls: [],
              albumCount: g.mainstreamArtists.length + g.nicheArtists.length,
            }
          );
        }),
      });
      return;
    }

    // Batch in groups of 5 to keep upstream lookups respectful and fast
    const summaries: GenreSummaryPayload[] = [];
    for (let i = 0; i < GENRE_CATALOG.length; i += 5) {
      const slice = GENRE_CATALOG.slice(i, i + 5);
      const settled = await Promise.allSettled(slice.map((g) => buildGenreSummary(g)));
      for (let j = 0; j < settled.length; j++) {
        const s = settled[j];
        if (s.status === 'fulfilled') {
          summaries.push(s.value);
        } else {
          const g = slice[j];
          summaries.push({
            id: g.id,
            name: g.name,
            tagline: g.tagline,
            description: g.description,
            accentColor: g.accentColor,
            subgenres: g.subgenres,
            moods: g.moods,
            coverUrls: [],
            albumCount: g.mainstreamArtists.length + g.nicheArtists.length,
          });
        }
      }
    }
    res.json({ genres: summaries });
  } catch (err) {
    console.error('Genres list error:', err);
    res.status(502).json({ error: 'Unable to load genre collections right now.' });
  }
});

app.get('/api/genres/:genreId', async (req: Request, res: Response) => {
  const genreId = decodeURIComponent(String(req.params.genreId || '')).trim().toLowerCase();
  const def = findGenreById(genreId) || matchGenresForQuery(genreId, 1)[0]?.genre;
  if (!def) {
    res.status(404).json({ error: 'Genre collection not found.' });
    return;
  }
  try {
    const detail = await buildGenreCollectionDetail(def);
    res.json(detail);
  } catch (err) {
    console.error('Genre detail error:', err);
    res.status(502).json({ error: 'Unable to load genre collection right now.' });
  }
});

// Personalized Home Album Discovery Shelves (scales from popular mainstream hits -> niche discoveries as listening grows)
app.post('/api/albums/home', async (req: Request, res: Response) => {
  const seedArtists: string[] = Array.isArray(req.body?.artists)
    ? req.body.artists.filter((a: unknown): a is string => typeof a === 'string' && a.trim().length >= 2).slice(0, 6)
    : [];
  const seedGenres: string[] = Array.isArray(req.body?.genres)
    ? req.body.genres.filter((g: unknown): g is string => typeof g === 'string' && g.trim().length >= 2).slice(0, 4)
    : [];
  const totalPlays = Number.isFinite(Number(req.body?.totalPlays))
    ? Math.max(0, Math.floor(Number(req.body.totalPlays)))
    : seedArtists.length * 2;
  const maturity: 'new' | 'growing' | 'established' =
    totalPlays >= 20 ? 'established' : totalPlays >= 6 ? 'growing' : 'new';

  try {
    interface AlbumShelf {
      id: string;
      title: string;
      subtitle: string;
      albums: ServerAlbumResult[];
    }

    const shelves: AlbumShelf[] = [];
    const globalSeen = new Set<number>();
    const takeUnique = (list: ServerAlbumResult[], max: number, allowSingles = false): ServerAlbumResult[] => {
      const picked: ServerAlbumResult[] = [];
      for (const a of list) {
        if (!a.artworkUrl || globalSeen.has(a.collectionId)) continue;
        if (!allowSingles && a.releaseType === 'single') continue;
        globalSeen.add(a.collectionId);
        picked.push(a);
        if (picked.length >= max) break;
      }
      return picked;
    };

    // Fetch Apple Music RSS popular albums first (always anchored to widely recognized music for new listeners)
    const fetchPopularRss = async (): Promise<ServerAlbumResult[]> => {
      try {
        const appleRes = await fetch(
          'https://rss.marketingtools.apple.com/api/v2/us/music/most-played/25/albums.json',
          { signal: AbortSignal.timeout(6000) },
        );
        if (!appleRes.ok) return [];
        const aj = (await appleRes.json()) as {
          feed?: {
            results?: Array<{
              id?: string;
              name?: string;
              artistName?: string;
              artworkUrl100?: string;
              releaseDate?: string;
              genres?: Array<{ name?: string }>;
            }>;
          };
        };
        return (aj.feed?.results || [])
          .filter((it) => it.id && it.name && it.artistName)
          .map((it) => {
            const { cleanTitle, releaseType } = classifyItunesRelease(it.name || '', 10);
            const art = it.artworkUrl100 ? it.artworkUrl100.replace(/\/\d+x\d+bb\./, '/600x600bb.') : '';
            return {
              collectionId: Number.parseInt(it.id || '0', 10),
              title: cleanTitle,
              artist: it.artistName || '',
              artworkUrl: art,
              genre: it.genres?.[0]?.name,
              releaseDate: it.releaseDate,
              year: it.releaseDate ? it.releaseDate.slice(0, 4) : undefined,
              releaseType: releaseType === 'single' ? 'album' : releaseType,
              trackCount: 0,
              matchScore: 100,
            };
          })
          .filter((it) => it.collectionId > 0);
      } catch {
        return [];
      }
    };

    // 0. For brand-new listeners with no listening profile yet, LEAD with popular & widely recognized releases!
    const popularItems = await fetchPopularRss();
    if (maturity === 'new') {
      const pickedTop = takeUnique(popularItems, 12, false);
      if (pickedTop.length > 0) {
        shelves.push({
          id: 'new-and-popular',
          title: 'Popular & widely loved',
          subtitle: 'Start with standout releases listeners are playing right now.',
          albums: pickedTop,
        });
      }
    }

    // 1. Personalized shelves when listening preferences exist
    if (seedArtists.length > 0) {
      const perArtist = await Promise.all(
        seedArtists.slice(0, 4).map(async (artist) => {
          const list = await searchItunesAlbums(artist, 15).catch(() => []);
          const aLower = artist.toLowerCase();
          return list
            .filter((alb) => alb.artist.toLowerCase().includes(aLower) && alb.releaseType !== 'single')
            .sort((a, b) => (b.year || '').localeCompare(a.year || ''))
            .slice(0, 4);
        }),
      );
      const flat = takeUnique(perArtist.flat(), 12, false);
      if (flat.length > 0) {
        shelves.push({
          id: 'your-artists',
          title: 'From artists you play',
          subtitle: `Albums and EPs connected to ${seedArtists.slice(0, 3).join(', ')}.`,
          albums: flat,
        });
      }

      // 2. Related-artist albums (gently nudges toward adjacent discovery)
      const relatedNames = new Set<string>();
      await Promise.all(
        seedArtists.slice(0, 3).map(async (seedArtist) => {
          try {
            const sr = await fetch(
              `https://api.deezer.com/search/artist?q=${encodeURIComponent(seedArtist)}&limit=1`,
              { signal: AbortSignal.timeout(4500) },
            );
            if (!sr.ok) return;
            const sj = (await sr.json()) as { data?: Array<{ id: number }> };
            const id = sj.data?.[0]?.id;
            if (!id) return;
            const rr = await fetch(
              `https://api.deezer.com/artist/${id}/related?limit=6`,
              { signal: AbortSignal.timeout(4500) },
            );
            if (!rr.ok) return;
            const rj = (await rr.json()) as { data?: Array<{ name?: string }> };
            for (const rel of rj.data || []) {
              if (rel.name && !seedArtists.some((s) => s.toLowerCase() === rel.name!.toLowerCase())) {
                relatedNames.add(rel.name);
              }
            }
          } catch {
            // ignore individual lookup error
          }
        }),
      );

      const relArr = Array.from(relatedNames).slice(0, 8);
      if (relArr.length > 0) {
        const relAlbums = await Promise.all(
          relArr.map(async (name) => fetchArtistTopAlbum(name, '')),
        );
        const pickedRel = takeUnique(
          relAlbums.filter((x): x is ServerAlbumResult => Boolean(x)),
          12,
          false,
        );
        if (pickedRel.length > 0) {
          shelves.push({
            id: 'related-albums',
            title: 'Inspired by your listening',
            subtitle: 'Adjacent artists and full albums shaped by what you replay.',
            albums: pickedRel,
          });
        }
      }
    }

    // Add Popular shelf after personalized shelves for growing/established listeners
    if (maturity !== 'new') {
      const pickedTop = takeUnique(popularItems, 12, false);
      if (pickedTop.length > 0) {
        shelves.push({
          id: 'new-and-popular',
          title: 'New & popular releases',
          subtitle: 'Most played full releases right now.',
          albums: pickedTop,
        });
      }
    }

    // 3. Resolve featured Genre Collections (diverse rotation; favors user's genres first!)
    const matchedGenreDefs: GenreDefinition[] = [];
    for (const sg of seedGenres) {
      const hit = resolveGenreFromMetadata(sg);
      if (hit && !matchedGenreDefs.some((g) => g.id === hit.id)) {
        matchedGenreDefs.push(hit);
      }
    }
    const featuredGenrePool = [
      'k-pop',
      'rap-hip-hop',
      'pop',
      'r-and-b',
      'electronic',
      'jazz',
      'rock',
      'indie',
      'classical',
      'alternative',
      'metal',
      'country',
      'latin',
      'soul',
      'soundtracks',
    ]
      .map((id) => findGenreById(id))
      .filter((g): g is GenreDefinition => Boolean(g));

    const orderedGenres = [
      ...matchedGenreDefs,
      ...featuredGenrePool.filter((g) => !matchedGenreDefs.some((m) => m.id === g.id)),
    ];

    const genreCards = await Promise.all(
      orderedGenres.slice(0, 8).map((g) => buildGenreSummary(g)),
    );

    // 4. Dedicated Genre-adapted Album Shelf + Niche Discovery Shelf (as listening matures!)
    const spotlightGenre = orderedGenres[0];
    if (spotlightGenre) {
      const useNiche = maturity !== 'new';
      const sourceArtists =
        maturity === 'established'
          ? [...spotlightGenre.nicheArtists.slice(0, 5), ...spotlightGenre.mainstreamArtists.slice(0, 2)]
          : maturity === 'growing'
            ? [...spotlightGenre.mainstreamArtists.slice(0, 4), ...spotlightGenre.nicheArtists.slice(0, 3)]
            : spotlightGenre.mainstreamArtists.slice(0, 6);

      const fetched = await Promise.all(
        sourceArtists.map((a) => fetchArtistTopAlbum(a, spotlightGenre.name)),
      );
      const pickedSpotlight = takeUnique(
        fetched.filter((x): x is ServerAlbumResult => Boolean(x)),
        12,
        false,
      );
      if (pickedSpotlight.length > 0) {
        shelves.push({
          id: `genre_spot_${spotlightGenre.id}`,
          title: useNiche
            ? `Deeper cuts · ${spotlightGenre.name}`
            : `${spotlightGenre.name} essentials`,
          subtitle: useNiche
            ? `Lesser-known standouts and left-field records adapting to your ${spotlightGenre.name} taste.`
            : spotlightGenre.tagline,
          albums: pickedSpotlight,
        });
      }
    }

    // Add a second contrasting genre shelf to encourage serendipitous discovery
    const contrastGenre = orderedGenres.find((g) => g.id !== spotlightGenre?.id);
    if (contrastGenre) {
      const artists =
        maturity === 'established'
          ? contrastGenre.nicheArtists.slice(0, 6)
          : contrastGenre.mainstreamArtists.slice(0, 6);
      const fetched = await Promise.all(
        artists.map((a) => fetchArtistTopAlbum(a, contrastGenre.name)),
      );
      const pickedContrast = takeUnique(
        fetched.filter((x): x is ServerAlbumResult => Boolean(x)),
        10,
        false,
      );
      if (pickedContrast.length > 0) {
        shelves.push({
          id: `genre_contrast_${contrastGenre.id}`,
          title: `${contrastGenre.name} collection`,
          subtitle: contrastGenre.tagline,
          albums: pickedContrast,
        });
      }
    }

    res.json({
      personalized: seedArtists.length > 0 || seedGenres.length > 0,
      maturity,
      seedArtists,
      featuredGenres: genreCards,
      shelves,
    });
  } catch (err) {
    console.error('Home albums error:', err);
    res.status(502).json({ error: 'Unable to load album discovery right now.' });
  }
});

// Resolve paired Audio + Music Video IDs for a given song (artist + title)
function normalizeMatchText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘‛`´]/g, '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMatchWithParens(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘‛`´]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactAlphaNum(s: string): string {
  return normalizeMatchWithParens(s).replace(/\s+/g, '');
}

const MATCH_STOP_WORDS = new Set(['the', 'and', 'feat', 'ft', 'official', 'music', 'video', 'audio', 'mv']);

function meaningfulTokens(s: string): string[] {
  const tokens = normalizeMatchText(s)
    .split(' ')
    .filter((t) => t.length >= 2 && !MATCH_STOP_WORDS.has(t));
  if (tokens.length > 0) return tokens;
  // Fallback for ultra-short titles like "I" or "Go"
  return normalizeMatchText(s).split(' ').filter(Boolean);
}

function tokenOverlapRatio(needle: string, haystack: string): number {
  const nTokens = meaningfulTokens(needle);
  if (nTokens.length === 0) return 0;
  const hNorm = normalizeMatchWithParens(haystack);
  const hTokens = new Set(hNorm.split(' ').filter(Boolean));
  const hCompact = compactAlphaNum(haystack);
  let matched = 0;
  for (const tok of nTokens) {
    if (hTokens.has(tok) || (tok.length >= 4 && hasWholeWord(hNorm, tok))) {
      matched += 1;
    } else if (tok.length >= 5 && hCompact.includes(tok)) {
      matched += 0.85;
    }
  }
  return matched / nTokens.length;
}

function titleMatchesStrictly(targetTitle: string, candidateOriginalTitle: string): {
  matched: boolean;
  ratio: number;
  exactPhrase: boolean;
} {
  const tNorm = normalizeMatchText(targetTitle);
  const cNorm = normalizeMatchText(candidateOriginalTitle);
  const cFull = normalizeMatchWithParens(candidateOriginalTitle);
  const nTokens = meaningfulTokens(targetTitle);
  if (!tNorm || nTokens.length === 0) return { matched: false, ratio: 0, exactPhrase: false };

  const exactPhrase =
    hasWholeWord(cNorm, tNorm) || hasWholeWord(cFull, tNorm);
  const ratio = tokenOverlapRatio(targetTitle, candidateOriginalTitle);

  // Single-word titles (e.g., "Animal", "Golden", "Roar") MUST appear as an exact whole word
  if (nTokens.length === 1) {
    const tok = nTokens[0];
    const cTokens = new Set(cFull.split(' ').filter(Boolean));
    const singleMatched = cTokens.has(tok) || exactPhrase;
    return { matched: singleMatched, ratio: singleMatched ? 1 : 0, exactPhrase: singleMatched };
  }

  const matched = exactPhrase || ratio >= 0.8;
  return { matched, ratio: exactPhrase ? Math.max(ratio, 1) : ratio, exactPhrase };
}

function artistMatchesCandidate(
  targetArtist: string,
  candidateTitle: string,
  channelName: string,
): { matched: boolean; ratio: number; inChannel: boolean } {
  if (!targetArtist.trim()) return { matched: true, ratio: 0.5, inChannel: false };

  // Split featured/collab artists and check primary artist first
  const primaryArtist = targetArtist
    .split(/,|&|\bfeat\.?\b|\bft\.?\b|\bx\b/i)[0]
    .trim() || targetArtist;

  const pNorm = normalizeMatchText(primaryArtist);
  const pCompact = compactAlphaNum(primaryArtist);
  const chNorm = normalizeMatchWithParens(channelName);
  const chCompact = compactAlphaNum(channelName);
  const titleNorm = normalizeMatchWithParens(candidateTitle);
  const titleCompact = compactAlphaNum(candidateTitle);

  const inChannel = Boolean(
    (pNorm.length >= 2 && hasWholeWord(chNorm, pNorm)) ||
      (pCompact.length >= 4 && chCompact.includes(pCompact)),
  );
  // Stylized alias support (e.g., "HUNTR/X" <-> "HUNTRIX", "SZA" exact word)
  const stylizedMatch =
    pCompact === 'huntrx' && (chCompact.includes('huntrix') || titleCompact.includes('huntrix'));

  const ratioPrimary = tokenOverlapRatio(primaryArtist, `${candidateTitle} ${channelName}`);
  const ratioFull = tokenOverlapRatio(targetArtist, `${candidateTitle} ${channelName}`);
  const inTitle = Boolean(
    (pNorm.length >= 2 && hasWholeWord(titleNorm, pNorm)) ||
      (pCompact.length >= 4 && titleCompact.includes(pCompact)) ||
      stylizedMatch,
  );

  const matched = inChannel || inTitle || stylizedMatch || ratioPrimary >= 0.75 || ratioFull >= 0.75;
  const bestRatio = stylizedMatch
    ? 1
    : Math.max(inChannel || inTitle ? 1 : 0, ratioPrimary, ratioFull);
  return { matched, ratio: bestRatio, inChannel: inChannel || stylizedMatch };
}

function scoreVideoCandidate(
  r: RawYtResult,
  targetArtist: string,
  targetTitle: string,
  mode: 'video' | 'audio',
  targetDurationSeconds = 0,
): {
  score: number;
  isOfficial: boolean;
  reason: string;
  titleMatched: boolean;
  artistMatched: boolean;
  durationOk: boolean;
} {
  const rawLower = `${r.originalTitle}`.toLowerCase();
  const chLower = `${r.channelName}`.toLowerCase();
  const targetLower = targetTitle.toLowerCase();

  const titleCheck = titleMatchesStrictly(targetTitle, r.originalTitle);
  const artistCheck = artistMatchesCandidate(targetArtist, r.originalTitle, r.channelName);

  // Check official signals carefully (never match bare "music" in fan channels!)
  const hasTopic = chLower.endsWith(' - topic');
  const hasVevo = /vevo$/i.test(chLower.trim()) || /\bvevo\b/i.test(chLower);
  const isOfficialLabel =
    /\b(hybe labels|smtown|jyp entertainment|yg entertainment|sony music|sony pictures animation|netflix|universal music|warner music|atlantic records|republic records|interscope|columbia records|capitol records|def jam|island records|rca records|epic records|parlophone|geffen records|polydor|big hit|bighit|starship|cube entertainment|bbc|the tonight show|vevo)\b/i.test(
      chLower,
    );

  // Never allow a wrong song by the same artist to score positively!
  if (!titleCheck.matched) {
    return {
      score: -200,
      isOfficial: false,
      reason: 'Title mismatch',
      titleMatched: false,
      artistMatched: artistCheck.matched,
      durationOk: false,
    };
  }

  // Require artist match unless it's a verified Topic/Vevo/label upload with exact full title
  if (targetArtist.trim() && !artistCheck.matched) {
    return {
      score: -160,
      isOfficial: false,
      reason: 'Artist mismatch',
      titleMatched: true,
      artistMatched: false,
      durationOk: false,
    };
  }

  let score = 0;
  let isOfficial = false;
  let reason = mode === 'video' ? 'Matched video' : 'Matched audio';

  score += titleCheck.ratio * 52;
  if (titleCheck.exactPhrase) score += 16;
  score += artistCheck.ratio * 34;

  // Hard rejection for live streams, shorts, covers, mirrors, loops, sing-alongs, compilations, medleys
  if (r.isLive) score -= 180;
  const minDur = targetDurationSeconds > 0 ? Math.min(50, Math.round(targetDurationSeconds * 0.45)) : 50;
  const maxDur = targetDurationSeconds > 0 ? Math.max(480, Math.round(targetDurationSeconds * 1.9)) : 540;
  let durationOk = true;
  if (r.durationSeconds > 0 && r.durationSeconds < minDur) {
    score -= 140;
    durationOk = false;
  }
  if (r.durationSeconds > maxDur) {
    score -= 140;
    durationOk = false;
  }

  // Duration proximity check against canonical track duration when supplied
  if (targetDurationSeconds > 30 && r.durationSeconds > 0) {
    const diff = Math.abs(r.durationSeconds - targetDurationSeconds);
    if (mode === 'audio') {
      if (diff <= 8) score += 26;
      else if (diff <= 20) score += 8;
      else if (diff > 55) {
        score -= 110;
        durationOk = false;
      } else if (diff > 30) {
        score -= 55;
      }
    } else {
      // Official music videos sometimes have short intros/outros
      if (diff <= 15) score += 18;
      else if (diff <= 40) score += 6;
      else if (diff > 110) {
        score -= 110;
        durationOk = false;
      } else if (diff > 65) {
        score -= 55;
      }
    }
  }

  const hardRejectKeywords = [
    'sing-along',
    'sing along',
    'singalong',
    'reaction',
    'reacts',
    'review',
    'karaoke',
    'tutorial',
    'how to play',
    'piano cover',
    'guitar cover',
    'drum cover',
    'ai cover',
    'mirrored',
    'dance mirror',
    'fancam',
    'nightcore',
    'slowed',
    'reverb',
    'sped up',
    '8d audio',
    '1 hour',
    '10 hour',
    'hour loop',
    'full album',
    'full movie',
    'full soundtrack',
    'compilation',
    'medley',
    'mashup',
    'playlist',
    'nonstop',
    'non stop',
    'continuous',
    'behind the scenes',
    'making of',
    'teaser',
    'trailer',
    'snippet',
    'parody',
    'unboxing',
    'with kids',
    'color coded',
    'eng sub',
    'sub español',
    'sub espanol',
    'amv',
    'gmv',
    'eyekons',
  ];
  for (const kw of hardRejectKeywords) {
    if (rawLower.includes(kw) && !targetLower.includes(kw)) {
      score -= 110;
    }
  }

  // Soft-reject alternate versions when not asked for in the song title
  if (/\bcover\b/.test(rawLower) && !/\bcover\b/.test(targetLower)) score -= 95;
  if (/\bremix\b/.test(rawLower) && !/\bremix\b/.test(targetLower)) score -= 70;
  if (/\bextended\b/.test(rawLower) && !/\bextended\b/.test(targetLower)) score -= 75;
  if (/\binstrumental\b/.test(rawLower) && !/\binstrumental\b/.test(targetLower)) score -= 90;
  if (/\bacoustic\b/.test(rawLower) && !/\bacoustic\b/.test(targetLower)) score -= 50;
  if (/\b(live|concert)\b/.test(rawLower) && !/\b(live|concert)\b/.test(targetLower)) score -= 55;
  if (/\bdemo\b/.test(rawLower) && !/\bdemo\b/.test(targetLower)) score -= 60;
  if (/\bchoreography\b|\bdance practice\b/.test(rawLower) && !/choreography|dance/.test(targetLower)) {
    score -= mode === 'audio' ? 85 : 35;
  }
  if (/\bon the dance floor\b/.test(rawLower) && !targetLower.includes('dance floor')) {
    score -= 40;
  }
  // Reject obvious multi-song mashups/compilations using slashes/medley separators
  if (
    !targetTitle.includes('/') &&
    /\s\/\s/.test(r.originalTitle) &&
    !/m\/v|w\/|o\/s/i.test(r.originalTitle)
  ) {
    score -= 40;
  }

  if (artistCheck.inChannel || hasVevo || isOfficialLabel || hasTopic) {
    score += 24;
    isOfficial = true;
    reason = hasVevo
      ? 'Official VEVO upload'
      : hasTopic
        ? 'Official topic audio'
        : artistCheck.inChannel
          ? 'Official artist upload'
          : 'Official label upload';
  }

  if (mode === 'video') {
    if (/\bofficial\s*(music\s*)?video\b|\bofficial\s*mv\b/.test(rawLower)) {
      score += 36;
      if (artistCheck.inChannel || hasVevo || isOfficialLabel) {
        isOfficial = true;
        reason = artistCheck.inChannel ? 'Official artist music video' : 'Official music video';
      } else {
        // Fan/reupload channel claiming "Official Music Video" gets a smaller boost & isn't marked official
        score -= 18;
        reason = 'Music video';
      }
    } else if (/\bmusic\s*video\b|\bm\/v\b|\bmv\b/.test(rawLower)) {
      score += isOfficial ? 24 : 10;
      reason = isOfficial ? 'Official music video' : 'Music video';
    } else if (/\bperformance\s*video\b|\bvisualizer\b/.test(rawLower)) {
      score += isOfficial ? 12 : 4;
      reason = rawLower.includes('visualizer') ? 'Official visualizer' : 'Performance video';
    }

    // Strongly penalize static Topic tracks or audio-only uploads when looking for a real music video
    if (hasTopic) score -= 75;
    if (/\bofficial\s*audio\b|\baudio\s*only\b|\(audio\)/.test(rawLower)) score -= 60;
    if (/\blyric(s)?\s*video\b|\(lyrics\)|\[lyrics\]/.test(rawLower)) score -= 22;
  } else {
    if (hasTopic) {
      score += 44;
      isOfficial = true;
      reason = 'Official topic audio';
    } else if (/\bofficial\s*audio\b|\(audio\)/.test(rawLower)) {
      score += isOfficial ? 34 : 12;
      reason = isOfficial ? 'Official audio' : 'Audio upload';
    } else if (/\bofficial\s*lyric\s*video\b/.test(rawLower)) {
      score += isOfficial ? 24 : 8;
      reason = isOfficial ? 'Official lyric audio' : 'Lyric video';
    } else if (/\bvisualizer\b/.test(rawLower)) {
      score += 12;
      reason = 'Visualizer audio';
    }
    if (/\bofficial\s*(music\s*)?video\b|\bofficial\s*mv\b/.test(rawLower)) {
      score -= 12;
    }
  }

  // Prefer popular verified versions slightly via view count
  const viewsMatch = r.viewsText.replace(/,/g, '').match(/([\d.]+)\s*([kmb])?/i);
  if (viewsMatch) {
    const val = Number.parseFloat(viewsMatch[1]);
    const unit = (viewsMatch[2] || '').toLowerCase();
    const mult = unit === 'b' ? 1e9 : unit === 'm' ? 1e6 : unit === 'k' ? 1e3 : 1;
    const views = val * mult;
    if (views >= 1e7) score += 12;
    else if (views >= 1e6) score += 8;
    else if (views >= 1e5) score += 4;
  }

  return {
    score: Math.round(score),
    isOfficial,
    reason,
    titleMatched: titleCheck.matched,
    artistMatched: artistCheck.matched,
    durationOk,
  };
}

app.get('/api/youtube/pair', async (req: Request, res: Response) => {
  const title = sanitizeString(req.query.title, 120);
  const artist = sanitizeString(req.query.artist, 100);
  const durationRaw = Number.parseFloat(String(req.query.duration || '0'));
  const targetDurationSeconds =
    Number.isFinite(durationRaw) && durationRaw > 20 && durationRaw < 1200
      ? Math.round(durationRaw)
      : 0;

  if (!title) {
    res.status(400).json({ error: 'Track title is required.' });
    return;
  }

  const durBucket = targetDurationSeconds > 0 ? Math.round(targetDurationSeconds / 10) * 10 : 0;
  const cacheKey = `yt_pair_v5:${artist.toLowerCase()}::${title.toLowerCase()}::${durBucket}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.setHeader('X-Cache', 'HIT');
    res.json(cached);
    return;
  }

  try {
    const baseQuery = `${artist} ${title}`.trim();
    const settled = await dedupeInFlight(`yt_search_pair:${cacheKey}`, () =>
      Promise.allSettled([
        searchYouTubeInternal(`${baseQuery} official audio`, 8),
        searchYouTubeInternal(`${baseQuery} official music video`, 8),
        searchYouTubeInternal(`${baseQuery}`, 6),
      ]),
    );
    const audioHits = settled[0].status === 'fulfilled' ? settled[0].value : [];
    const videoHits = settled[1].status === 'fulfilled' ? settled[1].value : [];
    const generalHits = settled[2].status === 'fulfilled' ? settled[2].value : [];

    const allCandidates = [...audioHits, ...videoHits, ...generalHits].filter(
      (r, i, arr) => arr.findIndex((x) => x.youtubeId === r.youtubeId) === i,
    );

    const scoredVideos = allCandidates
      .map((r) => ({ r, ...scoreVideoCandidate(r, artist, title, 'video', targetDurationSeconds) }))
      .sort((a, b) => b.score - a.score);

    const scoredAudio = allCandidates
      .map((r) => ({ r, ...scoreVideoCandidate(r, artist, title, 'audio', targetDurationSeconds) }))
      .sort((a, b) => b.score - a.score);

    // Strictly require title + artist + duration verification before accepting any audio or video match
    const topAudio = scoredAudio.find((x) => x.titleMatched && x.artistMatched && x.durationOk && x.score >= 55);
    const topVideo = scoredVideos.find((x) => x.titleMatched && x.artistMatched && x.durationOk && x.score >= 70);

    const hasLegitVideo = Boolean(topVideo);
    const confidence: 'high' | 'medium' | 'none' =
      topVideo && topVideo.isOfficial && topVideo.score >= 110
        ? 'high'
        : hasLegitVideo || (topAudio && topAudio.isOfficial && topAudio.score >= 100)
          ? 'medium'
          : 'none';

    const toAnnotated = (entry: {
      r: RawYtResult;
      score: number;
      isOfficial: boolean;
      reason: string;
    }) => {
      const classified = classifyMediaVersion(
        entry.r.originalTitle || entry.r.title,
        entry.r.channelName,
        entry.isOfficial,
      );
      return {
        ...entry.r,
        mediaType: classified.mediaType,
        versionKind: classified.versionKind,
        versionLabel: classified.versionLabel,
        isOfficial: entry.isOfficial,
        matchScore: entry.score,
      };
    };

    // Never silently fall back to an unverified or unrelated video!
    const annotatedAudio = topAudio ? toAnnotated(topAudio) : null;
    const annotatedVideo = topVideo ? toAnnotated(topVideo) : null;

    // Build well-ordered alternate formats list strictly from verified title+artist matches
    const altMap = new Map<string, ReturnType<typeof toAnnotated>>();
    if (annotatedAudio) altMap.set(annotatedAudio.youtubeId, annotatedAudio);
    if (annotatedVideo) altMap.set(annotatedVideo.youtubeId, annotatedVideo);

    const extraScored = allCandidates
      .map((r) => {
        const cls = classifyMediaVersion(r.originalTitle || r.title, r.channelName, false);
        const baseScore = scoreVideoCandidate(r, artist, title, cls.mediaType, targetDurationSeconds);
        const keep = baseScore.titleMatched && baseScore.artistMatched && baseScore.score >= 45;
        return {
          r,
          score: baseScore.score,
          isOfficial: baseScore.isOfficial,
          reason: baseScore.reason,
          keep,
        };
      })
      .filter((x) => x.keep)
      .sort((a, b) => b.score - a.score);

    const kindCounts = new Map<string, number>();
    for (const existing of altMap.values()) {
      kindCounts.set(existing.versionKind, (kindCounts.get(existing.versionKind) || 0) + 1);
    }

    for (const entry of extraScored) {
      if (altMap.size >= 8) break;
      if (altMap.has(entry.r.youtubeId)) continue;
      const ann = toAnnotated(entry);
      const count = kindCounts.get(ann.versionKind) || 0;
      if (count >= 2 && ann.versionKind !== 'alternate-video') continue;
      altMap.set(ann.youtubeId, ann);
      kindCounts.set(ann.versionKind, count + 1);
    }

    const kindOrder: Record<MediaVersionKind, number> = {
      'official-audio': 0,
      'official-video': 1,
      'lyric-video': 2,
      visualizer: 3,
      live: 4,
      remix: 5,
      'alternate-video': 6,
    };

    const alternates = Array.from(altMap.values()).sort((a, b) => {
      const ka = kindOrder[a.versionKind] ?? 9;
      const kb = kindOrder[b.versionKind] ?? 9;
      if (ka !== kb) return ka - kb;
      return (b.matchScore ?? 0) - (a.matchScore ?? 0);
    });

    const payload = {
      audio: annotatedAudio,
      video: annotatedVideo,
      alternates,
      confidence,
      matchReason: topVideo ? topVideo.reason : topAudio ? topAudio.reason : null,
    };
    setCached(cacheKey, payload, 30 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error('YouTube pair error:', err);
    res.status(502).json({ error: 'Unable to resolve YouTube versions right now.' });
  }
});

// Helper to detect explicit version qualifiers that affect lyric text and timing
function extractVersionQualifiers(rawTitle: string): string[] {
  const lower = rawTitle.toLowerCase();
  const quals: string[] = [];
  if (/\b(live|acoustic live|tiny desk|concert|unplugged)\b/.test(lower)) quals.push('live');
  if (/\bacoustic\b/.test(lower) && !quals.includes('live')) quals.push('acoustic');
  if (/\b(remix|rework|vip mix|club mix|mashup)\b/.test(lower)) quals.push('remix');
  if (/\b(sped\s*up|nightcore)\b/.test(lower)) quals.push('sped-up');
  if (/\b(slowed|reverb)\b/.test(lower)) quals.push('slowed');
  if (/\bextended\b/.test(lower)) quals.push('extended');
  if (/\b(radio\s*edit|single\s*edit|clean\s*version)\b/.test(lower)) quals.push('radio-edit');
  if (/\binstrumental\b/.test(lower)) quals.push('instrumental');
  return quals.sort();
}

function cleanTitleForLyrics(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\(feat\.[^)]*\)/gi, '')
    .replace(/\s*\(ft\.[^)]*\)/gi, '')
    .replace(/\s*feat\..*$/gi, '')
    .replace(
      /\s*[\[(][^\]\)]*(?:official\s*(?:music\s*)?(?:video|audio|mv|visualizer|lyric)|audio\s*only|music\s*video|m\/v|hd|4k|hq|remaster(?:ed)?|lyric(?:s)?\s*video|with\s+lyrics|provided\s+to\s+youtube|explicit|clean)[^\]\)]*[\])]/gi,
      '',
    )
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function verifyLyricIdentity(
  reqTitle: string,
  reqArtist: string,
  candTitle: string,
  candArtist: string,
): { matched: boolean; titleExact: boolean; artistMatch: boolean; qualifierMismatch: boolean } {
  const nReqTitle = normSearchText(stripParenNoise(reqTitle));
  const nCandTitle = normSearchText(stripParenNoise(candTitle));
  const nReqArtist = normSearchText(reqArtist);
  const nCandArtist = normSearchText(candArtist);

  const reqPrimaryArtist = nReqArtist.split(/\b(?:feat|ft|with|and|x)\b/)[0].trim();
  const candPrimaryArtist = nCandArtist.split(/\b(?:feat|ft|with|and|x)\b/)[0].trim();

  const titleExact = Boolean(nReqTitle && nCandTitle && nReqTitle === nCandTitle);
  const titleContains = Boolean(
    nReqTitle &&
      nCandTitle &&
      (hasWholeWord(nCandTitle, nReqTitle) || hasWholeWord(nReqTitle, nCandTitle)) &&
      Math.min(nReqTitle.length, nCandTitle.length) / Math.max(nReqTitle.length, nCandTitle.length) >= 0.45,
  );
  const titleOk = titleExact || titleContains;

  let artistMatch = true;
  if (reqPrimaryArtist) {
    artistMatch = Boolean(
      nCandArtist &&
        (nCandArtist.includes(reqPrimaryArtist) ||
          reqPrimaryArtist.includes(candPrimaryArtist) ||
          hasWholeWord(nCandArtist, reqPrimaryArtist)),
    );
  }

  // Ensure major version qualifiers don't silently cross-match (e.g. studio vs live / sped up / remix)
  const reqQuals = extractVersionQualifiers(reqTitle);
  const candQuals = extractVersionQualifiers(candTitle);
  const timingQuals = ['live', 'remix', 'sped-up', 'slowed', 'extended', 'acoustic'];
  const qualifierMismatch = timingQuals.some(
    (q) => reqQuals.includes(q) !== candQuals.includes(q),
  );

  return {
    matched: titleOk && artistMatch,
    titleExact,
    artistMatch,
    qualifierMismatch,
  };
}

function validateSyncedLines(
  lines: Array<{ time: number; text: string }>,
  refDuration: number,
): boolean {
  if (lines.length < 3) return false;
  for (let i = 0; i < lines.length; i++) {
    if (!Number.isFinite(lines[i].time) || lines[i].time < 0) return false;
    if (i > 0 && lines[i].time < lines[i - 1].time - 0.01) return false;
  }
  if (Number.isFinite(refDuration) && refDuration > 25) {
    const lastTime = lines[lines.length - 1].time;
    if (lastTime > refDuration + 35) return false;
  }
  return true;
}

// Live Synchronized & Plain Lyrics (LRCLIB + optional Genius API metadata enrichment)
app.get('/api/lyrics', async (req: Request, res: Response) => {
  const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 140) : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 100) : '';
  const durationRaw = Number.parseFloat(String(req.query.duration || '0'));
  const videoDurationRaw = Number.parseFloat(String(req.query.videoDuration || '0'));
  const mediaType = req.query.mediaType === 'video' ? 'video' : 'audio';

  const studioDuration = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : 0;
  const videoDuration =
    Number.isFinite(videoDurationRaw) && videoDurationRaw > 0 ? Math.round(videoDurationRaw) : 0;

  if (!title) {
    res.status(400).json({ error: 'Track title is required.' });
    return;
  }

  // Strip noise (HD, Official Video) while PRESERVING version qualifiers (live, acoustic, remix, sped up, slowed, extended)
  const cleanTitle = cleanTitleForLyrics(title);
  const qualifiers = extractVersionQualifiers(cleanTitle);
  const durBucket = studioDuration > 0 ? Math.round(studioDuration / 5) * 5 : 0;
  const videoDurBucket = videoDuration > 0 ? Math.round(videoDuration / 5) * 5 : 0;

  const cacheKey = `lyrics_v2:${normSearchText(artist)}::${normSearchText(cleanTitle)}::${qualifiers.join(',')}::${durBucket}::${videoDurBucket}::${mediaType}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    interface LrcLibItem {
      id?: number;
      trackName?: string;
      artistName?: string;
      albumName?: string;
      duration?: number;
      instrumental?: boolean;
      plainLyrics?: string | null;
      syncedLyrics?: string | null;
    }

    let match: LrcLibItem | null = null;
    let matchCheck: ReturnType<typeof verifyLyricIdentity> | null = null;

    // 1. Try exact match first using studio track duration (never a mismatched MV intro duration if studio duration differs)
    if (artist) {
      const exactParams = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: artist,
      });
      if (studioDuration > 0 && mediaType === 'audio') {
        exactParams.set('duration', String(studioDuration));
      }
      const exactRes = await fetch(`https://lrclib.net/api/get?${exactParams.toString()}`, {
        headers: { 'User-Agent': 'CANTO/1.0' },
        signal: AbortSignal.timeout(6000),
      }).catch(() => null);
      if (exactRes && exactRes.ok) {
        const candidate = (await exactRes.json()) as LrcLibItem;
        const check = verifyLyricIdentity(
          cleanTitle,
          artist,
          candidate.trackName || '',
          candidate.artistName || '',
        );
        if (check.matched && (candidate.syncedLyrics || candidate.plainLyrics || candidate.instrumental)) {
          match = candidate;
          matchCheck = check;
        }
      }
    }

    // 2. Fallback to LRCLIB search with strict title + artist + version + duration scoring
    const needsFallback =
      !match || (!match.syncedLyrics && !match.plainLyrics) || Boolean(matchCheck?.qualifierMismatch);
    if (needsFallback) {
      const baseQueryTitle = stripParenNoise(cleanTitle) || cleanTitle;
      const searchQueries = [
        `${artist} ${cleanTitle}`.trim(),
        ...(qualifiers.length > 0 ? [] : [`${artist} ${baseQueryTitle}`.trim()]),
      ].filter((q, idx, arr) => q && arr.indexOf(q) === idx);

      const candidates: LrcLibItem[] = [];
      for (const q of searchQueries) {
        const searchRes = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(q)}`, {
          headers: { 'User-Agent': 'CANTO/1.0' },
          signal: AbortSignal.timeout(6500),
        }).catch(() => null);
        if (searchRes && searchRes.ok) {
          const list = (await searchRes.json()) as LrcLibItem[];
          if (Array.isArray(list)) candidates.push(...list);
        }
      }

      if (candidates.length > 0) {
        const refDurForRanking = studioDuration > 0 ? studioDuration : videoDuration;
        const scored = candidates
          .map((item) => {
            if (!item.syncedLyrics && !item.plainLyrics) return null;
            const check = verifyLyricIdentity(
              cleanTitle,
              artist,
              item.trackName || '',
              item.artistName || '',
            );
            // Strictly reject unrelated songs or wrong artists
            if (!check.matched) return null;

            let score = 0;
            if (check.titleExact) score += 30;
            else score += 16;
            if (check.artistMatch) score += 26;
            if (check.qualifierMismatch) score -= 24;
            if (item.syncedLyrics) score += 18;
            else if (item.plainLyrics) score += 6;

            if (refDurForRanking > 0 && typeof item.duration === 'number') {
              const diff = Math.abs(item.duration - refDurForRanking);
              if (diff <= 3) score += 22;
              else if (diff <= 7) score += 14;
              else if (diff <= 15) score += 5;
              else if (diff > 25) score -= 20;
            }
            return { item, score, check };
          })
          .filter((x): x is { item: LrcLibItem; score: number; check: ReturnType<typeof verifyLyricIdentity> } => Boolean(x))
          .sort((a, b) => b.score - a.score);

        if (scored[0] && scored[0].score >= 42) {
          match = scored[0].item;
          matchCheck = scored[0].check;
        }
      }
    }

    // Optional Genius link/metadata enrichment — verify title & artist match before attaching URL
    let geniusUrl: string | null = null;
    if (GENIUS_ACCESS_TOKEN) {
      try {
        const gRes = await fetch(
          `https://api.genius.com/search?q=${encodeURIComponent(`${artist} ${stripParenNoise(cleanTitle) || cleanTitle}`)}`,
          {
            headers: { Authorization: `Bearer ${GENIUS_ACCESS_TOKEN}` },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (gRes.ok) {
          const gJson = (await gRes.json()) as {
            response?: {
              hits?: Array<{
                result?: {
                  url?: string;
                  title?: string;
                  primary_artist?: { name?: string };
                };
              }>;
            };
          };
          const verifiedHit = (gJson.response?.hits || []).find((h) => {
            const r = h.result;
            if (!r?.url) return false;
            return verifyLyricIdentity(
              cleanTitle,
              artist,
              r.title || '',
              r.primary_artist?.name || '',
            ).matched;
          });
          geniusUrl = verifiedHit?.result?.url ?? null;
        }
      } catch {
        // optional enrichment
      }
    }

    if (!match || (match.instrumental && !match.plainLyrics && !match.syncedLyrics)) {
      const payload = {
        found: false,
        instrumental: Boolean(match?.instrumental),
        synced: false,
        lines: [],
        plainLyrics: null,
        source: null,
        geniusUrl,
        geniusConfigured: Boolean(GENIUS_ACCESS_TOKEN),
        refDuration: null,
        videoDuration: videoDuration || null,
        durationDiffSeconds: null,
        durationMismatch: false,
        verifiedMatch: false,
        syncNote: null,
      };
      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
      return;
    }

    const refDuration = typeof match.duration === 'number' && match.duration > 0 ? Math.round(match.duration) : studioDuration || null;
    const activePlaybackDur = videoDuration > 0 ? videoDuration : studioDuration;
    const rawSyncedLines = match.syncedLyrics ? parseLrc(match.syncedLyrics) : [];

    const studioDiff =
      studioDuration > 0 && refDuration ? Math.abs(studioDuration - refDuration) : 0;
    const activeDiff =
      activePlaybackDur > 0 && refDuration ? Math.abs(activePlaybackDur - refDuration) : 0;

    // Never pretend timestamps from a wildly different version or duration are synced
    const validLrc = validateSyncedLines(rawSyncedLines, refDuration || activePlaybackDur || 0);
    const badVersionTimestamps = Boolean(matchCheck?.qualifierMismatch) || (studioDiff > 22 && mediaType === 'audio');
    const canShowSynced = validLrc && !badVersionTimestamps;

    // Flag music videos whose intro/outro duration differs noticeably from studio lyric timestamps
    const durationMismatch =
      canShowSynced &&
      Boolean(refDuration && activePlaybackDur > 0) &&
      (mediaType === 'video' ? activeDiff > 6 : activeDiff > 12);

    const signedDiff =
      refDuration && activePlaybackDur > 0 ? activePlaybackDur - refDuration : null;

    let syncNote: string | null = null;
    if (!canShowSynced && match.plainLyrics && matchCheck?.qualifierMismatch) {
      syncNote = 'Showing plain lyrics because no exact timestamped match was found for this version.';
    } else if (!canShowSynced && match.plainLyrics && studioDiff > 22 && mediaType === 'audio') {
      syncNote = `Showing plain lyrics because the closest timestamped track differs by ${studioDiff}s.`;
    } else if (durationMismatch && signedDiff !== null) {
      const absDiff = Math.abs(signedDiff);
      syncNote =
        mediaType === 'video'
          ? `This music video is ${absDiff}s ${signedDiff > 0 ? 'longer' : 'shorter'} than the studio track. Use the timing nudge or switch to Official Audio for exact sync.`
          : `Playback duration differs by ${absDiff}s from the reference track. Adjust sync offset if needed.`;
    }

    const fallbackPlain =
      match.plainLyrics ||
      (rawSyncedLines.length > 0 ? rawSyncedLines.map((l) => l.text).join('\n') : null);

    const payload = {
      found: canShowSynced || Boolean(fallbackPlain),
      instrumental: Boolean(match.instrumental),
      synced: canShowSynced,
      lines: canShowSynced ? rawSyncedLines : [],
      plainLyrics: fallbackPlain,
      matchedTitle: match.trackName || cleanTitle,
      matchedArtist: match.artistName || artist,
      albumName: match.albumName || null,
      source: 'LRCLIB',
      geniusUrl,
      geniusConfigured: Boolean(GENIUS_ACCESS_TOKEN),
      refDuration,
      videoDuration: activePlaybackDur || null,
      durationDiffSeconds: signedDiff,
      durationMismatch,
      verifiedMatch: Boolean(matchCheck?.matched),
      syncNote,
    };

    setCached(cacheKey, payload, 60 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error('Lyrics lookup error:', err);
    res.status(502).json({ error: 'Unable to retrieve lyrics right now.' });
  }
});

// Discovery Charts Catalog
app.get('/api/charts', (_req: Request, res: Response) => {
  res.json({
    charts: CHART_DEFINITIONS,
  });
});

// Individual Dynamic Discovery Chart
app.get('/api/charts/:chartId', async (req: Request, res: Response) => {
  const chartId = String(req.params.chartId || '').trim();
  const def = CHART_DEFINITIONS.find((c) => c.id === chartId);
  if (!def) {
    res.status(404).json({ error: 'Chart not found.' });
    return;
  }

  const cacheKey = `chart:${chartId}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    let fetched: { date: string; tracks: ChartTrackItem[] };

    if (chartId === 'billboard-hot-100') {
      fetched = await fetchBillboardArchive('recent', 100);
      fetched.tracks = await enrichArtwork(fetched.tracks, 16);
    } else if (chartId === 'apple-most-played') {
      fetched = await fetchAppleMostPlayed('songs');
    } else if (chartId === 'new-releases') {
      fetched = await fetchAppleMostPlayed('albums');
    } else if (chartId === 'youtube-trending') {
      fetched = await fetchYouTubeTrendingChart();
    } else if (chartId === 'mtv-vma-winners') {
      fetched = await fetchMtvVmaWinners();
      fetched.tracks = await enrichArtwork(fetched.tracks, 16);
    } else if (chartId in BILLBOARD_SLUGS) {
      const cfg = BILLBOARD_SLUGS[chartId];
      fetched = await fetchBillboardLivePage(cfg.slug, cfg.genre);
      fetched.tracks = await enrichArtwork(fetched.tracks, 14);
    } else if (chartId in ITUNES_GENRE_IDS) {
      const cfg = ITUNES_GENRE_IDS[chartId];
      fetched = await fetchItunesTopGenre(cfg.genreId, cfg.label);
    } else if (chartId in DECADE_DATES) {
      fetched = await fetchBillboardArchive(`date/${DECADE_DATES[chartId]}`, 30);
      fetched.tracks = await enrichArtwork(fetched.tracks, 14);
    } else {
      res.status(404).json({ error: 'Chart source unavailable.' });
      return;
    }

    const payload = {
      ...def,
      updatedDate: fetched.date,
      tracks: fetched.tracks,
    };
    setCached(cacheKey, payload, 20 * 60 * 1000);
    res.json(payload);
  } catch (err) {
    console.error(`Chart fetch error (${chartId}):`, err);
    res.status(502).json({
      error: `Unable to load ${def.title} from ${def.source} right now.`,
    });
  }
});

// YouTube-Music-Style Autoplay & Continuous Discovery Engine (Deezer + iTunes + Genre Neighborhoods)
// Anchors strictly to the active song's sonic neighborhood and scales mainstream -> niche as listening matures
app.post('/api/recommendations', async (req: Request, res: Response) => {
  const rawSeedTrack =
    req.body?.seedTrack && typeof req.body.seedTrack === 'object'
      ? (req.body.seedTrack as { title?: unknown; artist?: unknown; genre?: unknown })
      : null;
  const seedTrackTitle =
    rawSeedTrack && typeof rawSeedTrack.title === 'string' ? rawSeedTrack.title.trim().slice(0, 120) : '';
  const seedTrackArtist =
    rawSeedTrack && typeof rawSeedTrack.artist === 'string' ? rawSeedTrack.artist.trim().slice(0, 100) : '';
  const seedTrackGenre =
    rawSeedTrack && typeof rawSeedTrack.genre === 'string' ? rawSeedTrack.genre.trim().slice(0, 60) : '';

  const totalPlays = Number.isFinite(Number(req.body?.totalPlays))
    ? Math.max(0, Math.floor(Number(req.body.totalPlays)))
    : 0;
  const maturity: 'new' | 'growing' | 'established' =
    totalPlays >= 20 ? 'established' : totalPlays >= 6 ? 'growing' : 'new';

  const baseArtists: string[] = Array.isArray(req.body?.artists)
    ? req.body.artists.filter((a: unknown): a is string => typeof a === 'string').slice(0, 6)
    : [];
  const seedArtists: string[] = seedTrackArtist
    ? [seedTrackArtist, ...baseArtists.filter((a) => a.toLowerCase() !== seedTrackArtist.toLowerCase())].slice(0, 5)
    : baseArtists;

  const baseGenres: string[] = Array.isArray(req.body?.genres)
    ? req.body.genres.filter((g: unknown): g is string => typeof g === 'string').slice(0, 4)
    : [];
  const seedGenres: string[] = seedTrackGenre
    ? [seedTrackGenre, ...baseGenres.filter((g) => g.toLowerCase() !== seedTrackGenre.toLowerCase())].slice(0, 4)
    : baseGenres;

  const excludeKeys = new Set<string>(
    Array.isArray(req.body?.excludeKeys)
      ? req.body.excludeKeys.filter((k: unknown): k is string => typeof k === 'string')
      : [],
  );
  const skippedKeys = new Set<string>(
    Array.isArray(req.body?.skippedKeys)
      ? req.body.skippedKeys.filter((k: unknown): k is string => typeof k === 'string')
      : [],
  );
  const recentlyRecommendedKeys = new Set<string>(
    Array.isArray(req.body?.recentlyRecommendedKeys)
      ? req.body.recentlyRecommendedKeys.filter((k: unknown): k is string => typeof k === 'string')
      : [],
  );
  const dislikedArtists = new Set<string>(
    Array.isArray(req.body?.dislikedArtists)
      ? req.body.dislikedArtists.filter((a: unknown): a is string => typeof a === 'string').map((a: string) => a.toLowerCase())
      : [],
  );
  const sessionSeed = Number(req.body?.sessionSeed) || Math.floor(Date.now() / 60000);

  const rotate = <T,>(arr: T[], offset: number): T[] => {
    if (arr.length <= 1) return arr;
    const o = Math.abs(offset) % arr.length;
    return [...arr.slice(o), ...arr.slice(0, o)];
  };

  try {
    interface RecItem {
      id: string;
      title: string;
      artist: string;
      album?: string;
      genre?: string;
      artworkUrl?: string;
      durationSeconds: number;
      reason: string;
      seedArtist: string;
      bucket: 'familiar' | 'adjacent' | 'exploratory';
    }

    const familiarPool: RecItem[] = [];
    const adjacentPool: RecItem[] = [];
    const exploratoryPool: RecItem[] = [];

    const blockedKeys = new Set<string>([
      ...excludeKeys,
      ...skippedKeys,
      ...recentlyRecommendedKeys,
    ]);
    const seenKeys = new Set<string>(blockedKeys);
    const normalizeKey = (artist: string, title: string) =>
      `${artist.toLowerCase().replace(/[^a-z0-9]/g, '')}::${title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

    interface DzTrack {
      id: number;
      title: string;
      duration?: number;
      rank?: number;
      artist?: { id?: number; name?: string };
      album?: { title?: string; cover_medium?: string; cover_big?: string };
    }

    const addToPool = (
      pool: RecItem[],
      bucket: 'familiar' | 'adjacent' | 'exploratory',
      t: { id: string; title: string; artist: string; album?: string; genre?: string; artworkUrl?: string; durationSeconds: number },
      reason: string,
      seedArtist: string,
    ) => {
      if (!t.title || !t.artist) return;
      if (dislikedArtists.has(t.artist.toLowerCase())) return;
      if (isNoisyRemixOrEdit(t.title, seedTrackTitle)) return;
      const key = normalizeKey(t.artist, t.title);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      pool.push({ ...t, reason, seedArtist, bucket });
    };

    // Resolve the seed track's TRUE metadata genre & release year from iTunes/Deezer FIRST
    // (Never guess genre from title substrings like "ost" inside "Dragostea")
    let verifiedGenre = seedTrackGenre;
    let seedYear = 0;
    if (seedTrackTitle && !verifiedGenre) {
      try {
        const itRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(`${seedTrackArtist} ${stripParenNoise(seedTrackTitle)}`.trim())}&entity=song&limit=3`,
          { signal: AbortSignal.timeout(4000) },
        );
        if (itRes.ok) {
          const itj = (await itRes.json()) as {
            results?: Array<{ primaryGenreName?: string; releaseDate?: string; artistName?: string }>;
          };
          const hit = itj.results?.find(
            (r) =>
              !seedTrackArtist ||
              normSearchText(r.artistName || '').includes(normSearchText(seedTrackArtist).slice(0, 4)),
          ) || itj.results?.[0];
          if (hit?.primaryGenreName) verifiedGenre = hit.primaryGenreName;
          if (hit?.releaseDate) {
            const yr = Number(hit.releaseDate.slice(0, 4));
            if (yr >= 1950 && yr <= 2030) seedYear = yr;
          }
        }
      } catch {
        // optional enrichment
      }
    }

    const matchedGenreDef =
      resolveGenreFromMetadata(verifiedGenre) ||
      (seedGenres[0] ? resolveGenreFromMetadata(seedGenres[0]) : undefined) ||
      findGenreById('pop')!;
    const neighborGenreDef = matchedGenreDef
      ? findGenreById(matchedGenreDef.relatedGenreIds[Math.abs(sessionSeed) % matchedGenreDef.relatedGenreIds.length] || '') ||
        matchedGenreDef
      : undefined;

    // 1. Anchor tightly to the active seed artist radio + 1st-degree related artists
    const resolvedArtists: Array<{ id: number; name: string }> = [];
    let relatedCount = 0;
    if (seedArtists.length > 0) {
      await Promise.allSettled(
        seedArtists.slice(0, 3).map(async (seedArtist) => {
          const sr = await fetch(
            `https://api.deezer.com/search/artist?q=${encodeURIComponent(seedArtist)}&limit=1`,
            { signal: AbortSignal.timeout(4500) },
          );
          if (!sr.ok) return;
          const sj = (await sr.json()) as { data?: Array<{ id: number; name: string }> };
          const found = sj.data?.[0];
          if (found?.id) resolvedArtists.push({ id: found.id, name: found.name || seedArtist });
        }),
      );

      const orderedResolved = seedTrackArtist
        ? [
            ...resolvedArtists.filter((a) => a.name.toLowerCase() === seedTrackArtist.toLowerCase()),
            ...resolvedArtists.filter((a) => a.name.toLowerCase() !== seedTrackArtist.toLowerCase()),
          ]
        : resolvedArtists;

      await Promise.allSettled(
        orderedResolved.slice(0, 3).map(async (art, idx) => {
          const isPrimarySeed = idx === 0;
          const [radioRes, relRes] = await Promise.allSettled([
            fetch(`https://api.deezer.com/artist/${art.id}/radio?limit=30`, {
              signal: AbortSignal.timeout(5000),
            }),
            fetch(`https://api.deezer.com/artist/${art.id}/related?limit=15`, {
              signal: AbortSignal.timeout(5000),
            }),
          ]);

          if (radioRes.status === 'fulfilled' && radioRes.value.ok) {
            const rj = (await radioRes.value.json()) as { data?: DzTrack[] };
            // Sort by Deezer popularity rank so iconic crossover hits surface above obscure club edits
            const radioSorted = [...(rj.data || [])].sort((a, b) => (b.rank || 0) - (a.rank || 0));
            const topHalf = rotate(radioSorted.slice(0, 18), sessionSeed + idx * 3);
            for (const track of topHalf) {
              const tArtist = track.artist?.name || art.name;
              const isSame = tArtist.toLowerCase() === art.name.toLowerCase();
              addToPool(
                isSame ? familiarPool : adjacentPool,
                isSame ? 'familiar' : 'adjacent',
                {
                  id: `rec_dz_${track.id}`,
                  title: track.title,
                  artist: tArtist,
                  album: track.album?.title,
                  genre: matchedGenreDef.name || verifiedGenre || undefined,
                  artworkUrl: track.album?.cover_big || track.album?.cover_medium,
                  durationSeconds: track.duration || 0,
                },
                isPrimarySeed
                  ? isSame
                    ? `More by ${art.name}`
                    : `Next up from ${art.name} radio`
                  : `Connected to ${art.name}`,
                art.name,
              );
            }
          }

          if (relRes.status === 'fulfilled' && relRes.value.ok) {
            const rj = (await relRes.value.json()) as { data?: Array<{ id: number; name: string }> };
            const relData = rj.data || [];
            if (isPrimarySeed) relatedCount = relData.length;
            const relPool = rotate(relData, sessionSeed + idx * 2).slice(0, isPrimarySeed ? 6 : 3);
            await Promise.allSettled(
              relPool.map(async (rel) => {
                const tr = await fetch(`https://api.deezer.com/artist/${rel.id}/top?limit=4`, {
                  signal: AbortSignal.timeout(4500),
                });
                if (!tr.ok) return;
                const tj = (await tr.json()) as { data?: DzTrack[] };
                for (const track of rotate(tj.data || [], sessionSeed)) {
                  addToPool(
                    adjacentPool,
                    'adjacent',
                    {
                      id: `rec_dz_${track.id}`,
                      title: track.title,
                      artist: track.artist?.name || rel.name,
                      album: track.album?.title,
                      genre: matchedGenreDef.name || verifiedGenre || undefined,
                      artworkUrl: track.album?.cover_big || track.album?.cover_medium,
                      durationSeconds: track.duration || 0,
                    },
                    `Similar to ${art.name}`,
                    art.name,
                  );
                }
              }),
            );
          }
        }),
      );
    }

    // 2. Same-genre era/pop crossover picks (crucial when Deezer /related is empty for tracks like Dragostea Din Tei!)
    const discoveryGenre = matchedGenreDef;
    const isThrowbackPop = seedYear >= 1995 && seedYear <= 2014 && discoveryGenre.id === 'pop';
    const eraCrossoverArtists = isThrowbackPop
      ? ['Jennifer Lopez', 'Shakira', 'Lady Gaga', 'Rihanna', 'Pitbull', 'Katy Perry', 'Cascada', 'Calvin Harris', 'Britney Spears', 'Black Eyed Peas', 'Sean Paul', 'Taio Cruz']
      : [];

    const exploratoryArtistPool =
      maturity === 'established'
        ? rotate([...discoveryGenre.nicheArtists, ...(neighborGenreDef?.nicheArtists || [])], sessionSeed)
        : maturity === 'growing'
          ? rotate([...eraCrossoverArtists.slice(0, 5), ...discoveryGenre.nicheArtists.slice(0, 3), ...(neighborGenreDef?.mainstreamArtists.slice(0, 3) || [])], sessionSeed)
          : rotate([...eraCrossoverArtists, ...discoveryGenre.mainstreamArtists, ...(neighborGenreDef?.mainstreamArtists.slice(0, 3) || [])], sessionSeed);

    const crossoverLimit = relatedCount === 0 ? 6 : 4;
    await Promise.allSettled([
      ...exploratoryArtistPool.slice(0, crossoverLimit).map(async (artName) => {
        const sr = await fetch(
          `https://api.deezer.com/search/artist?q=${encodeURIComponent(artName)}&limit=1`,
          { signal: AbortSignal.timeout(4000) },
        );
        if (!sr.ok) return;
        const sj = (await sr.json()) as { data?: Array<{ id: number; name: string }> };
        const id = sj.data?.[0]?.id;
        if (!id) return;
        const tr = await fetch(`https://api.deezer.com/artist/${id}/top?limit=4`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!tr.ok) return;
        const tj = (await tr.json()) as { data?: DzTrack[] };
        for (const t of rotate(tj.data || [], sessionSeed)) {
          addToPool(
            eraCrossoverArtists.includes(artName) ? adjacentPool : exploratoryPool,
            eraCrossoverArtists.includes(artName) ? 'adjacent' : 'exploratory',
            {
              id: `rec_exp_dz_${t.id}`,
              title: t.title,
              artist: t.artist?.name || artName,
              album: t.album?.title,
              genre: discoveryGenre.name,
              artworkUrl: t.album?.cover_big || t.album?.cover_medium,
              durationSeconds: t.duration || 0,
            },
            isThrowbackPop
              ? `Upbeat pop crossover`
              : maturity === 'established'
                ? `Niche ${discoveryGenre.name} pick`
                : `Popular in ${discoveryGenre.name}`,
            '',
          );
        }
      }),
      // Same-genre chart fallback for wide catalog freshness
      (async () => {
        const chartId = discoveryGenre.deezerGenreId || 132;
        const dzChart = await fetch(`https://api.deezer.com/chart/${chartId}/tracks?limit=25`, {
          signal: AbortSignal.timeout(4500),
        });
        if (!dzChart.ok) return;
        const j = (await dzChart.json()) as { data?: DzTrack[] };
        for (const t of rotate(j.data || [], sessionSeed)) {
          addToPool(
            exploratoryPool,
            'exploratory',
            {
              id: `rec_ch_dz_${t.id}`,
              title: t.title,
              artist: t.artist?.name || 'Artist',
              album: t.album?.title,
              genre: discoveryGenre.name,
              artworkUrl: t.album?.cover_big || t.album?.cover_medium,
              durationSeconds: t.duration || 0,
            },
            `Popular in ${discoveryGenre.name}`,
            '',
          );
        }
      })(),
    ]);

    // 3. Interleave buckets according to listener maturity with strict 1-song-per-artist cap
    const picked: RecItem[] = [];
    const usedArtists = new Set<string>();
    const takeFrom = (pool: RecItem[]): RecItem | null => {
      while (pool.length > 0) {
        const item = pool.shift()!;
        const aKey = item.artist.toLowerCase();
        if (usedArtists.has(aKey)) continue;
        usedArtists.add(aKey);
        return item;
      }
      return null;
    };

    const pattern: Array<'familiar' | 'adjacent' | 'exploratory'> =
      maturity === 'established'
        ? ['adjacent', 'exploratory', 'familiar', 'adjacent', 'exploratory']
        : maturity === 'growing'
          ? ['adjacent', 'familiar', 'adjacent', 'exploratory', 'familiar']
          : ['adjacent', 'familiar', 'adjacent', 'exploratory', 'familiar'];

    let step = 0;
    while (picked.length < 18 && (familiarPool.length > 0 || adjacentPool.length > 0 || exploratoryPool.length > 0)) {
      const target = pattern[step % pattern.length];
      step += 1;
      const primary =
        target === 'familiar' ? familiarPool : target === 'adjacent' ? adjacentPool : exploratoryPool;
      const item =
        takeFrom(primary) ||
        takeFrom(adjacentPool) ||
        takeFrom(exploratoryPool) ||
        takeFrom(familiarPool);
      if (!item) break;
      picked.push(item);
    }

    res.json({
      personalized: seedArtists.length > 0 || seedGenres.length > 0,
      maturity,
      genreNeighborhood: discoveryGenre.name,
      seedArtists,
      seedGenres,
      recommendations: picked,
      mixSummary: {
        familiar: picked.filter((r) => r.bucket === 'familiar').length,
        adjacent: picked.filter((r) => r.bucket === 'adjacent').length,
        exploratory: picked.filter((r) => r.bucket === 'exploratory').length,
      },
    });
  } catch (err) {
    console.error('Recommendations error:', err);
    res.status(502).json({ error: 'Unable to generate recommendations right now.' });
  }
});

// Helper: Extract Spotify playlist ID from URL, spotify: URI, or bare ID
function extractSpotifyPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/([a-zA-Z0-9]{15,30})/i);
  if (urlMatch) return urlMatch[1];
  const uriMatch = trimmed.match(/^spotify:playlist:([a-zA-Z0-9]{15,30})$/i);
  if (uriMatch) return uriMatch[1];
  if (/^[a-zA-Z0-9]{22}$/.test(trimmed)) return trimmed;
  return null;
}

// Official Spotify Web API: List user's Spotify playlists (requires connected Spotify OAuth session)
app.get('/api/spotify/me/playlists', async (req: Request, res: Response) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({
      error: SPOTIFY_CLIENT_ID()
        ? 'Connect your Spotify account to browse your playlists.'
        : 'Spotify OAuth is not configured in Settings > Secrets.',
    });
    return;
  }

  try {
    const r = await fetch('https://api.spotify.com/v1/me/playlists?limit=50', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 401) {
      res.status(401).json({ error: 'Spotify session expired. Please reconnect your account.' });
      return;
    }
    if (!r.ok) {
      res.status(502).json({ error: 'Spotify could not load your playlists right now.' });
      return;
    }
    const j = (await r.json()) as {
      items?: Array<{
        id?: string;
        name?: string;
        description?: string;
        owner?: { display_name?: string; id?: string };
        images?: Array<{ url?: string }>;
        tracks?: { total?: number };
        public?: boolean;
      }>;
    };
    const playlists = (j.items || [])
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => ({
        id: p.id!,
        title: p.name!,
        description: decodeHtmlEntities((p.description || '').replace(/<[^>]*>/g, '')).trim(),
        owner: p.owner?.display_name || p.owner?.id || 'Spotify',
        artworkUrl: p.images?.[0]?.url,
        totalTracks: Number(p.tracks?.total) || 0,
        isPublic: Boolean(p.public),
      }));
    res.json({ playlists });
  } catch (err) {
    console.error('Spotify library playlists error:', err);
    res.status(502).json({ error: 'Unable to reach Spotify API right now.' });
  }
});

// Official Spotify Web API: Retrieve playlist details & paginated tracks preserving exact order
// (Uses official OAuth session — never scrapes Spotify HTML)
app.post('/api/spotify/playlist', requireTrustedOrigin, async (req: Request, res: Response) => {
  const rawUrl = sanitizeString(req.body?.url, 300);
  const playlistId = extractSpotifyPlaylistId(rawUrl);
  if (!playlistId) {
    res.status(400).json({ error: 'Paste a valid Spotify playlist URL or ID.' });
    return;
  }

  const configured = Boolean(SPOTIFY_CLIENT_ID() && SPOTIFY_CLIENT_SECRET());
  if (!configured) {
    res.status(503).json({
      error:
        'Spotify OAuth is not configured yet. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in Settings > Secrets to import directly through the official Spotify API.',
      code: 'SPOTIFY_NOT_CONFIGURED',
    });
    return;
  }

  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = await getValidSpotifyAccessToken(sid);
  if (!token) {
    res.status(401).json({
      error: 'Connect your Spotify account via OAuth first to import playlists through the official Spotify API.',
      code: 'SPOTIFY_NOT_CONNECTED',
    });
    return;
  }

  try {
    const metaRes = await fetch(
      `https://api.spotify.com/v1/playlists/${encodeURIComponent(playlistId)}?fields=id,name,description,owner(display_name,id),images(url),tracks(total,next,items(is_local,track(id,uri,name,duration_ms,explicit,is_local,external_ids(isrc),artists(name),album(name,images(url)))))`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(9000),
      },
    );

    if (metaRes.status === 401) {
      res.status(401).json({ error: 'Spotify session expired. Please reconnect your account.' });
      return;
    }
    if (metaRes.status === 403 || metaRes.status === 404) {
      res.status(metaRes.status).json({
        error:
          'Spotify could not access that playlist. Ensure it is public, or owned by your connected account (note: Spotify also restricts editorial algorithmic playlists in Development Mode).',
      });
      return;
    }
    if (!metaRes.ok) {
      res.status(502).json({ error: 'Spotify Web API returned an error while reading that playlist.' });
      return;
    }

    interface SpItem {
      is_local?: boolean;
      track?: {
        id?: string;
        uri?: string;
        name?: string;
        duration_ms?: number;
        explicit?: boolean;
        is_local?: boolean;
        external_ids?: { isrc?: string };
        artists?: Array<{ name?: string }>;
        album?: { name?: string; images?: Array<{ url?: string }> };
      } | null;
    }

    const data = (await metaRes.json()) as {
      id?: string;
      name?: string;
      description?: string;
      owner?: { display_name?: string; id?: string };
      images?: Array<{ url?: string }>;
      tracks?: { total?: number; next?: string | null; items?: SpItem[] };
    };

    const collected: SpItem[] = [...(data.tracks?.items || [])];
    let nextUrl = data.tracks?.next || null;
    let pages = 0;

    // Fetch up to 2 additional pages (max 300 tracks preserving exact original order)
    while (nextUrl && pages < 2 && nextUrl.startsWith('https://api.spotify.com/v1/')) {
      pages += 1;
      const pr = await fetch(nextUrl, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!pr.ok) break;
      const pj = (await pr.json()) as { items?: SpItem[]; next?: string | null };
      collected.push(...(pj.items || []));
      nextUrl = pj.next || null;
    }

    const tracks = collected.map((entry, idx) => {
      const t = entry.track;
      const unavailable = !t || !t.name || Boolean(entry.is_local || t.is_local);
      return {
        id: t?.id || `sp_${playlistId}_${idx}`,
        title: t?.name || 'Unavailable track',
        artist: (t?.artists || [])
          .map((a) => a.name)
          .filter(Boolean)
          .join(', ') || 'Unknown Artist',
        album: t?.album?.name || undefined,
        artworkUrl: t?.album?.images?.[0]?.url || data.images?.[0]?.url || undefined,
        durationSeconds: t?.duration_ms ? Math.round(t.duration_ms / 1000) : 0,
        isExplicit: Boolean(t?.explicit),
        spotifyUri: t?.uri || undefined,
        isrc: t?.external_ids?.isrc || undefined,
        orderIndex: idx,
        unavailable,
      };
    });

    res.json({
      playlistId: data.id || playlistId,
      title: data.name || 'Spotify Playlist',
      description: decodeHtmlEntities((data.description || '').replace(/<[^>]*>/g, '')).trim(),
      owner: data.owner?.display_name || data.owner?.id || 'Spotify',
      artworkUrl: data.images?.[0]?.url || undefined,
      totalTracks: Number(data.tracks?.total) || tracks.length,
      tracks,
    });
  } catch (err) {
    console.error('Spotify official playlist import error:', err);
    res.status(502).json({
      error: 'Unable to reach the official Spotify API right now.',
    });
  }
});

// Helper: Estimate audio profile from track metadata (BPM, gain, genre, duration, title hints)
// Transparently used because Spotify deprecated /audio-features for new developer apps
function deriveAudioCharacteristics(params: {
  title: string;
  genre?: string;
  bpm?: number;
  gainDb?: number;
  durationSeconds?: number;
}): { energy: number; danceability: number; acousticness: number; moodTag: string; vocalStyle: string } {
  const txt = `${params.title} ${params.genre || ''}`.toLowerCase();
  const bpm = params.bpm && params.bpm > 0 ? params.bpm : 108;
  const gain = typeof params.gainDb === 'number' ? params.gainDb : -9;

  const isAcoustic = /\b(acoustic|unplugged|piano|strings|folk|stripped|ballad|lullaby|ambient|classical|jazz)\b/.test(txt);
  const isInstrumental = /\b(instrumental|karaoke|symphony|suite|interlude|overture)\b/.test(txt);
  const isHighEnergy = /\b(dance|edm|house|techno|club|workout|remix|party|punk|metal|rock|hype)\b/.test(txt);
  const isChill = /\b(chill|lofi|lo-fi|dream|sleep|slow|reverb|late|midnight|rain|soft|bossa)\b/.test(txt);
  const isPopDance = /\b(pop|disco|funk|hip[\s-]?hop|rap|k-?pop|latin|reggaeton|afro)\b/.test(txt);

  let energy = 0.55 + Math.min(0.3, Math.max(-0.25, (bpm - 108) / 140)) + Math.min(0.15, Math.max(-0.15, (gain + 9) / 25));
  if (isHighEnergy) energy += 0.16;
  if (isAcoustic || isChill) energy -= 0.22;
  energy = Math.max(0.12, Math.min(0.98, energy));

  let danceability = 0.58 + (bpm >= 95 && bpm <= 132 ? 0.16 : -0.1);
  if (isPopDance) danceability += 0.14;
  if (isAcoustic || isInstrumental) danceability -= 0.22;
  danceability = Math.max(0.15, Math.min(0.96, danceability));

  let acousticness = isAcoustic ? 0.78 : isChill ? 0.48 : isHighEnergy ? 0.14 : 0.28;
  if (/electronic|synth|techno|edm|trap/.test(txt)) acousticness = Math.min(acousticness, 0.16);
  acousticness = Math.max(0.05, Math.min(0.95, acousticness));

  let moodTag = 'Balanced';
  if (energy >= 0.74) moodTag = 'Energetic';
  else if (isChill || energy <= 0.38) moodTag = 'Atmospheric';
  else if (acousticness >= 0.6) moodTag = 'Acoustic';
  else if (danceability >= 0.75) moodTag = 'Groove-driven';

  const vocalStyle = isInstrumental
    ? 'Instrumental'
    : /\b(rap|hip[\s-]?hop|trap)\b/.test(txt)
      ? 'Rhythmic vocal'
      : isAcoustic
        ? 'Intimate vocal'
        : 'Melodic vocal';

  return {
    energy: Number(energy.toFixed(2)),
    danceability: Number(danceability.toFixed(2)),
    acousticness: Number(acousticness.toFixed(2)),
    moodTag,
    vocalStyle,
  };
}

// Bounded TTL caches so Playlist Finder Refresh stays instant and avoids Deezer burst rate limits
const SEED_CACHE_TTL_MS = 5 * 60 * 1000;
const seedTrackLookupCache = new Map<
  string,
  { exp: number; artistId?: number; artistName?: string; trackId?: number; title?: string; duration?: number; bpm?: number; gain?: number }
>();
const seedArtistGraphCache = new Map<
  number,
  {
    exp: number;
    radio: Array<{ id?: number; title?: string; duration?: number; rank?: number; artist?: { id?: number; name?: string }; album?: { title?: string; cover_big?: string; cover_medium?: string } }>;
    related: Array<{ id?: number; name?: string; picture_big?: string; picture_medium?: string; nb_fan?: number }>;
    relatedTop: Array<{ id?: number; title?: string; duration?: number; rank?: number; artist?: { id?: number; name?: string }; album?: { title?: string; cover_big?: string; cover_medium?: string } }>;
  }
>();
const seedTrackAudioCache = new Map<number, { exp: number; bpm?: number; gain?: number }>();

function pruneSmallCache<K, V extends { exp: number }>(map: Map<K, V>, max = 180) {
  if (map.size <= max) return;
  const now = Date.now();
  for (const [k, v] of map) {
    if (v.exp < now || map.size > max) map.delete(k);
  }
}

// Chosic-style advanced multi-seed recommendation engine with BPM/audio metadata, refresh exclusion & similar artists
app.post('/api/recommendations/from-seeds', async (req: Request, res: Response) => {
  const rawSeeds = Array.isArray(req.body?.seeds) ? req.body.seeds : [];
  const mood = typeof req.body?.mood === 'string' ? req.body.mood : 'any';
  const popularity = typeof req.body?.popularity === 'string' ? req.body.popularity : 'balanced';
  const targetBpmInput = Number(req.body?.targetBpm) || 0;
  const limit = Math.min(40, Math.max(12, Number(req.body?.limit) || 24));
  const excludedKeys = new Set<string>(
    Array.isArray(req.body?.excludedKeys)
      ? req.body.excludedKeys.filter((k: unknown): k is string => typeof k === 'string')
      : [],
  );

  const seeds: Array<{ title: string; artist: string }> = rawSeeds
    .filter((s: unknown): s is { title: string; artist: string } => {
      if (!s || typeof s !== 'object') return false;
      const rec = s as Record<string, unknown>;
      return typeof rec.title === 'string' && rec.title.trim().length > 0;
    })
    .slice(0, 6)
    .map((s: { title: string; artist: string }) => ({
      title: s.title.trim().slice(0, 100),
      artist: (s.artist || '').trim().slice(0, 80),
    }));

  if (seeds.length === 0) {
    res.status(400).json({ error: 'Add at least one seed song to generate recommendations.' });
    return;
  }

  const moodTermMap: Record<string, string> = {
    upbeat: 'upbeat dance pop',
    chill: 'chill vibes indie',
    'late-night': 'late night rnb moody',
    workout: 'workout high energy',
    sad: 'sad acoustic heartbreak',
  };

  try {
    interface DzTrackLite {
      id?: number;
      title?: string;
      duration?: number;
      rank?: number;
      bpm?: number;
      gain?: number;
      artist?: { id?: number; name?: string };
      album?: { title?: string; cover_big?: string; cover_medium?: string };
    }

    interface DzArtistLite {
      id?: number;
      name?: string;
      picture_big?: string;
      picture_medium?: string;
      nb_fan?: number;
    }

    const seedNormKeys = new Set(seeds.map((s) => `${normSearchText(s.title)}::${normSearchText(s.artist)}`));
    const seedTitleNorms = new Set(seeds.map((s) => normSearchText(stripParenNoise(s.title))));
    const seedArtistIds = new Map<number, string>();
    const seedArtistNames: string[] = [];
    const seedBpms: number[] = [];
    const seedEnergies: number[] = [];
    const seedDance: number[] = [];
    const seedAcoustic: number[] = [];

    // 1. Resolve each seed song on Deezer + inspect real BPM/gain metadata (cached 5m)
    await Promise.allSettled(
      seeds.map(async (seed) => {
        const q = `${seed.artist} ${seed.title}`.trim();
        const cacheKey = q.toLowerCase();
        const cached = seedTrackLookupCache.get(cacheKey);
        if (cached && cached.exp > Date.now()) {
          if (cached.artistId && cached.artistName) {
            seedArtistIds.set(cached.artistId, cached.artistName);
            if (!seedArtistNames.includes(cached.artistName)) seedArtistNames.push(cached.artistName);
          }
          if (cached.bpm) seedBpms.push(cached.bpm);
          const chars = deriveAudioCharacteristics({
            title: cached.title || seed.title,
            bpm: cached.bpm,
            gainDb: cached.gain,
            durationSeconds: cached.duration,
          });
          seedEnergies.push(chars.energy);
          seedDance.push(chars.danceability);
          seedAcoustic.push(chars.acousticness);
          return;
        }

        const r = await fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=3`, {
          signal: AbortSignal.timeout(5500),
        });
        if (!r.ok) return;
        const j = (await r.json()) as { data?: DzTrackLite[] };
        const hit = j.data?.[0];
        if (!hit) return;
        if (hit.artist?.id && hit.artist?.name) {
          seedArtistIds.set(hit.artist.id, hit.artist.name);
          if (!seedArtistNames.includes(hit.artist.name)) seedArtistNames.push(hit.artist.name);
        }
        let bpm: number | undefined;
        let gain: number | undefined;
        if (hit.id) {
          try {
            const tr = await fetch(`https://api.deezer.com/track/${hit.id}`, {
              signal: AbortSignal.timeout(4000),
            });
            if (tr.ok) {
              const td = (await tr.json()) as DzTrackLite;
              const rawBpm = Math.round(Number(td.bpm) || 0);
              if (rawBpm >= 55 && rawBpm <= 200) {
                bpm = rawBpm;
                seedBpms.push(rawBpm);
              }
              if (typeof td.gain === 'number') gain = td.gain;
              const chars = deriveAudioCharacteristics({
                title: hit.title || seed.title,
                bpm,
                gainDb: gain,
                durationSeconds: td.duration,
              });
              seedEnergies.push(chars.energy);
              seedDance.push(chars.danceability);
              seedAcoustic.push(chars.acousticness);
            }
          } catch {
            // optional audio enrichment
          }
        }
        seedTrackLookupCache.set(cacheKey, {
          exp: Date.now() + SEED_CACHE_TTL_MS,
          artistId: hit.artist?.id,
          artistName: hit.artist?.name,
          trackId: hit.id,
          title: hit.title,
          duration: hit.duration,
          bpm,
          gain,
        });
        pruneSmallCache(seedTrackLookupCache);
      }),
    );

    const avgBpm =
      targetBpmInput >= 60 && targetBpmInput <= 190
        ? targetBpmInput
        : seedBpms.length > 0
          ? Math.round(seedBpms.reduce((a, b) => a + b, 0) / seedBpms.length)
          : 112;
    const avgEnergy =
      seedEnergies.length > 0
        ? seedEnergies.reduce((a, b) => a + b, 0) / seedEnergies.length
        : 0.58;
    const avgDance =
      seedDance.length > 0
        ? seedDance.reduce((a, b) => a + b, 0) / seedDance.length
        : 0.62;
    const avgAcoustic =
      seedAcoustic.length > 0
        ? seedAcoustic.reduce((a, b) => a + b, 0) / seedAcoustic.length
        : 0.28;

    const similarArtistsMap = new Map<
      number,
      { id: number; name: string; imageUrl?: string; fans?: number; overlap: number; matchedSeeds: Set<string> }
    >();

    const candidateMap = new Map<
      string,
      {
        id: string;
        dzId?: number;
        title: string;
        artist: string;
        album?: string;
        genre?: string;
        artworkUrl?: string;
        durationSeconds: number;
        rank: number;
        score: number;
        seedHits: Set<string>;
        isDirectSeedArtist: boolean;
      }
    >();

    const addCandidate = (t: DzTrackLite, sourceArtist: string, weight: number, isDirect: boolean) => {
      if (!t.title || !t.artist?.name) return;
      const tNorm = normSearchText(stripParenNoise(t.title));
      const aNorm = normSearchText(t.artist.name);
      const exKey = `${tNorm}::${aNorm}`;
      if (excludedKeys.has(exKey) || seedNormKeys.has(`${normSearchText(t.title)}::${aNorm}`)) return;
      if (seedTitleNorms.has(tNorm) && isDirect) return;

      const existing = candidateMap.get(exKey);
      if (existing) {
        existing.score += weight * 0.65;
        existing.seedHits.add(sourceArtist);
        if ((t.rank || 0) > existing.rank) existing.rank = t.rank || 0;
        if (!existing.artworkUrl) {
          existing.artworkUrl = t.album?.cover_big || t.album?.cover_medium;
        }
        return;
      }

      candidateMap.set(exKey, {
        id: `seed_dz_${t.id || Math.random().toString(36).slice(2, 9)}`,
        dzId: t.id,
        title: t.title.trim(),
        artist: t.artist.name.trim(),
        album: t.album?.title || undefined,
        artworkUrl: t.album?.cover_big || t.album?.cover_medium || undefined,
        durationSeconds: Number(t.duration) || 0,
        rank: Number(t.rank) || 0,
        score: weight,
        seedHits: new Set([sourceArtist]),
        isDirectSeedArtist: isDirect,
      });
    };

    // 2. Pull Deezer artist radio + related artists (cached 5m for instant multi-refresh)
    const artistEntries = Array.from(seedArtistIds.entries()).slice(0, 5);
    await Promise.allSettled(
      artistEntries.map(async ([artistId, artistName]) => {
        let graph = seedArtistGraphCache.get(artistId);
        if (!graph || graph.exp <= Date.now()) {
          const [radioRes, relRes] = await Promise.allSettled([
            fetch(`https://api.deezer.com/artist/${artistId}/radio?limit=30`, {
              signal: AbortSignal.timeout(5500),
            }),
            fetch(`https://api.deezer.com/artist/${artistId}/related?limit=12`, {
              signal: AbortSignal.timeout(5500),
            }),
          ]);

          const radio: DzTrackLite[] =
            radioRes.status === 'fulfilled' && radioRes.value.ok
              ? ((await radioRes.value.json()) as { data?: DzTrackLite[] }).data || []
              : [];
          const related: DzArtistLite[] =
            relRes.status === 'fulfilled' && relRes.value.ok
              ? (((await relRes.value.json()) as { data?: DzArtistLite[] }).data || []).slice(0, 10)
              : [];

          const relatedTop: DzTrackLite[] = [];
          await Promise.allSettled(
            related.slice(0, 7).map(async (relArtist) => {
              if (!relArtist.id) return;
              const tr = await fetch(`https://api.deezer.com/artist/${relArtist.id}/top?limit=8`, {
                signal: AbortSignal.timeout(5000),
              });
              if (!tr.ok) return;
              const tj = (await tr.json()) as { data?: DzTrackLite[] };
              relatedTop.push(...(tj.data || []));
            }),
          );

          if (radio.length > 0 || related.length > 0) {
            graph = { exp: Date.now() + SEED_CACHE_TTL_MS, radio, related, relatedTop };
            seedArtistGraphCache.set(artistId, graph);
            pruneSmallCache(seedArtistGraphCache);
          }
        }

        if (!graph) return;
        for (const t of graph.radio) {
          addCandidate(t, artistName, 36, normSearchText(t.artist?.name || '') === normSearchText(artistName));
        }
        for (const ra of graph.related) {
          if (!ra.id || !ra.name || seedArtistIds.has(ra.id)) continue;
          const prev = similarArtistsMap.get(ra.id);
          if (prev) {
            prev.overlap += 1;
            prev.matchedSeeds.add(artistName);
          } else {
            similarArtistsMap.set(ra.id, {
              id: ra.id,
              name: ra.name,
              imageUrl: ra.picture_big || ra.picture_medium,
              fans: ra.nb_fan,
              overlap: 1,
              matchedSeeds: new Set([artistName]),
            });
          }
        }
        for (const t of graph.relatedTop) {
          addCandidate(t, artistName, 28, false);
        }
      }),
    );

    // 3. Optional mood blend search + guaranteed same-genre fallback so Playlist Finder always returns a full playable list
    const moodQuery = moodTermMap[mood];
    if (moodQuery) {
      try {
        const anchor = seedArtistNames[0] || seeds[0].artist || '';
        const mr = await fetch(
          `https://api.deezer.com/search/track?q=${encodeURIComponent(`${moodQuery} ${anchor}`.trim())}&limit=18`,
          { signal: AbortSignal.timeout(5500) },
        );
        if (mr.ok) {
          const mj = (await mr.json()) as { data?: DzTrackLite[] };
          for (const t of mj.data || []) {
            if (isNoisyRemixOrEdit(t.title || '', seeds[0].title)) continue;
            addCandidate(t, `${mood} vibe`, 22, false);
          }
        }
      } catch {
        // optional enhancement
      }
    }

    if (candidateMap.size < limit) {
      try {
        const anchorQ = `${seeds[0].artist} ${stripParenNoise(seeds[0].title)}`.trim();
        const itRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(anchorQ)}&entity=song&limit=2`,
          { signal: AbortSignal.timeout(4000) },
        );
        const itGenre = itRes.ok
          ? ((await itRes.json()) as { results?: Array<{ primaryGenreName?: string }> }).results?.[0]
              ?.primaryGenreName || ''
          : '';
        const genreDef = resolveGenreFromMetadata(itGenre) || findGenreById('pop')!;
        const chartId = genreDef.deezerGenreId || 132;
        const cr = await fetch(`https://api.deezer.com/chart/${chartId}/tracks?limit=30`, {
          signal: AbortSignal.timeout(4500),
        });
        if (cr.ok) {
          const cj = (await cr.json()) as { data?: DzTrackLite[] };
          for (const t of cj.data || []) {
            if (isNoisyRemixOrEdit(t.title || '', seeds[0].title)) continue;
            addCandidate(t, genreDef.name, 16, false);
          }
        }
      } catch {
        // fallback best-effort
      }
    }

    // 4. Score by multi-seed overlap + popularity balance, diversify artists
    const scored = Array.from(candidateMap.values()).map((c) => {
      let total = c.score + Math.min(30, (c.seedHits.size - 1) * 15);
      const popScore = Math.min(1, c.rank / 900000);
      if (popularity === 'hits') total += popScore * 26;
      else if (popularity === 'deep-cuts') total += (1 - popScore) * 28;
      else total += popScore > 0.15 && popScore < 0.85 ? 12 : 4;

      if (c.isDirectSeedArtist) total -= 8;
      return { ...c, total };
    });

    scored.sort((a, b) => b.total - a.total);

    const perArtistCount = new Map<string, number>();
    const prePicked: typeof scored = [];
    for (const item of scored) {
      const aNorm = normSearchText(item.artist);
      const count = perArtistCount.get(aNorm) || 0;
      if (count >= 2) continue;
      perArtistCount.set(aNorm, count + 1);
      prePicked.push(item);
      if (prePicked.length >= limit) break;
    }

    // 5. Enrich picked tracks with real Deezer BPM/gain metadata (cached 5m)
    const enrichedDetails = new Map<number, { bpm?: number; gain?: number }>();
    await Promise.allSettled(
      prePicked.slice(0, 12).map(async (p) => {
        if (!p.dzId) return;
        const cachedAudio = seedTrackAudioCache.get(p.dzId);
        if (cachedAudio && cachedAudio.exp > Date.now()) {
          enrichedDetails.set(p.dzId, { bpm: cachedAudio.bpm, gain: cachedAudio.gain });
          return;
        }
        const tr = await fetch(`https://api.deezer.com/track/${p.dzId}`, {
          signal: AbortSignal.timeout(3200),
        });
        if (!tr.ok) return;
        const td = (await tr.json()) as { bpm?: number; gain?: number };
        const entry = {
          bpm: td.bpm && td.bpm >= 55 && td.bpm <= 200 ? Math.round(td.bpm) : undefined,
          gain: typeof td.gain === 'number' ? td.gain : undefined,
        };
        enrichedDetails.set(p.dzId, entry);
        seedTrackAudioCache.set(p.dzId, { exp: Date.now() + SEED_CACHE_TTL_MS, ...entry });
        pruneSmallCache(seedTrackAudioCache);
      }),
    );

    const finalScored = prePicked.map((p) => {
      const meta = p.dzId ? enrichedDetails.get(p.dzId) : undefined;
      const chars = deriveAudioCharacteristics({
        title: p.title,
        genre: p.genre,
        bpm: meta?.bpm,
        gainDb: meta?.gain,
        durationSeconds: p.durationSeconds,
      });
      // Boost tracks with matching BPM proximity when detected
      let tempoBonus = 0;
      if (meta?.bpm && avgBpm) {
        const diff = Math.abs(meta.bpm - avgBpm);
        tempoBonus = diff <= 12 ? 12 : diff <= 25 ? 6 : 0;
      }
      return { ...p, total: p.total + tempoBonus, bpm: meta?.bpm, chars };
    });

    finalScored.sort((a, b) => b.total - a.total);
    const maxTotal = Math.max(1, finalScored[0]?.total || 1);

    const recommendations = finalScored.map((p) => {
      const hits = Array.from(p.seedHits).filter((h) => !h.endsWith(' vibe')).slice(0, 2);
      const moodLabel = mood !== 'any' ? `${mood.replace('-', ' ')} mood` : '';
      let reason = 'Matches your seed songs';
      if (hits.length >= 2) reason = `Matches ${hits[0]} & ${hits[1]}`;
      else if (hits.length === 1) reason = `Inspired by ${hits[0]}`;
      else if (moodLabel) reason = `Selected for ${moodLabel}`;
      if (p.bpm) reason += ` · ${p.bpm} BPM`;
      const pct = Math.min(99, Math.max(66, Math.round(66 + (p.total / maxTotal) * 32)));
      return {
        id: p.id,
        title: p.title,
        artist: p.artist,
        album: p.album,
        genre: p.genre,
        artworkUrl: p.artworkUrl,
        durationSeconds: p.durationSeconds,
        matchScore: pct,
        reason,
        popularity: p.rank,
        bpm: p.bpm,
        moodTag: p.chars.moodTag,
        vocalStyle: p.chars.vocalStyle,
      };
    });

    const similarArtists = Array.from(similarArtistsMap.values())
      .sort((a, b) => b.overlap - a.overlap || (b.fans || 0) - (a.fans || 0))
      .slice(0, 8)
      .map((a) => ({
        id: `dz_art_${a.id}`,
        deezerId: a.id,
        name: a.name,
        imageUrl: a.imageUrl,
        fans: a.fans,
        reason: `Similar to ${Array.from(a.matchedSeeds).slice(0, 2).join(' & ')}`,
      }));

    const lead = seedArtistNames.slice(0, 2).join(' & ') || seeds[0].title;
    const moodPrefix = mood !== 'any' ? `${mood.charAt(0).toUpperCase() + mood.slice(1).replace('-', ' ')} ` : '';
    res.json({
      playlistTitle: `${moodPrefix}${lead} Radio`,
      seedArtists: seedArtistNames,
      seedProfile: {
        avgBpm,
        bpmDetectedCount: seedBpms.length,
        energy: Number(avgEnergy.toFixed(2)),
        danceability: Number(avgDance.toFixed(2)),
        acousticness: Number(avgAcoustic.toFixed(2)),
      },
      similarArtists,
      recommendations,
    });
  } catch (err) {
    console.error('Seed recommendations error:', err);
    res.status(502).json({ error: 'Unable to build playlist recommendations right now.' });
  }
});

// Lightweight BPM / tempo lookup for beat-reactive Stage visuals
app.get('/api/tracks/tempo', async (req: Request, res: Response) => {
  const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 100) : '';
  const genre = typeof req.query.genre === 'string' ? req.query.genre.trim().toLowerCase() : '';

  const fallbackBpm = (() => {
    if (/hip[\s-]?hop|rap|trap/.test(genre)) return 94;
    if (/r&b|soul|neo[\s-]?soul/.test(genre)) return 88;
    if (/electronic|dance|edm|house|techno/.test(genre)) return 126;
    if (/rock|punk|metal|alt/.test(genre)) return 122;
    if (/jazz|blues|ambient|classical|acoustic|folk/.test(genre)) return 80;
    if (/k-?pop|pop/.test(genre)) return 118;
    return 108;
  })();

  if (!title) {
    res.json({ bpm: fallbackBpm, source: 'estimated' });
    return;
  }

  const cacheKey = `tempo_v1:${artist.toLowerCase()}::${title.toLowerCase()}`;
  const cached = getCached<{ bpm: number; source: 'detected' | 'estimated' }>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const q = `${artist} ${stripParenNoise(title)}`.trim();
    const sr = await fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=1`, {
      signal: AbortSignal.timeout(4000),
    });
    if (sr.ok) {
      const sj = (await sr.json()) as { data?: Array<{ id?: number }> };
      const id = sj.data?.[0]?.id;
      if (id) {
        const tr = await fetch(`https://api.deezer.com/track/${id}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (tr.ok) {
          const tj = (await tr.json()) as { bpm?: number };
          const bpm = Math.round(Number(tj.bpm) || 0);
          if (bpm >= 55 && bpm <= 200) {
            const payload = { bpm, source: 'detected' as const };
            setCached(cacheKey, payload, 24 * 60 * 60 * 1000);
            res.json(payload);
            return;
          }
        }
      }
    }
  } catch {
    // use genre estimate below
  }

  const fallback = { bpm: fallbackBpm, source: 'estimated' as const };
  setCached(cacheKey, fallback, 6 * 60 * 60 * 1000);
  res.json(fallback);
});

// Genuine CORS-enabled 30s studio MP3 preview URL from Deezer for real Web Audio FFT spectrum analysis
app.get('/api/tracks/preview', async (req: Request, res: Response) => {
  const title = typeof req.query.title === 'string' ? req.query.title.trim().slice(0, 120) : '';
  const artist = typeof req.query.artist === 'string' ? req.query.artist.trim().slice(0, 100) : '';
  if (!title) {
    res.status(400).json({ error: 'Track title required.' });
    return;
  }

  const cacheKey = `preview_v1:${artist.toLowerCase()}::${title.toLowerCase()}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  try {
    const q = `${artist} ${stripParenNoise(title)}`.trim();
    const sr = await fetch(`https://api.deezer.com/search/track?q=${encodeURIComponent(q)}&limit=5`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!sr.ok) {
      res.json({ previewUrl: null, source: null });
      return;
    }
    const sj = (await sr.json()) as {
      data?: Array<{
        id?: number;
        title?: string;
        duration?: number;
        preview?: string;
        artist?: { name?: string };
      }>;
    };
    const items = sj.data || [];
    const targetTitle = normSearchText(stripParenNoise(title));
    const targetArtist = normSearchText(artist);
    const best =
      items.find(
        (t) =>
          t.preview &&
          normSearchText(stripParenNoise(t.title || '')) === targetTitle &&
          (!targetArtist || normSearchText(t.artist?.name || '').includes(targetArtist.slice(0, 4))),
      ) || items.find((t) => Boolean(t.preview));

    if (!best?.preview) {
      res.json({ previewUrl: null, source: null });
      return;
    }

    let bpm: number | undefined;
    if (best.id) {
      try {
        const tr = await fetch(`https://api.deezer.com/track/${best.id}`, {
          signal: AbortSignal.timeout(3000),
        });
        if (tr.ok) {
          const td = (await tr.json()) as { bpm?: number };
          const rawBpm = Math.round(Number(td.bpm) || 0);
          if (rawBpm >= 55 && rawBpm <= 200) bpm = rawBpm;
        }
      } catch {
        // optional
      }
    }

    const payload = {
      previewUrl: best.preview,
      bpm: bpm ?? null,
      title: best.title || title,
      artist: best.artist?.name || artist,
      durationSeconds: Number(best.duration) || 0,
      source: 'deezer',
    };
    setCached(cacheKey, payload, 15 * 60 * 1000);
    res.json(payload);
  } catch {
    res.json({ previewUrl: null, source: null });
  }
});

// Strict allowlisted image proxy enabling CORS-clean dominant color extraction in the browser canvas
const ARTWORK_ALLOWED_HOSTS = [
  'mzstatic.com',
  'dzcdn.net',
  'ytimg.com',
  'img.youtube.com',
  'googleusercontent.com',
  'ggpht.com',
  'scdn.co',
  'spotifycdn.com',
  'discogs.com',
];

function isAllowedArtworkUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    const ok = ARTWORK_ALLOWED_HOSTS.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
    return ok ? parsed : null;
  } catch {
    return null;
  }
}

app.get('/api/artwork-proxy', async (req: Request, res: Response) => {
  const rawUrl = sanitizeString(req.query.url, 600);
  let targetUrl = isAllowedArtworkUrl(rawUrl);
  if (!targetUrl) {
    res.status(400).json({ error: 'Unsupported artwork URL' });
    return;
  }
  try {
    // Follow up to 2 redirects manually so an allowed CDN cannot redirect to a private/metadata host
    let upstream: globalThis.Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      upstream = await fetchWithResilience(targetUrl.toString(), {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CANTO/1.0)',
          Accept: 'image/*',
        },
        redirect: 'manual',
        timeoutMs: 5500,
        retries: hop === 0 ? 1 : 0,
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location');
        if (!location) {
          res.status(502).end();
          return;
        }
        const resolved = new URL(location, targetUrl).toString();
        const safeRedirect = isAllowedArtworkUrl(resolved);
        if (!safeRedirect) {
          res.status(400).json({ error: 'Blocked redirect to unsupported artwork host' });
          return;
        }
        targetUrl = safeRedirect;
        continue;
      }
      break;
    }

    if (!upstream || !upstream.ok) {
      res.status(502).end();
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.toLowerCase().startsWith('image/')) {
      res.status(415).end();
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length === 0 || buf.length > 2 * 1024 * 1024) {
      res.status(413).end();
      return;
    }
    res.setHeader('Content-Type', contentType);
    // Restrict cross-origin canvas access to the requesting app origin rather than wildcard '*'
    if (isAllowedRequestOrigin(req.headers.origin)) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin!);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'soundline-disable-client-hmr-ws',
          enforce: 'post',
          transform(code, id) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
              let next = code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR WebSocket disabled in middleware mode */'
              );
              next = next.replace(
                'ws.send(JSON.stringify(data));',
                'ws?.send(JSON.stringify(data));'
              );
              if (next !== code) return next;
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CANTO server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
