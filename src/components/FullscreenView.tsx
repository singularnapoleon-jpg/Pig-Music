import React, { useMemo } from 'react';
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Music2,
  Film,
  Subtitles,
  Sparkles,
  Tv,
  Heart,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  FullscreenFormatMode,
  LyricLine,
  Track,
} from '../types';
import { formatDuration as formatTime } from '../lib/youtube';

interface FullscreenViewProps {
  open: boolean;
  onClose: () => void;
  currentTrack: Track | null;
  artworkUrl?: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isLiked: boolean;
  formatMode: FullscreenFormatMode;
  onFormatModeChange: (mode: FullscreenFormatMode) => void;
  onLaunchStage: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (sec: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleLike: () => void;
  syncedLines: LyricLine[];
  plainLyrics?: string | null;
  lyricsLoading?: boolean;
  hasVideoMatch?: boolean;
  videoNode?: React.ReactNode;
}

const FORMAT_OPTIONS: Array<{
  id: FullscreenFormatMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'audio', label: 'Standard audio', icon: Music2 },
  { id: 'music-video', label: 'Music video', icon: Film },
  { id: 'lyrics-overlay', label: 'Lyrics overlay', icon: Subtitles },
  { id: 'lyrics-video', label: 'Lyrics video', icon: Sparkles },
];

export const FullscreenView: React.FC<FullscreenViewProps> = ({
  open,
  onClose,
  currentTrack,
  artworkUrl,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  isLiked,
  formatMode,
  onFormatModeChange,
  onLaunchStage,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleLike,
  syncedLines,
  plainLyrics,
  lyricsLoading = false,
  hasVideoMatch = false,
}) => {
  const activeLyricIndex = useMemo(() => {
    if (!syncedLines.length) return -1;
    let idx = -1;
    for (let i = 0; i < syncedLines.length; i++) {
      if (currentTime >= syncedLines[i].time - 0.15) idx = i;
      else break;
    }
    return idx;
  }, [syncedLines, currentTime]);

  if (!open || !currentTrack) return null;

  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const showLyricsPane = formatMode === 'lyrics-overlay' || formatMode === 'lyrics-video';
  const showVideoBanner = formatMode === 'music-video' || formatMode === 'lyrics-video';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#09090d] text-white"
      role="dialog"
      aria-label="Fullscreen player"
    >
      {/* Ambient blurred artwork backdrop */}
      {artworkUrl && (
        <div
          className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center opacity-35 blur-3xl transition-all duration-700"
          style={{ backgroundImage: `url(${artworkUrl})` }}
        />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#09090d]/72 via-[#09090d]/58 to-[#09090d]/94" />

      {/* Header bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-black/35 text-white/80 hover:bg-white/12 hover:text-white transition-colors"
            title="Exit Fullscreen (Esc)"
          >
            <ChevronDown className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="text-[10px] font-medium tracking-[0.18em] uppercase text-[#e5c07b]/85">
              Fullscreen Listening
            </div>
            <div className="truncate text-xs text-white/55">
              {currentTrack.album || 'Single'} · {FORMAT_OPTIONS.find((o) => o.id === formatMode)?.label}
            </div>
          </div>
        </div>

        {/* Format switcher lives strictly inside Fullscreen (hidden during normal browse playback) */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-white/12 bg-black/40 p-1 backdrop-blur-xl">
          {FORMAT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = formatMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFormatModeChange(opt.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[#e5c07b] text-[#111014]'
                    : 'text-white/65 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onLaunchStage}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#FFD400]/45 bg-[#FFD400]/12 px-3.5 py-2 text-xs font-semibold text-[#FFD400] hover:bg-[#FFD400]/22 transition-colors"
          title="Switch to music video Stage mode"
        >
          <Tv className="h-3.5 w-3.5" />
          Stage
        </button>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex flex-1 min-h-0 items-center justify-center px-6 py-4">
        <div
          className={`flex w-full max-w-5xl items-center justify-center gap-10 ${
            showLyricsPane ? 'flex-col lg:flex-row' : 'flex-col'
          }`}
        >
          {/* Artwork / video card */}
          <div className="flex flex-col items-center">
            <div className="relative aspect-square w-64 sm:w-80 lg:w-[340px] overflow-hidden rounded-3xl border border-white/15 bg-[#121218] shadow-[0_32px_90px_rgba(0,0,0,0.65)]">
              {artworkUrl ? (
                <img
                  src={artworkUrl}
                  alt={currentTrack.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-white/30">
                  <Music2 className="h-16 w-16" />
                </div>
              )}

              {showVideoBanner && (
                <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-2xl border border-white/15 bg-black/70 px-3 py-2 backdrop-blur-md">
                  <span className="text-[11px] text-white/85">
                    {hasVideoMatch ? 'Video stream ready' : 'Finding best video stream…'}
                  </span>
                  <button
                    type="button"
                    onClick={onLaunchStage}
                    className="rounded-full bg-[#e5c07b] px-2.5 py-1 text-[10.5px] font-semibold text-[#111014] hover:bg-[#f0d093] transition-colors"
                  >
                    Open Stage 16:9
                  </button>
                </div>
              )}
            </div>

            {!showLyricsPane && (
              <div className="mt-7 max-w-lg text-center">
                <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                  {currentTrack.title}
                </h1>
                <p className="mt-1.5 text-base text-white/65">{currentTrack.artist}</p>
              </div>
            )}
          </div>

          {/* Lyrics Pane */}
          {showLyricsPane && (
            <div className="flex max-h-[54vh] w-full max-w-lg flex-col">
              <div className="mb-4">
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  {currentTrack.title}
                </h1>
                <p className="text-sm text-white/60">{currentTrack.artist}</p>
              </div>

              <div className="flex-1 overflow-y-auto pr-2 space-y-3">
                {lyricsLoading && (
                  <p className="text-sm text-white/45">Loading lyrics…</p>
                )}
                {!lyricsLoading && syncedLines.length > 0 && (
                  syncedLines.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    const isPast = idx < activeLyricIndex;
                    return (
                      <button
                        key={`${line.time}-${idx}`}
                        type="button"
                        onClick={() => onSeek(line.time)}
                        className={`block w-full text-left transition-all duration-300 ${
                          isActive
                            ? 'text-2xl font-semibold text-[#f5dfb3] leading-snug'
                            : isPast
                              ? 'text-base text-white/40 hover:text-white/75'
                              : 'text-base text-white/60 hover:text-white'
                        }`}
                      >
                        {line.text || '♪'}
                      </button>
                    );
                  })
                )}
                {!lyricsLoading && syncedLines.length === 0 && plainLyrics && (
                  <div className="whitespace-pre-line text-base leading-relaxed text-white/75">
                    {plainLyrics}
                  </div>
                )}
                {!lyricsLoading && syncedLines.length === 0 && !plainLyrics && (
                  <p className="text-sm text-white/45">
                    No lyrics available for this track yet.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Transport */}
      <div className="relative z-10 mx-auto w-full max-w-3xl px-6 pb-8 pt-2">
        {/* Progress bar */}
        <div className="mb-4 flex items-center gap-3">
          <span className="w-10 text-right text-[11px] tabular-nums text-white/55">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.5}
            value={Math.min(currentTime, Math.max(1, duration))}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/18 accent-[#e5c07b]"
            style={{
              background: `linear-gradient(to right, #e5c07b ${progress}%, rgba(255,255,255,0.18) ${progress}%)`,
            }}
          />
          <span className="w-10 text-[11px] tabular-nums text-white/55">
            {formatTime(duration)}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onToggleLike}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
              isLiked
                ? 'border-[#e5c07b]/50 bg-[#e5c07b]/16 text-[#e5c07b]'
                : 'border-white/12 text-white/60 hover:text-white'
            }`}
            title={isLiked ? 'Remove from Liked Songs' : 'Like song'}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-current' : ''}`} />
          </button>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onPrev}
              className="text-white/75 hover:text-white transition-colors"
              title="Previous"
            >
              <SkipBack className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onTogglePlay}
              className="inline-flex h-13 w-13 items-center justify-center rounded-full bg-[#e5c07b] text-[#111014] shadow-lg hover:bg-[#f1d294] transition-colors"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onNext}
              className="text-white/75 hover:text-white transition-colors"
              title="Next"
            >
              <SkipForward className="h-5 w-5" />
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-2 w-28">
            <button
              type="button"
              onClick={onToggleMute}
              className="text-white/65 hover:text-white"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-[#e5c07b]"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
