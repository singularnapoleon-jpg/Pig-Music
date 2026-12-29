import { useState } from 'react';
import { Archive, Clock, Disc3, Heart, Library, ListMusic, Plus } from 'lucide-react';
import type { Playlist, Track, ViewRoute } from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { TrackTable } from '../TrackTable';
import { PigVinyl } from '../PigDecorations';

interface LibraryHubViewProps {
  playlists: Playlist[];
  tracks: Track[];
  likedCount: number;
  savedAlbumsCount: number;
  historyCount?: number;
  trackMap: Map<string, Track>;
  likedSet: Set<string>;
  currentTrackId: string | null;
  currentPlaylistContextId: string | null;
  isPlaying: boolean;
  onNavigate: (route: ViewRoute) => void;
  onPlayTrack: (track: Track, listContext: Track[]) => void;
  onTogglePause: () => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onDeleteTrack: (trackId: string) => void;
  onCreatePlaylist: () => void;
  onOpenBackup: () => void;
}

export function LibraryHubView({
  playlists,
  tracks,
  likedCount,
  savedAlbumsCount,
  historyCount = 0,
  trackMap,
  likedSet,
  currentTrackId,
  currentPlaylistContextId,
  isPlaying,
  onNavigate,
  onPlayTrack,
  onTogglePause,
  onToggleLike,
  onAddToQueue,
  onOpenAddToPlaylist,
  onDeleteTrack,
  onCreatePlaylist,
  onOpenBackup,
}: LibraryHubViewProps) {
  const [section, setSection] = useState<'tracks' | 'playlists'>('playlists');

  return (
    <div className="animate-view-enter pb-16 pt-2">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.1] pb-6">
        <div className="flex items-center gap-4">
          <PigVinyl size={60} className="hidden shrink-0 sm:block" />
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#F28FB0] uppercase">
              Collection
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#FBF0F2] sm:text-4xl">
              Library
            </h1>
            <p className="mt-1.5 text-xs text-[#C2A6AB] tabular-nums sm:text-sm">
              {likedCount} liked · {savedAlbumsCount} saved {savedAlbumsCount === 1 ? 'album' : 'albums'} ·{' '}
              {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'} · {tracks.length}{' '}
              {tracks.length === 1 ? 'track' : 'tracks'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenBackup}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md border border-white/[0.14] bg-black/50 px-3.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-[#F28FB0]/60 hover:text-white whitespace-nowrap"
          >
            <Archive size={14} />
            <span>Backup</span>
          </button>
          <button
            type="button"
            onClick={onCreatePlaylist}
            className="soundline-play-btn inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-4 text-xs font-bold whitespace-nowrap"
          >
            <Plus size={15} />
            <span>New playlist</span>
          </button>
        </div>
      </div>

      {/* Unified Library anchors (Liked Songs, Saved Albums, Listening History, Created Playlists, All Tracks) */}
      <div className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <button
          type="button"
          onClick={() => onNavigate({ type: 'liked' })}
          className="soundline-card group flex items-center gap-3.5 rounded-lg p-4 text-left"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#F28FB0] text-[#1A110E]">
            <Heart size={19} className="fill-current" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white group-hover:text-[#F28FB0]">
              Liked Songs
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">{likedCount} saved</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate({ type: 'saved-albums' })}
          className="soundline-card group flex items-center gap-3.5 rounded-lg p-4 text-left"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#F28FB0]/45 bg-[#F28FB0]/12 text-[#F28FB0]">
            <Disc3 size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white group-hover:text-[#F28FB0]">
              Saved Albums
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">{savedAlbumsCount} releases</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate({ type: 'history' })}
          className="soundline-card group flex items-center gap-3.5 rounded-lg p-4 text-left"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-[#F28FB0]/30 bg-white/[0.06] text-[#F28FB0]">
            <Clock size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white group-hover:text-[#F28FB0]">
              Listening History
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {historyCount} {historyCount === 1 ? 'play' : 'plays'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection('playlists')}
          className={`soundline-card group flex items-center gap-3.5 rounded-lg p-4 text-left ${
            section === 'playlists' ? 'border-[#F28FB0]/55 bg-white/[0.06]' : ''
          }`}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-white/[0.15] bg-white/[0.06] text-white">
            <ListMusic size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white group-hover:text-[#F28FB0]">
              Created Playlists
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
              {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSection('tracks')}
          className={`soundline-card group flex items-center gap-3.5 rounded-lg p-4 text-left ${
            section === 'tracks' ? 'border-[#F28FB0]/55 bg-white/[0.06]' : ''
          }`}
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-white/[0.15] bg-white/[0.06] text-zinc-200">
            <Library size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-white group-hover:text-[#F28FB0]">
              All Tracks
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">{tracks.length} imported</p>
          </div>
        </button>
      </div>

      {/* Sharp section underline toggle */}
      <div className="mb-5 flex items-center gap-6 border-b border-white/[0.1]">
        <button
          type="button"
          onClick={() => setSection('playlists')}
          className={`border-b-2 pb-2.5 text-xs font-bold tracking-wider uppercase transition-colors ${
            section === 'playlists'
              ? 'border-[#F28FB0] text-[#F28FB0]'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          Playlists ({playlists.length})
        </button>
        <button
          type="button"
          onClick={() => setSection('tracks')}
          className={`border-b-2 pb-2.5 text-xs font-bold tracking-wider uppercase transition-colors ${
            section === 'tracks'
              ? 'border-[#F28FB0] text-[#F28FB0]'
              : 'border-transparent text-zinc-400 hover:text-white'
          }`}
        >
          All Tracks ({tracks.length})
        </button>
      </div>

      {section === 'tracks' ? (
        tracks.length === 0 ? (
          <div className="soundline-surface-soft rounded-lg p-12 text-center">
            <p className="text-sm font-semibold text-white">No tracks saved yet</p>
            <p className="mt-1 text-xs text-zinc-400">
              Import songs from YouTube or Spotify, or save tracks from Search to build your library.
            </p>
          </div>
        ) : (
          <TrackTable
            tracks={tracks}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            likedSet={likedSet}
            removeLabel="Delete from library"
            onPlayTrack={onPlayTrack}
            onTogglePause={onTogglePause}
            onToggleLike={onToggleLike}
            onAddToQueue={onAddToQueue}
            onOpenAddToPlaylist={onOpenAddToPlaylist}
            onRemoveTrack={onDeleteTrack}
          />
        )
      ) : playlists.length === 0 ? (
        <div className="soundline-surface-soft flex flex-col items-center justify-center rounded-lg p-12 text-center">
          <p className="text-sm font-semibold text-white">No playlists created yet</p>
          <p className="mt-1 text-xs text-zinc-400">
            Create a playlist from scratch, import from Spotify, or save a mix from Finder.
          </p>
          <button
            type="button"
            onClick={onCreatePlaylist}
            className="soundline-play-btn mt-4 inline-flex h-9 items-center gap-1.5 rounded-md px-4 text-xs font-bold"
          >
            <Plus size={15} />
            <span>Create playlist</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {playlists.map((playlist) => {
            const firstTrack = playlist.trackIds
              .map((id) => trackMap.get(id))
              .find((t) => Boolean(t));
            const cover = playlist.coverImage || firstTrack?.artworkUrl || firstTrack?.thumbnailUrl;
            const isPlayingThis = currentPlaylistContextId === playlist.id && isPlaying;

            return (
              <button
                key={playlist.id}
                type="button"
                onClick={() => onNavigate({ type: 'playlist', playlistId: playlist.id })}
                className="soundline-card group flex flex-col rounded-lg p-2.5 text-left"
              >
                <ArtworkImage
                  src={cover}
                  alt={playlist.name}
                  accentColor={playlist.accentColor}
                  cropScale={playlist.coverCropScale}
                  className="aspect-square w-full rounded-md border border-white/[0.08]"
                  iconSize={32}
                />
                <p
                  className={`mt-2.5 truncate text-sm font-bold ${
                    isPlayingThis ? 'text-[#F28FB0]' : 'text-white group-hover:text-[#F28FB0]'
                  }`}
                >
                  {playlist.name}
                </p>
                <p className="truncate text-xs text-zinc-400 tabular-nums">
                  {playlist.trackIds.length} {playlist.trackIds.length === 1 ? 'track' : 'tracks'}
                </p>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
