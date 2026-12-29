import {
  ArrowDown,
  ArrowUp,
  Clock3,
  Heart,
  ListPlus,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatDuration, formatRelativeDate } from '../lib/youtube';
import type { Track } from '../types';
import { ArtworkImage } from './ArtworkImage';

interface TrackTableProps {
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  likedSet: Set<string>;
  showAddedColumn?: boolean;
  allowReorder?: boolean;
  removeLabel?: string;
  onPlayTrack: (track: Track, listContext: Track[]) => void;
  onTogglePause: () => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onRemoveTrack?: (trackId: string) => void;
  onMoveTrack?: (trackId: string, direction: 'up' | 'down') => void;
}

export function TrackTable({
  tracks,
  currentTrackId,
  isPlaying,
  likedSet,
  showAddedColumn = true,
  allowReorder = false,
  removeLabel = 'Remove',
  onPlayTrack,
  onTogglePause,
  onToggleLike,
  onAddToQueue,
  onOpenAddToPlaylist,
  onRemoveTrack,
  onMoveTrack,
}: TrackTableProps) {
  if (tracks.length === 0) {
    return null;
  }

  return (
    <div className="w-full">
      <div
        className={`grid items-center gap-3 border-b border-[#FFD400]/12 px-3 pb-2.5 text-xs font-medium text-[#6E788E] ${
          showAddedColumn
            ? 'grid-cols-[28px_minmax(0,1fr)_auto] md:grid-cols-[32px_minmax(0,2fr)_minmax(110px,1fr)_140px_64px]'
            : 'grid-cols-[28px_minmax(0,1fr)_auto] md:grid-cols-[32px_minmax(0,2fr)_140px_64px]'
        }`}
      >
        <span className="text-center tabular-nums">#</span>
        <span>Title</span>
        {showAddedColumn && <span className="hidden md:block">Added</span>}
        <span className="hidden md:block text-right pr-2">Actions</span>
        <span className="flex justify-end" aria-label="Duration">
          <Clock3 size={14} aria-hidden="true" />
        </span>
      </div>

      <div className="divide-y divide-[#FFD400]/[0.05] pt-1">
        {tracks.map((track, idx) => {
          const isCurrent = track.id === currentTrackId;
          const isLiked = likedSet.has(track.id);

          return (
            <div
              key={track.id}
              onClick={() => {
                if (isCurrent) onTogglePause();
                else onPlayTrack(track, tracks);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (isCurrent) onTogglePause();
                  else onPlayTrack(track, tracks);
                }
              }}
              className={`group grid cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors duration-150 ${
                showAddedColumn
                  ? 'grid-cols-[28px_minmax(0,1fr)_auto] md:grid-cols-[32px_minmax(0,2fr)_minmax(110px,1fr)_140px_64px]'
                  : 'grid-cols-[28px_minmax(0,1fr)_auto] md:grid-cols-[32px_minmax(0,2fr)_140px_64px]'
              } ${isCurrent ? 'soundline-active-row' : 'hover:bg-[#FFD400]/[0.07]'}`}
            >
              {/* Index / Play button / Equalizer */}
              <div className="flex h-8 w-7 items-center justify-center md:w-8">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isCurrent) onTogglePause();
                    else onPlayTrack(track, tracks);
                  }}
                  aria-label={isCurrent && isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:text-white"
                >
                  {isCurrent && isPlaying ? (
                    <>
                      <span className="flex h-3.5 items-end gap-[2px] group-hover:hidden" aria-hidden="true">
                        <span className="eq-bar-1 h-full w-[3px] rounded-full bg-[#FFD400]" />
                        <span className="eq-bar-2 h-full w-[3px] rounded-full bg-[#FFD400]" />
                        <span className="eq-bar-3 h-full w-[3px] rounded-full bg-[#FFD400]" />
                      </span>
                      <Pause size={15} className="hidden fill-current text-[#FFD400] group-hover:block" />
                    </>
                  ) : (
                    <>
                      <span
                        className={`text-sm tabular-nums group-hover:hidden ${
                          isCurrent ? 'font-medium text-[#FFD400]' : 'text-zinc-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <Play size={14} className="hidden fill-current text-white group-hover:block" />
                    </>
                  )}
                </button>
              </div>

              {/* Thumbnail + Title / Artist */}
              <div className="flex min-w-0 items-center gap-3">
                <ArtworkImage
                  src={track.artworkUrl || track.thumbnailUrl}
                  alt={`${track.title} thumbnail`}
                  className="h-10 w-10 shrink-0 rounded"
                  iconSize={16}
                />
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-medium leading-snug ${
                      isCurrent ? 'text-[#FFE44D]' : 'text-[#EDF0F7] group-hover:text-[#FAFAFA]'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="truncate text-xs text-[#8B95AC]">
                    {track.artist}
                    {track.isLive ? ' · Live stream' : ''}
                  </p>
                </div>
              </div>

              {/* Added date */}
              {showAddedColumn && (
                <div className="hidden truncate text-xs text-[#7A849A] md:block">
                  {formatRelativeDate(track.addedAt)}
                </div>
              )}

              {/* Actions */}
              <div className="hidden items-center justify-end gap-0.5 md:flex">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLike(track.id);
                  }}
                  aria-label={isLiked ? `Remove ${track.title} from Liked Songs` : `Like ${track.title}`}
                  title={isLiked ? 'Unlike' : 'Like'}
                  className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                    isLiked
                      ? 'text-[#FFD400] hover:text-[#FFD400]'
                      : 'text-zinc-400 opacity-0 hover:bg-white/[0.06] hover:text-white group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                >
                  <Heart size={15} className={isLiked ? 'fill-current' : ''} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToQueue(track);
                  }}
                  aria-label={`Add ${track.title} to queue`}
                  title="Add to queue"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 opacity-0 transition-colors hover:bg-white/[0.06] hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <ListPlus size={15} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAddToPlaylist(track);
                  }}
                  aria-label={`Add ${track.title} to playlist`}
                  title="Add to playlist"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 opacity-0 transition-colors hover:bg-white/[0.06] hover:text-white group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Plus size={15} />
                </button>
                {allowReorder && onMoveTrack && (
                  <>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveTrack(track.id, 'up');
                      }}
                      aria-label={`Move ${track.title} up`}
                      title="Move up"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 opacity-0 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-20 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tracks.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveTrack(track.id, 'down');
                      }}
                      aria-label={`Move ${track.title} down`}
                      title="Move down"
                      className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 opacity-0 transition-colors hover:bg-white/[0.06] hover:text-white disabled:opacity-20 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <ArrowDown size={13} />
                    </button>
                  </>
                )}
                {onRemoveTrack && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveTrack(track.id);
                    }}
                    aria-label={`${removeLabel} ${track.title}`}
                    title={removeLabel}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 opacity-0 transition-colors hover:bg-red-500/15 hover:text-red-400 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              {/* Duration + mobile like */}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLike(track.id);
                  }}
                  aria-label={isLiked ? `Unlike ${track.title}` : `Like ${track.title}`}
                  className={`flex h-8 w-8 items-center justify-center rounded-md md:hidden ${
                    isLiked ? 'text-[#FFD400]' : 'text-zinc-400'
                  }`}
                >
                  <Heart size={15} className={isLiked ? 'fill-current' : ''} />
                </button>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    track.isLive ? 'text-[#FFD400]' : 'text-zinc-400'
                  }`}
                >
                  {formatDuration(track.durationSeconds, track.isLive)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
