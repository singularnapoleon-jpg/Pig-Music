import { useState, type MouseEvent } from 'react';
import {
  AlignLeft,
  Clapperboard,
  Disc3,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '../lib/youtube';
import type { RepeatMode, Track } from '../types';
import { ArtworkImage } from './ArtworkImage';
import { InlineSpectrumCanvas } from './InlineSpectrumSeekBar';
import {
  PigButtonEars,
  PigPeeker,
  PigRecordSpinner,
  PigSkipBackIcon,
  PigSkipForwardIcon,
} from './PigDecorations';
import { useStudioSpectrum } from '../hooks/useStudioSpectrum';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLiked: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isStageView: boolean;
  spectrumEnabled?: boolean;
  lyricsOpen: boolean;
  queueOpen: boolean;
  formatsOpen?: boolean;
  usingVideoBackdrop: boolean;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onToggleLike: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onToggleLyrics: () => void;
  onToggleQueue: () => void;
  onOpenVersions: () => void;
  onOpenAddToPlaylist?: () => void;
  onToggleStage: () => void;
  onOpenFullscreen?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export function PlayerBar({
  track,
  isPlaying,
  isBuffering,
  isLiked,
  currentTime,
  duration,
  volume,
  isMuted,
  playbackRate,
  shuffle,
  repeat,
  isStageView,
  spectrumEnabled = false,
  lyricsOpen,
  queueOpen,
  formatsOpen = false,
  usingVideoBackdrop,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onToggleLike,
  onToggleShuffle,
  onCycleRepeat,
  onVolumeChange,
  onToggleMute,
  onPlaybackRateChange,
  onToggleLyrics,
  onToggleQueue,
  onOpenVersions,
  onOpenAddToPlaylist,
  onToggleStage,
  onOpenFullscreen,
}: PlayerBarProps) {
  const [speedOpen, setSpeedOpen] = useState(false);

  const effectiveDuration = duration > 0 ? duration : track?.durationSeconds ?? 0;
  const progressPct =
    !track?.isLive && effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;
  const displayVolume = isMuted ? 0 : volume;
  const VolumeIcon = displayVolume === 0 ? VolumeX : displayVolume < 50 ? Volume1 : Volume2;

  const spectrum = useStudioSpectrum({
    enabled: Boolean(spectrumEnabled && track),
    title: track?.title,
    artist: track?.artist,
    isPlaying,
  });

  const handleSeekBarInteract = () => {
    if (spectrumEnabled && spectrum.blocked) {
      void spectrum.resume();
    }
  };

  const handleBarClick = (e: MouseEvent<HTMLElement>) => {
    if (!track || !onOpenFullscreen) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, [role="slider"]')) return;
    onOpenFullscreen();
  };

  const useStageGlass = isStageView && usingVideoBackdrop;

  return (
    <footer
      onClick={handleBarClick}
      className={`relative z-30 flex shrink-0 flex-col justify-center gap-2 px-3 py-2.5 transition-colors duration-300 sm:h-[84px] sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-6 sm:py-0 ${
        useStageGlass
          ? 'border-t border-white/[0.12] bg-[#1A110E]/42 backdrop-blur-md'
          : 'glass-dock'
      } ${track && onOpenFullscreen ? 'cursor-pointer' : ''} ${
        isStageView ? 'pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:pb-0' : ''
      }`}
    >
      {/* Cute pig peeking gently over the player dock edge on desktop */}
      <PigPeeker className="pointer-events-none absolute -top-[18px] left-5 hidden opacity-90 sm:block" />

      {/* Progress hairline on mobile — expands into live spectrum strip when enabled in Stage */}
      {spectrumEnabled && track ? (
        <div
          onClick={handleSeekBarInteract}
          className="pointer-events-none absolute inset-x-0 top-0 h-[10px] overflow-hidden bg-black/50 sm:hidden"
        >
          <InlineSpectrumCanvas
            readBins={spectrum.readBins}
            isAnalyzing={spectrum.isAnalyzing}
            progressPct={progressPct}
            isLive={Boolean(track.isLive)}
            barCount={44}
            heightClassName="h-[10px]"
            align="bottom"
          />
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-white/[0.08] sm:hidden">
          <div
            className="h-full bg-[#F28FB0]"
            style={{ width: `${track?.isLive ? 100 : progressPct}%` }}
          />
        </div>
      )}

      {/* Left (Desktop) / Top Row (Mobile): Track info + integrated Stage actions on mobile */}
      <div className="flex w-full min-w-0 items-center gap-2.5 sm:w-[30%] sm:flex-none sm:gap-3.5">
        {track ? (
          <>
            <button
              type="button"
              onClick={onOpenFullscreen || onToggleStage}
              title="Open Fullscreen artwork & lyrics"
              className="group relative shrink-0 overflow-hidden rounded-md transition-opacity duration-150 hover:opacity-90"
            >
              <ArtworkImage
                src={track.artworkUrl || track.thumbnailUrl}
                alt={track.title}
                cropScale={track.coverCropScale}
                className="h-10 w-10 rounded-md sm:h-[52px] sm:w-[52px]"
                iconSize={18}
              />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={onOpenFullscreen || onToggleStage}
                className="block max-w-full truncate text-left text-sm font-medium text-[#FBF0F2] transition-colors hover:underline"
              >
                {track.title}
              </button>
              <p className="mt-0.5 truncate text-xs text-[#AB8E93]">
                {track.artist}
                {track.isLive ? ' · Live' : usingVideoBackdrop ? ' · Video' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleLike}
              aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              title={isLiked ? 'Unlike' : 'Like'}
              className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors sm:flex ${
                isLiked
                  ? 'text-[#F28FB0] hover:text-[#FFA6C4]'
                  : 'text-[#9C8085] hover:text-[#FBF0F2]'
              }`}
            >
              <Heart size={16} className={isLiked ? 'fill-current' : ''} />
            </button>

            {/* Mobile inline utility row (replaces the old floating Stage card above the bar) */}
            <div className="flex shrink-0 items-center gap-1 sm:hidden">
              <button
                type="button"
                onClick={onToggleLike}
                aria-label={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  isLiked
                    ? 'text-[#F596B7]'
                    : 'text-[#DFC5CA]'
                }`}
              >
                <Heart size={15} className={isLiked ? 'fill-current' : ''} />
              </button>
              {isStageView && onOpenAddToPlaylist && (
                <button
                  type="button"
                  onClick={onOpenAddToPlaylist}
                  aria-label="Add to playlist"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#DFC5CA] transition-colors"
                >
                  <Plus size={16} />
                </button>
              )}
              {isStageView && (
                <button
                  type="button"
                  onClick={onOpenVersions}
                  aria-label="Audio & video formats"
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                    formatsOpen ? 'text-[#F596B7]' : 'text-[#DFC5CA]'
                  }`}
                >
                  <Clapperboard size={15} />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleQueue}
                aria-label="Queue"
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  queueOpen ? 'text-[#F596B7]' : 'text-[#DFC5CA]'
                }`}
              >
                <ListMusic size={16} />
              </button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#F28FB0]/18 bg-[#2E1F1A] sm:h-14 sm:w-14">
              <Disc3 size={22} className="text-[#F596B7]/75" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#F5D6E0]">Nothing playing</p>
              <p className="truncate text-xs text-[#9C8085]">Pick an album or track to play</p>
            </div>
          </div>
        )}
      </div>

      {/* Center (Desktop) / Centered Bottom Row (Mobile): Pig Skip Back | Spinning Pig Record Play/Pause | Pig Skip Forward */}
      <div className="flex w-full flex-col items-center gap-1.5 sm:w-[40%] sm:max-w-[580px]">
        <div className="flex items-center justify-center gap-6 sm:gap-3.5">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            title={shuffle ? 'Shuffle on' : 'Shuffle off (smart order)'}
            className={`relative hidden h-8 w-8 items-center justify-center rounded-full transition-colors sm:flex ${
              shuffle
                ? 'text-[#F28FB0] hover:text-[#FFA6C4]'
                : 'text-[#9C8085] hover:text-[#FBF0F2]'
            }`}
          >
            <Shuffle size={15} />
            {shuffle && (
              <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#F28FB0]" />
            )}
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={!track}
            aria-label="Previous or replay track"
            title="Previous / Replay (P)"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#F5D6E0] transition-transform hover:scale-105 hover:text-[#FBF0F2] active:scale-95 disabled:opacity-30 sm:h-8 sm:w-8"
          >
            <PigSkipBackIcon size={22} />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="group/pig soundline-play-btn relative flex h-10 w-10 items-center justify-center rounded-full"
          >
            <PigButtonEars />
            <PigRecordSpinner spinning={isPlaying && !isBuffering} />
            <span className="relative z-10 flex items-center justify-center">
              {isBuffering ? (
                <Loader2 size={16} className="animate-spin" />
              ) : isPlaying ? (
                <Pause size={16} strokeWidth={2.5} className="fill-current" />
              ) : (
                <Play size={16} strokeWidth={2.5} className="translate-x-[1px] fill-current" />
              )}
            </span>
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!track}
            aria-label="Next track"
            title="Next similar song (N)"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#F5D6E0] transition-transform hover:scale-105 hover:text-[#FBF0F2] active:scale-95 disabled:opacity-30 sm:h-8 sm:w-8"
          >
            <PigSkipForwardIcon size={22} />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat mode: ${repeat}`}
            title={`Repeat: ${repeat}`}
            className={`relative hidden h-8 w-8 items-center justify-center rounded-full transition-colors sm:flex ${
              repeat !== 'off'
                ? 'text-[#F28FB0] hover:text-[#F7DA6E]'
                : 'text-[#9C8085] hover:text-[#FBF0F2]'
            }`}
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
            {repeat !== 'off' && (
              <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#F28FB0]" />
            )}
          </button>
        </div>

        {/* Clean flat scrub bar */}
        <div className="hidden w-full items-center gap-2.5 sm:flex">
          <span className="w-9 text-right font-mono text-[11px] text-[#9C8085] tabular-nums">
            {track ? (track.isLive ? 'LIVE' : formatDuration(currentTime)) : '0:00'}
          </span>

          <div
            onClick={handleSeekBarInteract}
            className={`soundline-range-wrap group relative flex flex-1 items-center transition-[height] duration-200 ${
              spectrumEnabled && track ? 'h-6' : 'h-4'
            }`}
          >
            {spectrumEnabled && track ? (
              <InlineSpectrumCanvas
                readBins={spectrum.readBins}
                isAnalyzing={spectrum.isAnalyzing}
                progressPct={progressPct}
                isLive={Boolean(track.isLive)}
                barCount={58}
                heightClassName="h-[22px]"
                align="center"
              />
            ) : (
              <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/[0.14]">
                <div
                  className="h-full rounded-full bg-[#F28FB0] transition-colors group-hover:bg-[#F28FB0]"
                  style={{ width: `${track?.isLive ? 100 : progressPct}%` }}
                />
              </div>
            )}
            <input
              type="range"
              aria-label="Seek track position"
              title={
                spectrumEnabled && spectrum.blocked
                  ? 'Click to enable live spectrum analysis'
                  : spectrumEnabled && spectrum.status === 'ready'
                    ? `Live spectrum${spectrum.bpm ? ` · ${spectrum.bpm} BPM` : ''} — drag to seek`
                    : 'Seek track position'
              }
              min={0}
              max={effectiveDuration || 100}
              step={0.5}
              value={
                track?.isLive
                  ? effectiveDuration || 100
                  : Math.min(currentTime, effectiveDuration || 100)
              }
              disabled={!track || Boolean(track.isLive) || effectiveDuration <= 0}
              onChange={(e) => {
                handleSeekBarInteract();
                onSeek(Number(e.target.value));
              }}
              className="soundline-range absolute inset-0 h-full w-full disabled:cursor-default"
            />
          </div>

          <span className="w-10 font-mono text-[11px] text-[#9C8085] tabular-nums">
            {track ? (track.isLive ? '∞' : formatDuration(effectiveDuration)) : '0:00'}
          </span>
        </div>
      </div>

      {/* Right: Utility & Volume controls */}
      <div className="hidden items-center justify-end gap-1.5 sm:flex sm:w-[30%]">
        <div className="relative">
          <button
            type="button"
            onClick={() => setSpeedOpen((v) => !v)}
            aria-label="Playback speed"
            title="Playback speed"
            className={`h-8 rounded-[10px] px-2 font-mono text-[11px] tabular-nums ${
              playbackRate !== 1
                ? 'soundline-transport-btn-active'
                : 'soundline-transport-btn text-[#C2A6AB]'
            }`}
          >
            {playbackRate}x
          </button>
          {speedOpen && (
            <>
              <button
                type="button"
                aria-label="Close speed menu"
                onClick={() => setSpeedOpen(false)}
                className="fixed inset-0 z-40 cursor-default"
              />
              <div className="glass-drawer absolute right-0 bottom-10 z-50 w-24 rounded-xl border p-1 shadow-2xl">
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      onPlaybackRateChange(rate);
                      setSpeedOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                      playbackRate === rate
                        ? 'bg-[#F28FB0]/18 text-[#EED572]'
                        : 'text-[#DDD6C2] hover:bg-[#F28FB0]/10'
                    }`}
                  >
                    <span>{rate}x</span>
                    {rate === 1 && <span className="font-sans text-[10px] text-[#7E889F]">Std</span>}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleLyrics}
          aria-label="Lyrics panel"
          title="Lyrics (L)"
          className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
            lyricsOpen
              ? 'text-[#F28FB0]'
              : 'text-[#9C8085] hover:text-[#FBF0F2]'
          }`}
        >
          <AlignLeft size={15} />
          {lyricsOpen && (
            <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#F28FB0]" />
          )}
        </button>

        {/* Format switcher stays hidden during normal browse playback; visible only in Stage */}
        {isStageView && (
          <button
            type="button"
            onClick={onOpenVersions}
            disabled={!track}
            aria-label="Audio & video formats"
            title="Audio & Video formats"
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors disabled:opacity-30 ${
              formatsOpen
                ? 'text-[#F28FB0]'
                : 'text-[#9C8085] hover:text-[#FBF0F2]'
            }`}
          >
            <Clapperboard size={15} />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleQueue}
          aria-label="Up next queue"
          title="Queue (Q)"
          className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
            queueOpen
              ? 'text-[#F28FB0]'
              : 'text-[#9C8085] hover:text-[#FBF0F2]'
          }`}
        >
          <ListMusic size={15} />
          {queueOpen && (
            <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#F28FB0]" />
          )}
        </button>

        <div className="ml-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#7E889F] transition-colors hover:text-[#FBF0F2]"
          >
            <VolumeIcon size={15} />
          </button>
          <div className="soundline-range-wrap group relative flex h-4 w-20 items-center lg:w-24">
            <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/[0.14]">
              <div
                className="h-full rounded-full bg-[#F2DFE2] transition-colors group-hover:bg-[#F28FB0]"
                style={{ width: `${displayVolume}%` }}
              />
            </div>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={100}
              step={1}
              value={displayVolume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="soundline-range absolute inset-0 h-full w-full"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
