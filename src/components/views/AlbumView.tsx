import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Clock3,
  Disc3,
  Loader2,
  Pause,
  Play,
  Plus,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { formatEditionMeta, formatReleaseLabel } from '../../lib/release';
import { formatDuration, formatTotalDuration } from '../../lib/youtube';
import type { AlbumDetail, AlbumTrackEntry, ArtistSongItem, SearchAlbumResult } from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { PigButtonEars } from '../PigDecorations';

interface AlbumRecTrack extends ArtistSongItem {
  reason?: string;
}

interface AlbumViewProps {
  collectionId: number;
  fallback?: SearchAlbumResult;
  isSaved: boolean;
  currentTrackTitle?: string | null;
  currentTrackArtist?: string | null;
  currentContextId: string | null;
  isPlaying: boolean;
  resolvingTrackKey: string | null;
  onToggleSave: (album: SearchAlbumResult) => void;
  onPlayAlbumTrack: (album: AlbumDetail, track: AlbumTrackEntry, shuffled?: boolean) => void;
  onPlayRecommendedSong?: (song: ArtistSongItem, all: ArtistSongItem[]) => void;
  onQueueRecommendedSong?: (song: ArtistSongItem) => void;
  onTogglePause: () => void;
  onArtworkFocus?: (artworkUrl: string | null) => void;
}

function formatReleaseDate(dateStr?: string, year?: string): string {
  if (!dateStr) return year || '';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return year || '';
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function AlbumView({
  collectionId,
  fallback,
  isSaved,
  currentTrackTitle,
  currentTrackArtist,
  currentContextId,
  isPlaying,
  resolvingTrackKey,
  onToggleSave,
  onPlayAlbumTrack,
  onPlayRecommendedSong,
  onQueueRecommendedSong,
  onTogglePause,
  onArtworkFocus,
}: AlbumViewProps) {
  const [album, setAlbum] = useState<AlbumDetail | null>(
    fallback ? { ...fallback, tracks: [] } : null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recommended, setRecommended] = useState<AlbumRecTrack[]>([]);
  const [recLoading, setRecLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    if (fallback && fallback.collectionId === collectionId) {
      setAlbum({ ...fallback, tracks: [] });
    } else {
      setAlbum(null);
    }

    fetch(`/api/albums/${collectionId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Could not load this album right now.');
        return (await res.json()) as AlbumDetail;
      })
      .then((data) => {
        if (!cancelled) {
          setAlbum(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load album details.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [collectionId, fallback]);

  useEffect(() => {
    if (!onArtworkFocus) return;
    onArtworkFocus(album?.artworkUrl || fallback?.artworkUrl || null);
    return () => onArtworkFocus(null);
  }, [album?.artworkUrl, fallback?.artworkUrl, onArtworkFocus]);

  useEffect(() => {
    let cancelled = false;
    setRecLoading(true);
    setRecommended([]);
    fetch(`/api/albums/${collectionId}/recommendations`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tracks?: AlbumRecTrack[] } | null) => {
        if (!cancelled) {
          setRecommended(Array.isArray(data?.tracks) ? data.tracks : []);
          setRecLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRecLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [collectionId]);

  const contextId = `album:${collectionId}`;
  const isAlbumContextActive = currentContextId === contextId;

  const totalSeconds = useMemo(
    () => (album?.tracks ?? []).reduce((sum, t) => sum + (t.durationSeconds || 0), 0),
    [album?.tracks],
  );

  const metaLine = [
    album?.artist,
    formatReleaseDate(album?.releaseDate, album?.year),
    album?.tracks.length
      ? `${album.tracks.length} ${album.tracks.length === 1 ? 'track' : 'tracks'}`
      : album?.trackCount
        ? `${album.trackCount} ${album.trackCount === 1 ? 'track' : 'tracks'}`
        : '',
    totalSeconds > 0 ? formatTotalDuration(totalSeconds) : '',
  ]
    .filter(Boolean)
    .join(' · ');

  if (!album && loading) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-24 text-sm text-[#CDB3B8]">
        <Loader2 size={18} className="animate-spin text-[#F28FB0]" />
        <span>Loading album...</span>
      </div>
    );
  }

  if (!album && error) {
    return (
      <div className="soundline-surface-soft rounded-xl p-10 text-center">
        <Disc3 size={28} className="mx-auto mb-3 text-[#7A735E]" />
        <p className="text-sm font-medium text-[#FBF0F2]">{error}</p>
      </div>
    );
  }

  if (!album) return null;

  return (
    <div className="animate-view-enter pb-14">
      {/* Header */}
      <header className="mb-8 flex flex-col gap-6 border-b border-[#F28FB0]/12 pb-7 sm:flex-row sm:items-end">
        <ArtworkImage
          src={album.artworkUrl}
          alt={album.title}
          className="h-44 w-44 shrink-0 rounded-2xl border border-[#F28FB0]/18 shadow-[0_20px_48px_rgba(0,0,0,0.48)] sm:h-52 sm:w-52"
          iconSize={48}
        />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold tracking-wider text-[#FFA6C4] uppercase">
            {[
              formatReleaseLabel(album.releaseType),
              album.genre,
              formatEditionMeta(album.editionCount || fallback?.editionCount),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight text-[#FBF0F2] sm:text-5xl">
            {album.title}
          </h1>
          <p className="mt-3 text-sm text-[#C3CADB] tabular-nums">{metaLine}</p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!album.tracks.length}
              onClick={() => {
                if (isAlbumContextActive && isPlaying) onTogglePause();
                else if (album.tracks.length > 0) onPlayAlbumTrack(album, album.tracks[0], false);
              }}
              className="group/pig soundline-play-btn relative inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <PigButtonEars className="-top-[5px] w-[34px]" />
              {isAlbumContextActive && isPlaying ? (
                <Pause size={16} className="fill-current" />
              ) : (
                <Play size={16} className="translate-x-[1px] fill-current" />
              )}
              <span>{isAlbumContextActive && isPlaying ? 'Pause' : 'Play Album'}</span>
            </button>

            <button
              type="button"
              disabled={!album.tracks.length}
              onClick={() => {
                if (album.tracks.length === 0) return;
                const randomIdx = Math.floor(Math.random() * album.tracks.length);
                onPlayAlbumTrack(album, album.tracks[randomIdx], true);
              }}
              aria-label="Shuffle album"
              title="Shuffle album"
              className="soundline-transport-btn inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium text-[#EAE3CE] disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Shuffle size={15} />
              <span>Shuffle</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(album)}
              className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                isSaved
                  ? 'soundline-transport-btn-active'
                  : 'soundline-transport-btn text-[#EAE3CE]'
              }`}
            >
              {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
              <span>{isSaved ? 'Saved' : 'Save album'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tracklist — entire row is single-click playable */}
      {loading && album.tracks.length === 0 ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-12 rounded-lg bg-[#F28FB0]/[0.05] animate-pulse" />
          ))}
        </div>
      ) : error && album.tracks.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#C2A6AB]">{error}</p>
      ) : (
        <div>
          <div className="grid grid-cols-[36px_minmax(0,1fr)_64px] items-center gap-3 border-b border-[#F28FB0]/12 px-3 pb-2.5 text-xs font-medium text-[#9C8085]">
            <span className="text-center tabular-nums">#</span>
            <span>Title</span>
            <span className="flex justify-end" aria-label="Duration">
              <Clock3 size={14} aria-hidden="true" />
            </span>
          </div>

          <div className="divide-y divide-[#F28FB0]/[0.05] pt-1">
            {album.tracks.map((tr) => {
              const rowKey = `${album.collectionId}:${tr.trackNumber}`;
              const isResolving = resolvingTrackKey === rowKey;
              const isCurrent =
                isAlbumContextActive &&
                currentTrackTitle?.toLowerCase() === tr.title.toLowerCase() &&
                currentTrackArtist?.toLowerCase() === tr.artist.toLowerCase();

              return (
                <button
                  key={rowKey}
                  type="button"
                  onClick={() => {
                    if (isCurrent) onTogglePause();
                    else onPlayAlbumTrack(album, tr, false);
                  }}
                  className={`group grid w-full grid-cols-[36px_minmax(0,1fr)_64px] items-center gap-3 rounded-lg px-3 py-3 text-left transition-colors ${
                    isCurrent ? 'soundline-active-row' : 'hover:bg-[#F28FB0]/[0.07]'
                  }`}
                >
                  <div className="flex items-center justify-center">
                    {isResolving ? (
                      <Loader2 size={14} className="animate-spin text-[#F28FB0]" />
                    ) : isCurrent && isPlaying ? (
                      <>
                        <span className="flex h-3.5 items-end gap-[2px] group-hover:hidden" aria-hidden="true">
                          <span className="eq-bar-1 h-full w-[3px] rounded-full bg-[#F28FB0]" />
                          <span className="eq-bar-2 h-full w-[3px] rounded-full bg-[#E5C74D]" />
                          <span className="eq-bar-3 h-full w-[3px] rounded-full bg-[#F28FB0]" />
                        </span>
                        <Pause size={14} className="hidden fill-current text-[#FFA6C4] group-hover:block" />
                      </>
                    ) : (
                      <>
                        <span
                          className={`text-sm tabular-nums group-hover:hidden ${
                            isCurrent ? 'font-semibold text-[#E5C74D]' : 'text-[#9C8085]'
                          }`}
                        >
                          {tr.trackNumber}
                        </span>
                        <Play size={14} className="hidden fill-current text-[#FBF0F2] group-hover:block" />
                      </>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-medium ${
                        isCurrent ? 'text-[#FFA6C4]' : 'text-[#FBF0F2] group-hover:text-[#FBF0F2]'
                      }`}
                    >
                      {tr.title}
                    </p>
                    <p className="truncate text-xs text-[#C2A6AB]">{tr.artist}</p>
                  </div>

                  <span className="text-right font-mono text-xs text-[#AB8E93] tabular-nums">
                    {tr.durationSeconds > 0 ? formatDuration(tr.durationSeconds) : '--:--'}
                  </span>
                </button>
              );
            })}
          </div>

          {album.copyright && (
            <p className="mt-8 text-xs text-[#7A735E]">{album.copyright}</p>
          )}

          {/* Recommended songs based on this album */}
          {(recLoading || recommended.length > 0) && (
            <section className="mt-10 border-t border-white/[0.07] pt-7">
              <div className="mb-4 flex items-center gap-2">
                <Sparkles size={15} className="text-[#F28FB0]" />
                <h2 className="text-lg font-bold tracking-tight text-[#FBF0F2]">
                  Recommended based on this album
                </h2>
              </div>

              {recLoading && recommended.length === 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-14 rounded-xl bg-white/[0.04] animate-pulse" />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {recommended.map((song) => (
                    <div
                      key={song.id}
                      className="group flex items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition-colors hover:border-[#F28FB0]/18 hover:bg-[#F28FB0]/[0.06]"
                    >
                      <button
                        type="button"
                        onClick={() => onPlayRecommendedSong?.(song, recommended)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md">
                          <ArtworkImage
                            src={song.artworkUrl}
                            alt={song.title}
                            className="h-full w-full"
                            iconSize={15}
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                            <Play size={13} className="translate-x-[1px] fill-current text-[#FFA6C4]" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                            {song.title}
                          </p>
                          <p className="truncate text-xs text-[#C2A6AB]">
                            {song.artist}
                            {song.reason ? ` · ${song.reason}` : ''}
                          </p>
                        </div>
                      </button>

                      {onQueueRecommendedSong && (
                        <button
                          type="button"
                          onClick={() => onQueueRecommendedSong(song)}
                          title="Add to queue"
                          aria-label={`Add ${song.title} to queue`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#7E889F] opacity-0 transition-all hover:bg-white/[0.08] hover:text-[#FFA6C4] group-hover:opacity-100 focus-visible:opacity-100"
                        >
                          <Plus size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
