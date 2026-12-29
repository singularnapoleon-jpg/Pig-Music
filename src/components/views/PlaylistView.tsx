import { useMemo, useState } from 'react';
import {
  Heart,
  Library,
  Pause,
  Pencil,
  Play,
  Search,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatTotalDuration } from '../../lib/youtube';
import type { Playlist, Track } from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { PigButtonEars } from '../PigDecorations';
import { TrackTable } from '../TrackTable';

type SortKey = 'default' | 'title' | 'artist' | 'duration';

interface PlaylistViewProps {
  mode: 'playlist' | 'liked' | 'library';
  playlist?: Playlist;
  tracks: Track[];
  currentTrackId: string | null;
  currentPlaylistContextId: string | null;
  isPlaying: boolean;
  likedSet: Set<string>;
  onPlayTrack: (track: Track, listContext: Track[], contextPlaylistId: string | null) => void;
  onPlayAllShuffled: (listContext: Track[], contextPlaylistId: string | null) => void;
  onTogglePause: () => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onRemoveTrack?: (trackId: string) => void;
  onMoveTrack?: (trackId: string, direction: 'up' | 'down') => void;
  onEditPlaylist?: () => void;
  onDeletePlaylist?: () => void;
  onGoImport: () => void;
}

export function PlaylistView({
  mode,
  playlist,
  tracks,
  currentTrackId,
  currentPlaylistContextId,
  isPlaying,
  likedSet,
  onPlayTrack,
  onPlayAllShuffled,
  onTogglePause,
  onToggleLike,
  onAddToQueue,
  onOpenAddToPlaylist,
  onRemoveTrack,
  onMoveTrack,
  onEditPlaylist,
  onDeletePlaylist,
  onGoImport,
}: PlaylistViewProps) {
  const [filterQuery, setFilterQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('default');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const contextId = mode === 'playlist' ? playlist?.id ?? null : mode;
  const isContextPlaying = currentPlaylistContextId === contextId && isPlaying;

  const totalSeconds = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.isLive ? 0 : t.durationSeconds || 0), 0),
    [tracks],
  );

  const visibleTracks = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    let list = q
      ? tracks.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.channelName?.toLowerCase().includes(q) ?? false),
        )
      : [...tracks];

    if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sortBy === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
    else if (sortBy === 'duration') list.sort((a, b) => b.durationSeconds - a.durationSeconds);

    return list;
  }, [tracks, filterQuery, sortBy]);

  const title =
    mode === 'liked' ? 'Liked Songs' : mode === 'library' ? 'All Tracks' : playlist?.name ?? 'Playlist';
  const subtitle =
    mode === 'liked'
      ? 'Every track you have saved with a heart.'
      : mode === 'library'
        ? 'Your complete collection of imported and curated YouTube tracks.'
        : playlist?.description ?? '';
  const accentColor =
    mode === 'liked' ? '#2A2514' : mode === 'library' ? '#2c3138' : playlist?.accentColor ?? '#263830';
  const coverImage =
    mode === 'playlist' ? playlist?.coverImage || tracks[0]?.thumbnailUrl : undefined;

  const canReorder =
    mode === 'playlist' && sortBy === 'default' && !filterQuery.trim() && Boolean(onMoveTrack);

  return (
    <div className="animate-view-enter pb-10">
      {/* Header banner with subtle tinted gradient */}
      <header
        className="-mx-4 -mt-4 mb-6 flex flex-col gap-5 px-5 pt-8 pb-6 sm:-mx-6 sm:flex-row sm:items-end sm:px-7"
        style={{
          background: `linear-gradient(180deg, ${accentColor}99 0%, ${accentColor}26 70%, transparent 100%)`,
        }}
      >
        {mode === 'liked' ? (
          <div
            className="flex h-36 w-36 shrink-0 items-center justify-center rounded-xl shadow-2xl sm:h-44 sm:w-44"
            style={{ background: 'linear-gradient(135deg, #6F5D18 0%, #18181D 100%)' }}
          >
            <Heart size={56} className="fill-white text-white" aria-hidden="true" />
          </div>
        ) : mode === 'library' ? (
          <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-xl bg-zinc-800 shadow-2xl sm:h-44 sm:w-44">
            <Library size={56} className="text-zinc-200" aria-hidden="true" />
          </div>
        ) : (
          <ArtworkImage
            src={coverImage}
            alt={title}
            accentColor={accentColor}
            cropScale={playlist?.coverCropScale}
            className="h-36 w-36 shrink-0 rounded-xl shadow-2xl sm:h-44 sm:w-44"
            iconSize={48}
          />
        )}

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-zinc-300">
            {mode === 'library' ? 'Collection' : 'Playlist'}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-300/90">{subtitle}</p>
          )}
          <p className="mt-3 text-xs text-zinc-300 tabular-nums">
            {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
            {totalSeconds > 0 ? ` · about ${formatTotalDuration(totalSeconds)}` : ''}
          </p>
        </div>
      </header>

      {/* Action toolbar */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => {
              if (isContextPlaying) onTogglePause();
              else if (visibleTracks.length > 0)
                onPlayTrack(visibleTracks[0], visibleTracks, contextId);
            }}
            aria-label={isContextPlaying ? `Pause ${title}` : `Play ${title}`}
            className="group/pig soundline-play-btn relative flex h-12 w-12 items-center justify-center rounded-full"
          >
            <PigButtonEars className="-top-[5px] w-[34px]" />
            {isContextPlaying ? (
              <Pause size={21} className="fill-current" />
            ) : (
              <Play size={21} className="translate-x-[1px] fill-current" />
            )}
          </button>

          <button
            type="button"
            disabled={tracks.length === 0}
            onClick={() => onPlayAllShuffled(visibleTracks, contextId)}
            aria-label="Shuffle play"
            title="Shuffle play"
            className="soundline-transport-btn flex h-10 w-10 items-center justify-center rounded-full text-[#C3CADB] disabled:opacity-35"
          >
            <Shuffle size={19} />
          </button>

          {mode === 'playlist' && onEditPlaylist && (
            <button
              type="button"
              onClick={onEditPlaylist}
              aria-label="Edit playlist details"
              title="Edit playlist"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] whitespace-nowrap shrink-0"
            >
              <Pencil size={13} />
              <span>Edit</span>
            </button>
          )}

          {mode === 'playlist' && onDeletePlaylist && (
            confirmDelete ? (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1">
                <span className="text-xs text-red-200">Delete playlist?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDeletePlaylist();
                    setConfirmDelete(false);
                  }}
                  className="text-xs font-semibold text-red-300 hover:underline"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="text-xs text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete playlist"
                title="Delete playlist"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-500/15 hover:text-red-400"
              >
                <Trash2 size={15} />
              </button>
            )
          )}
        </div>

        {/* Filter & sort */}
        {tracks.length > 0 && (
          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-52 sm:flex-none">
              <Search
                size={14}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400"
              />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Filter tracks..."
                aria-label="Filter tracks"
                className="h-9 w-full rounded-lg border border-[#F28FB0]/14 bg-[#181610] pr-3 pl-8 text-xs text-[#FBF0F2] placeholder-[#5E687E] focus:border-[#F28FB0]/60 focus:outline-none"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="Sort tracks"
              className="h-9 rounded-lg border border-[#F28FB0]/14 bg-[#181610] px-2.5 text-xs text-[#EAE3CE] focus:border-[#F28FB0]/60 focus:outline-none"
            >
              <option value="default">Custom order</option>
              <option value="title">Title</option>
              <option value="artist">Artist</option>
              <option value="duration">Duration</option>
            </select>
          </div>
        )}
      </div>

      {/* Track table or empty state */}
      {tracks.length === 0 ? (
        <div className="soundline-surface-soft rounded-2xl p-12 text-center">
          <p className="text-base font-semibold text-[#FBF0F2]">No tracks here yet</p>
          <p className="mt-1.5 text-sm text-[#C2A6AB]">
            {mode === 'liked'
              ? 'Click the heart icon on any track to save it to your Liked Songs.'
              : 'Import a YouTube URL or search for songs to fill this playlist.'}
          </p>
          <button
            type="button"
            onClick={onGoImport}
            className="soundline-play-btn mt-5 inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold"
          >
            <Upload size={15} />
            <span>Import from YouTube</span>
          </button>
        </div>
      ) : visibleTracks.length === 0 ? (
        <div className="soundline-surface-soft rounded-xl p-8 text-center">
          <p className="text-sm text-[#C3CADB]">No tracks match &ldquo;{filterQuery}&rdquo;.</p>
          <button
            type="button"
            onClick={() => setFilterQuery('')}
            className="mt-2 text-xs font-medium text-[#E5C74D] hover:underline"
          >
            Clear filter
          </button>
        </div>
      ) : (
        <TrackTable
          tracks={visibleTracks}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          likedSet={likedSet}
          allowReorder={canReorder}
          removeLabel={mode === 'library' ? 'Delete from library' : 'Remove from playlist'}
          onPlayTrack={(t, ctx) => onPlayTrack(t, ctx, contextId)}
          onTogglePause={onTogglePause}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onOpenAddToPlaylist={onOpenAddToPlaylist}
          onRemoveTrack={onRemoveTrack}
          onMoveTrack={canReorder ? onMoveTrack : undefined}
        />
      )}
    </div>
  );
}
