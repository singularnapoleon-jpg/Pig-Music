import { useState, type MouseEvent } from 'react';
import {
  AlignLeft,
  Clapperboard,
  Heart,
  ListMusic,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '../lib/youtube';
import type { RepeatMode, Track } from '../types';
import { ArtworkImage } from './ArtworkImage';
import { InlineSpectrumCanvas } from './InlineSpectrumSeekBar';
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

  return (
    <footer
      onClick={handleBarClick}
      className={`glass-dock relative z-30 flex h-[74px] shrink-0 items-center justify-between gap-2 px-2.5 sm:h-[84px] sm:gap-5 sm:px-6 ${
        track && onOpenFullscreen ? 'cursor-pointer' : ''
      }`}
    >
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
            className="h-full bg-[#FFD400]"
            style={{ width: `${track?.isLive ? 100 : progressPct}%` }}
          />
        </div>
      )}

      {/* Left: Track info */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:w-[30%] sm:flex-none sm:gap-3.5">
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
                className="block max-w-full truncate text-left text-sm font-medium text-[#FAFAFA] transition-colors hover:underline"
              >
                {track.title}
              </button>
              <p className="mt-0.5 truncate text-xs text-[#7E889F]">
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
                  ? 'text-[#FFD400] hover:text-[#F7DA6E]'
                  : 'text-[#6E788E] hover:text-[#FAFAFA]'
              }`}
            >
              <Heart size={16} className={isLiked ? 'fill-current' : ''} />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 shrink-0 rounded-xl border border-[#FFD400]/12 bg-[#151A2A] sm:h-14 sm:w-14" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[#D2CCB9]">Nothing playing</p>
              <p className="truncate text-xs text-[#6E788E]">Pick an album or track to play</p>
            </div>
          </div>
        )}
      </div>

      {/* Center: Clean Circular Flat Play Button + Minimal Transport & Scrub Bar */}
      <div className="flex flex-col items-center gap-1.5 sm:w-[40%] sm:max-w-[580px]">
        <div className="flex items-center gap-1 sm:gap-3.5">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label={shuffle ? 'Disable shuffle' : 'Enable shuffle'}
            title={shuffle ? 'Shuffle on' : 'Shuffle off (smart order)'}
            className={`relative hidden h-8 w-8 items-center justify-center rounded-full transition-colors sm:flex ${
              shuffle
                ? 'text-[#FFD400] hover:text-[#F7DA6E]'
                : 'text-[#6E788E] hover:text-[#FAFAFA]'
            }`}
          >
            <Shuffle size={15} />
            {shuffle && (
              <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#FFD400]" />
            )}
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={!track}
            aria-label="Previous track"
            title="Previous (P)"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#C3CADB] transition-colors hover:text-[#FAFAFA] disabled:opacity-30 sm:h-8 sm:w-8"
          >
            <SkipBack size={16} className="fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="soundline-play-btn flex h-9 w-9 items-center justify-center rounded-full sm:h-10 sm:w-10"
          >
            {isBuffering ? (
              <Loader2 size={17} className="animate-spin" />
            ) : isPlaying ? (
              <Pause size={17} strokeWidth={2.4} className="fill-current" />
            ) : (
              <Play size={17} strokeWidth={2.4} className="translate-x-[1px] fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!track}
            aria-label="Next track"
            title="Next similar song (N)"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#C3CADB] transition-colors hover:text-[#FAFAFA] disabled:opacity-30 sm:h-8 sm:w-8"
          >
            <SkipForward size={16} className="fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat mode: ${repeat}`}
            title={`Repeat: ${repeat}`}
            className={`relative hidden h-8 w-8 items-center justify-center rounded-full transition-colors sm:flex ${
              repeat !== 'off'
                ? 'text-[#FFD400] hover:text-[#F7DA6E]'
                : 'text-[#6E788E] hover:text-[#FAFAFA]'
            }`}
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
            {repeat !== 'off' && (
              <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#FFD400]" />
            )}
          </button>
        </div>

        {/* Clean flat scrub bar */}
        <div className="hidden w-full items-center gap-2.5 sm:flex">
          <span className="w-9 text-right font-mono text-[11px] text-[#6E788E] tabular-nums">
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
                  className="h-full rounded-full bg-[#FFD400] transition-colors group-hover:bg-[#FFD400]"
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

          <span className="w-10 font-mono text-[11px] text-[#6E788E] tabular-nums">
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
                : 'soundline-transport-btn text-[#8B95AC]'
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
                        ? 'bg-[#FFD400]/18 text-[#EED572]'
                        : 'text-[#DDD6C2] hover:bg-[#FFD400]/10'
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
              ? 'text-[#FFD400]'
              : 'text-[#6E788E] hover:text-[#FAFAFA]'
          }`}
        >
          <AlignLeft size={15} />
          {lyricsOpen && (
            <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#FFD400]" />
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
                ? 'text-[#FFD400]'
                : 'text-[#6E788E] hover:text-[#FAFAFA]'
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
              ? 'text-[#FFD400]'
              : 'text-[#6E788E] hover:text-[#FAFAFA]'
          }`}
        >
          <ListMusic size={15} />
          {queueOpen && (
            <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#FFD400]" />
          )}
        </button>

        <div className="ml-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute' : 'Mute'}
            title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#7E889F] transition-colors hover:text-[#FAFAFA]"
          >
            <VolumeIcon size={15} />
          </button>
          <div className="soundline-range-wrap group relative flex h-4 w-20 items-center lg:w-24">
            <div className="h-[4px] w-full overflow-hidden rounded-full bg-white/[0.14]">
              <div
                className="h-full rounded-full bg-[#DCE2EE] transition-colors group-hover:bg-[#FFD400]"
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

      {/* Mobile overlay triggers: Lyrics + Queue (tap bar itself for Fullscreen) */}
      <div className="flex shrink-0 items-center gap-1 sm:hidden">
        <button
          type="button"
          onClick={onToggleLyrics}
          aria-label="Lyrics"
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            lyricsOpen
              ? 'soundline-transport-btn-active'
              : 'soundline-transport-btn text-[#8B95AC]'
          }`}
        >
          <AlignLeft size={15} />
        </button>
        <button
          type="button"
          onClick={onToggleQueue}
          aria-label="Queue"
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${
            queueOpen
              ? 'soundline-transport-btn-active'
              : 'soundline-transport-btn text-[#8B95AC]'
          }`}
        >
          <ListMusic size={15} />
        </button>
      </div>
    </footer>
  );
}
