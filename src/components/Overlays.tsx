import {
  ArrowDown,
  ArrowUp,
  Check,
  Film,
  Image as ImageIcon,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { formatDuration } from '../lib/youtube';
import type { BackdropMode, Track, YouTubeSearchResult } from '../types';
import { ArtworkImage } from './ArtworkImage';
import { PigSilhouetteTiny } from './PigDecorations';
import { LyricsView } from './LyricsView';

/* ---------------- Floating Lyrics Overlay Drawer ---------------- */

interface LyricsDrawerProps {
  open: boolean;
  track: Track | null;
  currentTime: number;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}

export function LyricsDrawer({ open, track, currentTime, onSeek, onClose }: LyricsDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Synchronized lyrics"
      className="glass-drawer fixed top-16 right-0 bottom-[88px] z-30 flex w-[420px] max-w-[95vw] flex-col border-l border-white/[0.09] p-5 shadow-2xl animate-view-enter"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-white">Lyrics</h2>
          {track && (
            <p className="truncate text-xs text-zinc-400">
              {track.title} · {track.artist}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close lyrics"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
        >
          <X size={17} />
        </button>
      </div>

      <div className="min-h-0 flex-1">
        <LyricsView track={track} currentTime={currentTime} onSeek={onSeek} compact />
      </div>
    </aside>
  );
}

/* ---------------- Floating Smart Queue Drawer ---------------- */

export interface QueueDisplayItem {
  key: string;
  track: Track;
  reason: string;
}

interface QueueDrawerProps {
  open: boolean;
  currentTrack: Track | null;
  inPlaylistContext: boolean;
  playlistName?: string;
  autoSimilar: boolean;
  loadingSimilar: boolean;
  items: QueueDisplayItem[];
  onToggleAutoSimilar: () => void;
  onPlayItem: (index: number) => void;
  onMoveItem: (index: number, dir: 'up' | 'down') => void;
  onRemoveItem: (index: number) => void;
  onClearQueue: () => void;
  onRefillSimilar: () => void;
  onClose: () => void;
}

export function QueueDrawer({
  open,
  currentTrack,
  inPlaylistContext,
  playlistName,
  autoSimilar,
  loadingSimilar,
  items,
  onToggleAutoSimilar,
  onPlayItem,
  onMoveItem,
  onRemoveItem,
  onClearQueue,
  onRefillSimilar,
  onClose,
}: QueueDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Up next queue"
      className="glass-drawer fixed top-16 right-0 bottom-[88px] z-30 flex w-[380px] max-w-[95vw] flex-col border-l border-white/[0.09] p-5 shadow-2xl animate-view-enter"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-white">
          Up next{items.length > 0 ? ` (${items.length})` : ''}
        </h2>
        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearQueue}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close queue"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Mode status + smart continuation control */}
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5 text-xs">
        <div className="min-w-0">
          <p className="font-medium text-zinc-200">
            {inPlaylistContext
              ? `Playing ${playlistName || 'playlist'} in order`
              : 'Smart similar-song radio'}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            {inPlaylistContext
              ? autoSimilar
                ? 'Continues with related tracks when finished'
                : 'Stops or repeats when playlist ends'
              : 'Skip picks musically related tracks automatically'}
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleAutoSimilar}
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
            autoSimilar
              ? 'border-[#EE8AAE]/45 bg-[#EE8AAE]/15 text-[#F9B4CB]'
              : 'border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/[0.08]'
          }`}
        >
          {autoSimilar ? 'Auto on' : 'Auto off'}
        </button>
      </div>

      {currentTrack && (
        <div className="mb-4">
          <p className="mb-2 text-[11px] font-medium text-zinc-400">Now playing</p>
          <div className="flex items-center gap-3 rounded-xl bg-white/[0.06] p-2.5">
            <ArtworkImage
              src={currentTrack.artworkUrl || currentTrack.thumbnailUrl}
              alt={currentTrack.title}
              cropScale={currentTrack.coverCropScale}
              className="h-11 w-11 shrink-0 rounded-md"
              iconSize={15}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[#F9B4CB]">{currentTrack.title}</p>
              <p className="truncate text-xs text-zinc-400">{currentTrack.artist}</p>
            </div>
          </div>
        </div>
      )}

      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-medium text-zinc-400">Next in line</p>
        <button
          type="button"
          onClick={onRefillSimilar}
          disabled={!currentTrack || loadingSimilar}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F9B4CB] hover:underline disabled:opacity-40"
        >
          {loadingSimilar && <Loader2 size={11} className="animate-spin" />}
          <span>Suggest similar</span>
        </button>
      </div>

      <div className="soundline-scroll -mx-1 flex-1 space-y-1 overflow-y-auto px-1">
        {items.length === 0 ? (
          <div className="flex flex-col items-center py-10 text-center">
            <PigSilhouetteTiny size={52} className="mb-3 opacity-90" />
            <p className="text-sm font-medium text-[#F2DFE2]">Queue is empty</p>
            <p className="mt-1 text-xs text-[#AB8E93]">
              Press Skip or click Suggest similar to load musically related tracks.
            </p>
          </div>
        ) : (
          items.map((item, idx) => (
            <div
              key={item.key}
              className="group flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-white/[0.06]"
            >
              <button
                type="button"
                onClick={() => onPlayItem(idx)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                <ArtworkImage
                  src={item.track.artworkUrl || item.track.thumbnailUrl}
                  alt={item.track.title}
                  cropScale={item.track.coverCropScale}
                  className="h-10 w-10 shrink-0 rounded-md"
                  iconSize={14}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                    {item.track.title}
                  </p>
                  <p className="truncate text-[11px] text-zinc-400">
                    {item.track.artist} · {item.reason}
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => onMoveItem(idx, 'up')}
                  aria-label={`Move ${item.track.title} up`}
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:bg-white/[0.1] hover:text-white disabled:opacity-25"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => onMoveItem(idx, 'down')}
                  aria-label={`Move ${item.track.title} down`}
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:bg-white/[0.1] hover:text-white disabled:opacity-25"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveItem(idx)}
                  aria-label={`Remove ${item.track.title} from queue`}
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:bg-white/[0.1] hover:text-red-400"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}

/* ---------------- Backdrop & Version Switcher Modal ---------------- */

interface VersionsModalProps {
  open: boolean;
  track: Track | null;
  backdropMode: BackdropMode;
  hasMatchedVideo: boolean;
  matchReason: string | null;
  activeVideoId: string | null;
  alternates: YouTubeSearchResult[];
  loadingPair: boolean;
  onSetBackdropMode: (mode: BackdropMode) => void;
  onSelectVersion: (youtubeId: string, isVideo: boolean) => void;
  onClose: () => void;
}

export function VersionsModal({
  open,
  track,
  backdropMode,
  hasMatchedVideo,
  matchReason,
  activeVideoId,
  alternates,
  loadingPair,
  onSetBackdropMode,
  onSelectVersion,
  onClose,
}: VersionsModalProps) {
  if (!open || !track) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close versions backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-sm"
      />
      <div className="glass-drawer relative z-10 w-full max-w-lg rounded-2xl border border-white/12 p-6 shadow-2xl animate-view-enter">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-white">Visual backdrop & versions</h2>
            <p className="truncate text-xs text-zinc-400">
              {track.title} · {track.artist}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.08] hover:text-white"
          >
            <X size={17} />
          </button>
        </div>

        {/* Backdrop mode toggle */}
        <div className="mb-5 flex items-center gap-2 rounded-xl bg-white/[0.05] p-1">
          <button
            type="button"
            onClick={() => onSetBackdropMode('video')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors ${
              backdropMode === 'video'
                ? 'bg-white/[0.12] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Film size={14} />
            <span>Full-screen video</span>
          </button>
          <button
            type="button"
            onClick={() => onSetBackdropMode('artwork')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium transition-colors ${
              backdropMode === 'artwork'
                ? 'bg-white/[0.12] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ImageIcon size={14} />
            <span>Artwork atmosphere</span>
          </button>
        </div>

        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">Matched uploads</span>
          <span className="text-zinc-400">
            {loadingPair
              ? 'Searching...'
              : hasMatchedVideo && matchReason
                ? matchReason
                : 'No official video matched'}
          </span>
        </div>

        <div className="soundline-scroll max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {loadingPair && alternates.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-400">
              <Loader2 size={15} className="animate-spin text-[#EE8AAE]" />
              <span>Finding official video & audio versions...</span>
            </div>
          ) : alternates.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-400">
              Playing your current upload with the artwork atmosphere backdrop.
            </p>
          ) : (
            alternates.map((alt) => {
              const selected = activeVideoId === alt.youtubeId;
              return (
                <button
                  key={alt.youtubeId}
                  type="button"
                  onClick={() => {
                    onSelectVersion(alt.youtubeId, alt.mediaType === 'video');
                    onClose();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors ${
                    selected ? 'bg-[#EE8AAE]/15' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <ArtworkImage
                    src={alt.thumbnailUrl}
                    alt={alt.title}
                    className="h-11 w-16 shrink-0 rounded-md"
                    iconSize={13}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-xs font-medium ${
                        selected ? 'text-[#F9B4CB]' : 'text-zinc-100'
                      }`}
                    >
                      {alt.originalTitle || alt.title}
                    </p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {[
                        alt.channelName,
                        alt.isOfficial ? 'Official' : alt.mediaType === 'video' ? 'Video' : 'Audio',
                        formatDuration(alt.durationSeconds, alt.isLive),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  {selected && <Check size={15} className="shrink-0 text-[#F9B4CB]" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
