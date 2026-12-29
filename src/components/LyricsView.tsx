import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  Disc3,
  ExternalLink,
  Loader2,
  Music2,
  SlidersHorizontal,
} from 'lucide-react';
import type { LyricsResponse, Track } from '../types';
import { cachedFetchJson } from '../lib/apiClient';
import { safeExternalUrl } from '../lib/safeUrl';

const OFFSET_STORAGE_KEY = 'soundline_lyric_offsets_v1';
let offsetCache: Record<string, number> | null = null;

function readStoredOffsets(): Record<string, number> {
  if (offsetCache) return offsetCache;
  try {
    const raw = window.localStorage.getItem(OFFSET_STORAGE_KEY);
    if (!raw) {
      offsetCache = {};
      return offsetCache;
    }
    const parsed = JSON.parse(raw) as unknown;
    offsetCache = parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
    return offsetCache;
  } catch {
    offsetCache = {};
    return offsetCache;
  }
}

function writeStoredOffset(key: string, value: number) {
  try {
    const current = { ...readStoredOffsets() };
    if (Math.abs(value) < 0.01) delete current[key];
    else current[key] = Number(value.toFixed(2));
    offsetCache = current;
    window.localStorage.setItem(OFFSET_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
}

interface LyricsViewProps {
  track: Track | null;
  currentTime: number;
  onSeek: (seconds: number) => void;
  compact?: boolean;
  activeVideoId?: string | null;
  playbackDuration?: number;
  mediaType?: 'audio' | 'video';
  onSwitchToAudio?: () => void;
}

export function LyricsView({
  track,
  currentTime,
  onSeek,
  compact = false,
  activeVideoId,
  playbackDuration = 0,
  mediaType = 'audio',
  onSwitchToAudio,
}: LyricsViewProps) {
  const [lyrics, setLyrics] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoScroll, setAutoScroll] = useState(true);
  const [forcePlain, setForcePlain] = useState(false);
  const [offsetOpen, setOffsetOpen] = useState(false);
  const [syncOffset, setSyncOffset] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const programmaticScrollRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);

  const offsetKey = track ? `${track.id}:${activeVideoId || 'default'}` : '';

  // Bucket active player duration to 5s steps so initial player metadata jitter doesn't re-fetch constantly
  const videoDurBucket =
    playbackDuration > 15 ? Math.round(playbackDuration / 5) * 5 : 0;

  // Restore saved manual sync offset whenever track or active media version changes
  useEffect(() => {
    if (!offsetKey) {
      setSyncOffset(0);
      return;
    }
    const stored = readStoredOffsets()[offsetKey];
    setSyncOffset(typeof stored === 'number' && Number.isFinite(stored) ? stored : 0);
    setForcePlain(false);
  }, [offsetKey]);

  // Immediately clear stale lyrics and re-verify when track, version, or mediaType changes
  useEffect(() => {
    if (!track) {
      setLyrics(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLyrics(null);
    setLoading(true);
    setError(null);
    setAutoScroll(true);

    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      mediaType,
    });
    if (track.durationSeconds > 0) {
      params.set('duration', String(Math.round(track.durationSeconds)));
    }
    if (videoDurBucket > 0) {
      params.set('videoDuration', String(videoDurBucket));
    }
    if (activeVideoId) {
      params.set('videoId', activeVideoId);
    }

    const controller = new AbortController();
    cachedFetchJson<LyricsResponse>(`/api/lyrics?${params.toString()}`, {
      ttlMs: 10 * 60_000,
      timeoutMs: 9000,
      retries: 1,
      signal: controller.signal,
    })
      .then((data) => {
        if (cancelled || controller.signal.aborted) return;
        if (!data) {
          setError('Unable to load lyrics right now.');
          setLyrics(null);
        } else {
          setLyrics(data);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) {
          setError('Unable to load lyrics right now.');
          setLyrics(null);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [track?.id, track?.title, track?.artist, track?.durationSeconds, activeVideoId, mediaType, videoDurBucket]);

  const applyOffsetDelta = (delta: number | 'reset') => {
    if (!offsetKey) return;
    setSyncOffset((prev) => {
      const next = delta === 'reset' ? 0 : Math.max(-30, Math.min(30, Number((prev + delta).toFixed(2))));
      writeStoredOffset(offsetKey, next);
      return next;
    });
  };

  // Compute active line index using playback time adjusted by user's sync offset
  const showSynced = Boolean(lyrics?.synced && !forcePlain && lyrics.lines.length > 0);
  const adjustedTime = currentTime - syncOffset;

  const activeIndex = useMemo(() => {
    if (!showSynced || !lyrics) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (adjustedTime + 0.12 >= lyrics.lines[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [showSynced, lyrics, adjustedTime]);

  // Auto-scroll smoothly when active line changes (only if user hasn't scrolled manually)
  useEffect(() => {
    if (!autoScroll || activeIndex < 0) return;
    const container = containerRef.current;
    const el = lineRefs.current.get(activeIndex);
    if (!container || !el) return;

    const targetTop = el.offsetTop - container.clientHeight * 0.36 + el.clientHeight / 2;
    programmaticScrollRef.current = true;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });

    const t = window.setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 520);
    return () => window.clearTimeout(t);
  }, [activeIndex, autoScroll]);

  const handleManualScroll = () => {
    if (programmaticScrollRef.current || !showSynced) return;
    setAutoScroll(false);
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
  };

  const handleResumeSync = () => {
    setAutoScroll(true);
    const container = containerRef.current;
    const el = lineRefs.current.get(activeIndex);
    if (container && el) {
      const targetTop = el.offsetTop - container.clientHeight * 0.36 + el.clientHeight / 2;
      programmaticScrollRef.current = true;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      window.setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 520);
    }
  };

  if (!track) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <Music2 size={28} className="mb-3 text-zinc-600" aria-hidden="true" />
        <p className="text-sm font-medium text-zinc-300">No track playing</p>
        <p className="mt-1 text-xs text-zinc-500">Select a song to view verified synchronized lyrics.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <Loader2 size={22} className="animate-spin text-[#EE8AAE]" aria-hidden="true" />
        <p className="text-xs text-zinc-400">Verifying lyrics for {track.title}...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <p className="text-sm font-medium text-zinc-200">Lyrics unavailable</p>
        <p className="mt-1 text-xs text-zinc-400">{error}</p>
      </div>
    );
  }

  if (!lyrics || !lyrics.found) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center">
        <Music2 size={28} className="mb-3 text-zinc-600" aria-hidden="true" />
        <p className="text-sm font-semibold text-zinc-200">
          {lyrics?.instrumental ? 'Instrumental track' : 'No verified lyrics found'}
        </p>
        <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-400">
          {lyrics?.instrumental
            ? 'This song is marked as instrumental and does not contain lyrics.'
            : 'We could not verify matching lyrics for this exact song and artist yet.'}
        </p>
        {safeExternalUrl(lyrics?.geniusUrl) && (
          <a
            href={safeExternalUrl(lyrics?.geniusUrl)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[#F9B4CB] hover:underline"
          >
            <span>View on Genius</span>
            <ExternalLink size={12} />
          </a>
        )}
      </div>
    );
  }

  const formattedOffset = `${syncOffset > 0 ? '+' : ''}${syncOffset.toFixed(1)}s`;

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* Header status + sync controls toggle */}
      <div className="mb-2.5 flex shrink-0 items-center justify-between gap-2 border-b border-[#EE8AAE]/12 pb-2.5 text-xs text-[#C2A6AB]">
        <span className="truncate">
          {showSynced ? 'Synced lyrics' : 'Plain lyrics'} · {lyrics.source || 'LRCLIB'}
          {syncOffset !== 0 && showSynced ? ` · ${formattedOffset}` : ''}
        </span>
        <div className="flex shrink-0 items-center gap-2.5">
          {lyrics.synced && (
            <button
              type="button"
              onClick={() => setOffsetOpen((v) => !v)}
              title="Adjust lyrics timing offset"
              aria-label="Adjust lyrics timing offset"
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                offsetOpen || syncOffset !== 0 || lyrics.durationMismatch
                  ? 'bg-[#EE8AAE]/14 text-[#F9B4CB]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <SlidersHorizontal size={11} />
              <span>Sync</span>
            </button>
          )}
          {safeExternalUrl(lyrics.geniusUrl) && (
            <a
              href={safeExternalUrl(lyrics.geniusUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-zinc-300 hover:text-white whitespace-nowrap shrink-0"
            >
              <span>Genius</span>
              <ExternalLink size={11} />
            </a>
          )}
        </div>
      </div>

      {/* Sync mismatch / version note banner */}
      {lyrics.syncNote && (
        <div className="mb-2.5 shrink-0 rounded-lg border border-[#EE8AAE]/28 bg-[#EE8AAE]/10 p-2.5 text-[11px] leading-relaxed text-zinc-200">
          <div className="flex items-start gap-2">
            <AlertCircle size={13} className="mt-0.5 shrink-0 text-[#F9B4CB]" />
            <div className="min-w-0 flex-1">
              <p>{lyrics.syncNote}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3">
                {mediaType === 'video' && onSwitchToAudio && (
                  <button
                    type="button"
                    onClick={onSwitchToAudio}
                    className="inline-flex items-center gap-1 font-semibold text-[#F9B4CB] hover:underline"
                  >
                    <Disc3 size={11} />
                    <span>Switch to Official Audio</span>
                  </button>
                )}
                {lyrics.synced && lyrics.plainLyrics && (
                  <button
                    type="button"
                    onClick={() => setForcePlain((v) => !v)}
                    className="font-medium text-zinc-300 hover:text-white hover:underline"
                  >
                    {forcePlain ? 'Try synced mode' : 'Show plain text'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manual Sync Offset Bar */}
      {lyrics.synced && (offsetOpen || lyrics.durationMismatch) && !forcePlain && (
        <div className="soundline-surface-soft mb-2.5 flex shrink-0 items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[11px]">
          <span className="text-[#C2A6AB]">Timing</span>
          <div className="flex items-center gap-1 font-mono tabular-nums">
            <button
              type="button"
              onClick={() => applyOffsetDelta(-2)}
              className="rounded px-1.5 py-0.5 text-[#C3CADB] hover:bg-[#EE8AAE]/12 hover:text-[#F4F6FB]"
            >
              -2s
            </button>
            <button
              type="button"
              onClick={() => applyOffsetDelta(-0.5)}
              className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-white/[0.08] hover:text-white"
            >
              -0.5s
            </button>
            <button
              type="button"
              onClick={() => applyOffsetDelta('reset')}
              className={`rounded px-1.5 py-0.5 ${
                syncOffset !== 0 ? 'bg-[#EE8AAE]/18 text-[#F9B4CB]' : 'text-zinc-400'
              }`}
              title="Reset timing offset to 0s"
            >
              {syncOffset === 0 ? '0s' : formattedOffset}
            </button>
            <button
              type="button"
              onClick={() => applyOffsetDelta(0.5)}
              className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-white/[0.08] hover:text-white"
            >
              +0.5s
            </button>
            <button
              type="button"
              onClick={() => applyOffsetDelta(2)}
              className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-white/[0.08] hover:text-white"
            >
              +2s
            </button>
          </div>
        </div>
      )}

      {/* Scrollable lyric lines */}
      <div
        ref={containerRef}
        onScroll={handleManualScroll}
        onWheel={handleManualScroll}
        onTouchStart={handleManualScroll}
        className="soundline-scroll relative flex-1 overflow-y-auto pr-2 pb-16"
      >
        {showSynced && lyrics.lines.length > 0 ? (
          <div className="space-y-2.5 py-3">
            {lyrics.lines.map((line, i) => {
              const isActive = i === activeIndex;
              const isPast = activeIndex >= 0 && i < activeIndex;
              return (
                <button
                  key={`${line.time}_${i}`}
                  ref={(el) => {
                    if (el) lineRefs.current.set(i, el);
                    else lineRefs.current.delete(i);
                  }}
                  type="button"
                  onClick={() => {
                    onSeek(Math.max(0, line.time + syncOffset));
                    setAutoScroll(true);
                  }}
                  className={`block w-full rounded-lg px-3 py-1.5 text-left transition-all duration-150 ${
                    compact ? 'text-[16px] leading-snug' : 'text-2xl leading-snug'
                  } ${
                    isActive
                      ? 'soundline-active-row font-bold text-[#F3DE84]'
                      : isPast
                        ? 'font-medium text-[#C2A6AB]/70 hover:text-[#FBF0F2]'
                        : 'font-medium text-[#5E687E] hover:text-[#FBF0F2]'
                  }`}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className={`whitespace-pre-wrap py-3 leading-relaxed text-[#F2DFE2] ${
              compact ? 'text-[14px]' : 'text-lg'
            }`}
          >
            {lyrics.plainLyrics}
          </div>
        )}
      </div>

      {/* Floating Resume Sync button when user manually scrolls */}
      {showSynced && !autoScroll && (
        <button
          type="button"
          onClick={handleResumeSync}
          className="soundline-play-btn absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold"
        >
          <ArrowDownToLine size={13} />
          <span>Resume sync</span>
        </button>
      )}
    </div>
  );
}
