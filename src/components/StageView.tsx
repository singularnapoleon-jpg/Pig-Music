import { memo } from 'react';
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
import { PigButtonEars, PigHeadphones } from './PigDecorations';

const STAGE_AMBIENT_FALLBACK = '/src/assets/images/pig_stage_ambient_1798554817988.jpg';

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

export const StageView = memo(function StageView({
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
          className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-t from-[#1A110E] via-[#1A110E]/65 to-[#1A110E]/45"
        />

        <button
          type="button"
          onClick={onMinimize}
          className="amuse-glass inline-flex w-fit items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-[#F7E9EC] transition-colors hover:border-[#F28FB0]/35 hover:text-[#FFA6C4]"
        >
          <ChevronDown size={15} />
          <span>Back to browse</span>
        </button>

        <div>
          <PigHeadphones size={72} className="mb-3" />
          <p className="text-xs font-semibold tracking-[0.14em] text-[#F28FB0] uppercase">
            Stage View
          </p>
          <h1 className="mt-2 max-w-2xl font-display text-4xl font-bold tracking-tight text-[#FBF0F2] sm:text-6xl">
            Music fills the frame.
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#CDB3B8] sm:text-base">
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
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#221612]/72 px-3 py-1.5 text-xs font-medium text-[#F7E9EC] backdrop-blur-xl transition-colors hover:border-[#F28FB0]/38 hover:bg-[#2F1F1A]/86 sm:px-3.5"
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
                ? 'border border-[#F28FB0]/45 bg-[#F28FB0]/16 text-[#FFA6C4]'
                : 'border border-white/[0.14] bg-[#221612]/72 text-[#C5CCD9] hover:border-white/25 hover:text-white'
            }`}
          >
            <AudioLines size={13} />
            <span className="hidden sm:inline">Studio Spectrum</span>
          </button>
        </div>

        {onOpenFullscreen && (
          <button
            type="button"
            onClick={onOpenFullscreen}
            title="Open artwork & lyrics fullscreen mode"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#221612]/72 px-3 py-1.5 text-xs font-medium text-[#D6DCE8] backdrop-blur-xl transition-colors hover:border-white/25 hover:text-white"
          >
            <Maximize2 size={12} />
            <span className="hidden sm:inline">Artwork View</span>
          </button>
        )}
      </div>

      {/* Middle row: Left-side compact panel (desktop) + wide unobstructed video frame (or centered audio artwork) */}
      <div className="relative z-20 flex min-h-0 flex-1 flex-col justify-end gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        {/* Desktop left-side overlay rail (relocated from bottom above PlayerBar) */}
        <aside className="hidden w-[256px] shrink-0 flex-col gap-3 rounded-2xl border border-white/[0.1] bg-[#1A110E]/58 p-4 backdrop-blur-md sm:flex md:w-[278px] lg:w-[292px]">
          <div key={track.id} className="animate-view-enter min-w-0">
            <p className="mb-1 flex items-center gap-1.5 text-[10px] font-medium tracking-wide text-[#F0A6BF] uppercase">
              {loadingPair && <Loader2 size={10} className="shrink-0 animate-spin text-[#F28FB0]" />}
              <span className="truncate">{metaParts.join(' · ')}</span>
            </p>
            <h1 className="line-clamp-2 font-display text-lg font-bold leading-snug tracking-tight text-[#FBF0F2] md:text-xl">
              {track.title}
            </h1>
            <p className="mt-0.5 truncate text-xs text-[#C9D0E0] md:text-sm">{track.artist}</p>
          </div>

          {playerError && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-[#F28FB0]/32 bg-[#121622]/90 px-3 py-2 text-[11px] text-[#F7E9EC]">
              <div className="flex items-start gap-2">
                <AlertCircle size={13} className="mt-0.5 shrink-0 text-[#F28FB0]" />
                <span className="min-w-0 flex-1 leading-snug">{playerError}</span>
              </div>
              <div className="flex items-center gap-3 pl-5">
                {hasAlternates && (
                  <button
                    type="button"
                    onClick={onTryAlternate}
                    className="font-semibold text-[#FFA6C4] hover:underline whitespace-nowrap"
                  >
                    Try another version
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSkipNext}
                  className="inline-flex items-center gap-1 font-semibold text-[#FBF0F2] hover:underline whitespace-nowrap"
                >
                  <SkipForward size={11} />
                  <span>Skip</span>
                </button>
              </div>
            </div>
          )}

          {/* Primary Play + Like + Playlist row */}
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="group/pig soundline-play-btn relative inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap"
            >
              <PigButtonEars className="-top-[5px] w-[32px]" />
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
              title={isLiked ? 'Unlike' : 'Like'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full backdrop-blur-xl transition-colors ${
                isLiked
                  ? 'soundline-transport-btn-active'
                  : 'border border-white/[0.14] bg-[#221612]/60 text-[#F7E9EC] hover:border-[#F28FB0]/35'
              }`}
            >
              <Heart size={15} className={isLiked ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={() => onOpenAddToPlaylist(track)}
              aria-label="Add to playlist"
              title="Add to playlist"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/[0.14] bg-[#221612]/60 text-[#F7E9EC] backdrop-blur-xl transition-colors hover:border-[#F28FB0]/35"
            >
              <Plus size={15} />
            </button>
          </div>

          {/* Secondary vertical actions */}
          <div className="flex flex-col gap-1 border-t border-white/[0.08] pt-2.5">
            <button
              type="button"
              onClick={onToggleLyrics}
              className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium transition-colors ${
                lyricsOpen
                  ? 'soundline-transport-btn-active'
                  : 'text-[#F2DFE2] hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <AlignLeft size={13} />
              <span>Lyrics</span>
            </button>

            <button
              type="button"
              onClick={onToggleQueue}
              className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium transition-colors ${
                queueOpen
                  ? 'soundline-transport-btn-active'
                  : 'text-[#F2DFE2] hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <ListMusic size={13} />
              <span>Queue</span>
            </button>

            <button
              type="button"
              onClick={onOpenVersions}
              className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs font-medium text-[#F2DFE2] transition-colors hover:bg-white/[0.08] hover:text-white"
            >
              <Clapperboard size={13} />
              <span>Formats</span>
            </button>
          </div>

          {nextTrackPreview && (
            <button
              type="button"
              onClick={onSkipNext}
              className="mt-0.5 flex flex-col gap-0.5 rounded-xl border border-white/[0.08] bg-[#221612]/55 px-3 py-2 text-left transition-colors hover:border-[#F28FB0]/30 hover:bg-[#221612]/75"
            >
              <span className="text-[10px] font-semibold tracking-wider text-[#F0A6BF] uppercase">
                Next up
              </span>
              <span className="truncate text-xs font-medium text-[#F7E9EC]">
                {nextTrackPreview.track.title}
              </span>
              <span className="truncate text-[10px] text-[#CDB3B8]">
                {nextTrackPreview.track.artist}
              </span>
            </button>
          )}
        </aside>

        {/* Center/right unobstructed video frame (or contained artwork when audio-only) */}
        <div className="pointer-events-none flex min-h-0 flex-1 items-center justify-center py-2">
          {!usingVideoBackdrop && artSrc && (
            <ArtworkImage
              src={artSrc}
              alt={`${track.title} artwork`}
              cropScale={track.coverCropScale}
              className="aspect-square h-full max-h-[240px] w-auto max-w-[240px] rounded-2xl border border-white/[0.14] shadow-[0_24px_64px_rgba(0,0,0,0.82)] sm:max-h-[310px] sm:max-w-[310px]"
              iconSize={52}
            />
          )}
        </div>

        {/* Mobile: keep video completely unobstructed; controls live directly inside the bottom PlayerBar.
            Show only a slim inline error strip if playback fails. */}
        {playerError && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#F28FB0]/32 bg-[#1A110E]/82 px-2.5 py-1.5 text-[11px] text-[#F7E9EC] backdrop-blur-md sm:hidden">
            <AlertCircle size={13} className="shrink-0 text-[#F28FB0]" />
            <span className="min-w-0 flex-1 truncate">{playerError}</span>
            {hasAlternates && (
              <button
                type="button"
                onClick={onTryAlternate}
                className="font-semibold text-[#FFA6C4] whitespace-nowrap"
              >
                Alt
              </button>
            )}
            <button
              type="button"
              onClick={onSkipNext}
              className="inline-flex items-center gap-0.5 font-semibold text-[#FBF0F2] whitespace-nowrap"
            >
              <SkipForward size={11} />
              <span>Skip</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
