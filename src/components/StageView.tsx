import {
  AlertCircle,
  AlignLeft,
  AudioLines,
  ChevronDown,
  Clapperboard,
  Compass,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Plus,
  SkipForward,
} from 'lucide-react';
import type { BackdropMode, Track, YouTubeSearchResult } from '../types';
import { ArtworkImage } from './ArtworkImage';

const STAGE_AMBIENT_FALLBACK = '/src/assets/images/amuse_stage_ambient_1798367980450.jpg';

interface StageViewProps {
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLiked: boolean;
  currentTime: number;
  duration: number;
  usingVideoBackdrop: boolean;
  backdropMode: BackdropMode;
  matchReason: string | null;
  loadingPair: boolean;
  playerError: string | null;
  hasAlternates: boolean;
  nextTrackPreview: { track: Track; reason: string } | null;
  alternateVideos: YouTubeSearchResult[];
  lyricsOpen: boolean;
  queueOpen: boolean;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onToggleLike: () => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onToggleLyrics: () => void;
  onToggleQueue: () => void;
  onOpenVersions: () => void;
  onOpenFullscreen?: () => void;
  onSkipNext: () => void;
  onTryAlternate: () => void;
  onMinimize: () => void;
  onGoDiscover: () => void;
  spectrumOpen: boolean;
  onToggleSpectrum: () => void;
}

export function StageView({
  track,
  isPlaying,
  isBuffering,
  isLiked,
  usingVideoBackdrop,
  backdropMode,
  matchReason,
  loadingPair,
  playerError,
  hasAlternates,
  nextTrackPreview,
  lyricsOpen,
  queueOpen,
  onTogglePlay,
  onToggleLike,
  onOpenAddToPlaylist,
  onToggleLyrics,
  onToggleQueue,
  onOpenVersions,
  onOpenFullscreen,
  onSkipNext,
  onTryAlternate,
  onMinimize,
  onGoDiscover,
  spectrumOpen,
  onToggleSpectrum,
}: StageViewProps) {

  if (!track) {
    return (
      <div className="relative flex h-full flex-col justify-between overflow-hidden px-6 pt-5 pb-10 sm:px-12 sm:pb-14">
        <img
          src={STAGE_AMBIENT_FALLBACK}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full object-cover opacity-32"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-[#050507] via-[#050507]/65 to-[#050507]/45"
        />

        <button
          type="button"
          onClick={onMinimize}
          className="amuse-glass inline-flex w-fit items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#E5E9F3] transition-colors hover:border-[#FFD400]/35 hover:text-[#FFE44D]"
        >
          <ChevronDown size={15} />
          <span>Back to browse</span>
        </button>

        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-[#FFD400] uppercase">
            Stage View
          </p>
          <h1 className="mt-2 max-w-2xl font-display text-4xl font-bold tracking-tight text-[#FAFAFA] sm:text-6xl">
            Music fills the frame.
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#9BA3B8] sm:text-base">
            Pick an album, genre collection, or song from Home, Search, or your Library to launch its music video stage.
          </p>
          <button
            type="button"
            onClick={onGoDiscover}
            className="soundline-play-btn mt-6 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
          >
            <Compass size={16} />
            <span>Explore Home</span>
          </button>
        </div>
      </div>
    );
  }

  const artSrc = track.artworkUrl || track.thumbnailUrl;
  const metaParts: string[] = [];
  if (loadingPair) metaParts.push('Matching official video...');
  else if (usingVideoBackdrop && matchReason) metaParts.push(matchReason);
  else if (usingVideoBackdrop) metaParts.push('Music video stage · 16:9 native');
  else if (backdropMode === 'artwork') metaParts.push('Audio stage');
  else metaParts.push('Audio stage');

  if (track.album) metaParts.push(track.album);
  if (track.genre) metaParts.push(track.genre);
  if (track.isLive) metaParts.push('Live');

  return (
    <div className="relative flex h-full w-full flex-col justify-between gap-2 overflow-hidden px-4 pt-3 pb-4 sm:px-8 sm:pt-4 sm:pb-6">
      {/* Top overlay bar — Exit Stage + Studio Spectrum grouped cleanly at top left */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Exit Stage and return to browse"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#090B11]/72 px-3 py-1.5 text-xs font-medium text-[#E5E9F3] backdrop-blur-xl transition-colors hover:border-[#FFD400]/38 hover:bg-[#111520]/86 sm:px-3.5"
          >
            <ChevronDown size={15} />
            <span>Exit Stage</span>
          </button>

          <button
            type="button"
            onClick={onToggleSpectrum}
            aria-pressed={spectrumOpen}
            title="Show live audio spectrum inside the bottom progress bar"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium backdrop-blur-xl transition-colors whitespace-nowrap sm:px-3.5 ${
              spectrumOpen
                ? 'border border-[#FFD400]/45 bg-[#FFD400]/16 text-[#FFE44D]'
                : 'border border-white/[0.14] bg-[#090B11]/72 text-[#C5CCD9] hover:border-white/25 hover:text-white'
            }`}
          >
            <AudioLines size={13} />
            <span>Studio Spectrum</span>
          </button>
        </div>

        {onOpenFullscreen && (
          <button
            type="button"
            onClick={onOpenFullscreen}
            title="Open artwork & lyrics fullscreen mode"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#090B11]/72 px-3 py-1.5 text-xs font-medium text-[#D6DCE8] backdrop-blur-xl transition-colors hover:border-white/25 hover:text-white"
          >
            <Maximize2 size={12} />
            <span className="hidden sm:inline">Artwork View</span>
          </button>
        )}
      </div>

      {/* Middle slot: unobstructed video frame when video is active; contained artwork card when audio-only */}
      <div className="pointer-events-none relative z-10 flex min-h-0 flex-1 items-center justify-center py-2">
        {!usingVideoBackdrop && artSrc && (
          <ArtworkImage
            src={artSrc}
            alt={`${track.title} artwork`}
            cropScale={track.coverCropScale}
            className="aspect-square h-full max-h-[240px] w-auto max-w-[240px] rounded-2xl border border-white/[0.14] shadow-[0_24px_64px_rgba(0,0,0,0.82)] sm:max-h-[290px] sm:max-w-[290px]"
            iconSize={52}
          />
        )}
      </div>

      {/* Bottom semi-transparent overlay preserving maximum video area */}
      <div className="relative z-20 flex w-full shrink-0 flex-col gap-2 sm:gap-3">

        {/* Mobile-only compact bottom strip (no oversized popup card or duplicate Play button) */}
        <div className="flex flex-col gap-2 rounded-xl border border-white/[0.1] bg-[#050507]/70 px-3 py-2.5 backdrop-blur-md sm:hidden">
          <div className="flex items-center justify-between gap-2.5">
            <div key={track.id} className="animate-view-enter min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-[10px] font-medium text-[#E6CE76]">
                {loadingPair && <Loader2 size={10} className="shrink-0 animate-spin text-[#FFD400]" />}
                <span className="truncate">{metaParts.join(' · ')}</span>
              </p>
              <h1 className="truncate font-display text-sm font-bold tracking-tight text-[#FAFAFA]">
                {track.title}
              </h1>
              <p className="truncate text-[11px] text-[#C9D0E0]">{track.artist}</p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-xl transition-colors ${
                  isLiked
                    ? 'soundline-transport-btn-active'
                    : 'border border-white/[0.14] bg-[#090B11]/70 text-[#E5E9F3]'
                }`}
              >
                <Heart size={14} className={isLiked ? 'fill-current' : ''} />
              </button>

              <button
                type="button"
                onClick={() => onOpenAddToPlaylist(track)}
                aria-label="Add to playlist"
                title="Add to playlist"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] bg-[#090B11]/70 text-[#E5E9F3] backdrop-blur-xl transition-colors"
              >
                <Plus size={14} />
              </button>

              <button
                type="button"
                onClick={onOpenVersions}
                aria-label="Audio & video formats"
                title="Formats"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.14] bg-[#090B11]/70 text-[#E5E9F3] backdrop-blur-xl transition-colors"
              >
                <Clapperboard size={14} />
              </button>
            </div>
          </div>

          {playerError && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#FFD400]/32 bg-[#121622]/90 px-2.5 py-1.5 text-[11px] text-[#E5E9F3]">
              <AlertCircle size={13} className="shrink-0 text-[#FFD400]" />
              <span className="min-w-0 flex-1 truncate">{playerError}</span>
              {hasAlternates && (
                <button
                  type="button"
                  onClick={onTryAlternate}
                  className="font-semibold text-[#FFE44D] whitespace-nowrap"
                >
                  Alt
                </button>
              )}
              <button
                type="button"
                onClick={onSkipNext}
                className="inline-flex items-center gap-0.5 font-semibold text-[#FAFAFA] whitespace-nowrap"
              >
                <SkipForward size={11} />
                <span>Skip</span>
              </button>
            </div>
          )}
        </div>

        {/* Desktop Stage card (unchanged) */}
        <div className="hidden flex-wrap items-end justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#050507]/48 px-4 py-3 backdrop-blur-md sm:flex">
          <div key={track.id} className="animate-view-enter min-w-0 flex-1">
            <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#E6CE76]">
              {loadingPair && <Loader2 size={11} className="animate-spin text-[#FFD400]" />}
              <span className="truncate">{metaParts.join(' · ')}</span>
            </p>
            <h1 className="truncate font-display text-xl font-bold tracking-tight text-[#FAFAFA] sm:text-2xl">
              {track.title}
            </h1>
            <p className="truncate text-sm text-[#C9D0E0]">{track.artist}</p>

            {playerError && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5 rounded-xl border border-[#FFD400]/32 bg-[#121622]/90 px-3 py-2 text-xs text-[#E5E9F3]">
                <AlertCircle size={14} className="shrink-0 text-[#FFD400]" />
                <span className="min-w-0 flex-1">{playerError}</span>
                {hasAlternates && (
                  <button
                    type="button"
                    onClick={onTryAlternate}
                    className="font-semibold text-[#FFE44D] hover:underline whitespace-nowrap"
                  >
                    Try another version
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSkipNext}
                  className="inline-flex items-center gap-1 font-semibold text-[#FAFAFA] hover:underline whitespace-nowrap"
                >
                  <SkipForward size={12} />
                  <span>Skip</span>
                </button>
              </div>
            )}
          </div>

          {/* Right compact controls row */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              className="soundline-play-btn inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {isBuffering ? (
                <Loader2 size={14} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={14} className="fill-current" />
              ) : (
                <Play size={14} className="translate-x-[1px] fill-current" />
              )}
              <span>{isBuffering ? 'Loading' : isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLike}
              aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-xl transition-colors ${
                isLiked
                  ? 'soundline-transport-btn-active'
                  : 'border border-white/[0.14] bg-[#090B11]/60 text-[#E5E9F3] hover:border-[#FFD400]/35'
              }`}
            >
              <Heart size={16} className={isLiked ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={() => onOpenAddToPlaylist(track)}
              aria-label="Add to playlist"
              title="Add to playlist"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.14] bg-[#090B11]/60 text-[#E5E9F3] backdrop-blur-xl transition-colors hover:border-[#FFD400]/35"
            >
              <Plus size={16} />
            </button>

            <button
              type="button"
              onClick={onToggleLyrics}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium backdrop-blur-xl transition-colors whitespace-nowrap shrink-0 ${
                lyricsOpen
                  ? 'soundline-transport-btn-active'
                  : 'border border-white/[0.14] bg-[#090B11]/60 text-[#E5E9F3] hover:border-[#FFD400]/35'
              }`}
            >
              <AlignLeft size={13} />
              <span>Lyrics</span>
            </button>

            <button
              type="button"
              onClick={onToggleQueue}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium backdrop-blur-xl transition-colors whitespace-nowrap shrink-0 ${
                queueOpen
                  ? 'soundline-transport-btn-active'
                  : 'border border-white/[0.14] bg-[#090B11]/60 text-[#E5E9F3] hover:border-[#FFD400]/35'
              }`}
            >
              <ListMusic size={13} />
              <span>Queue</span>
            </button>

            <button
              type="button"
              onClick={onOpenVersions}
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#090B11]/60 px-3.5 text-xs font-medium text-[#E5E9F3] backdrop-blur-xl transition-colors hover:border-[#FFD400]/35 whitespace-nowrap shrink-0"
            >
              <Clapperboard size={13} />
              <span className="hidden md:inline">Formats</span>
            </button>
          </div>
        </div>

        {nextTrackPreview && (
          <button
            type="button"
            onClick={onSkipNext}
            className="inline-flex w-fit max-w-full items-center gap-2 rounded-full border border-white/[0.08] bg-[#090B11]/55 px-2.5 py-0.5 text-left text-[10px] text-[#A3ACC0] backdrop-blur-md transition-colors hover:text-[#FAFAFA] sm:px-3 sm:py-1 sm:text-[11px]"
          >
            <span className="shrink-0 text-[#E6CE76]">Next up</span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-medium text-[#E5E9F3]">
              {nextTrackPreview.track.title} — {nextTrackPreview.track.artist}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
