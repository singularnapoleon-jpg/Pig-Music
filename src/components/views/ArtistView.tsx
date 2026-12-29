import { useEffect, useState } from 'react';
import {
  Disc3,
  ExternalLink,
  Film,
  Loader2,
  Music2,
  Play,
  Shuffle,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatEditionMeta, formatReleaseLabelShort } from '../../lib/release';
import { safeExternalUrl } from '../../lib/safeUrl';
import { formatDuration } from '../../lib/youtube';
import type {
  ArtistDetail,
  ArtistSearchResult,
  ArtistSongItem,
  SearchAlbumResult,
  YouTubeSearchResult,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';

type ArtistTab = 'overview' | 'songs' | 'albums' | 'videos';

interface ArtistViewProps {
  artistId?: number;
  name: string;
  fallback?: ArtistSearchResult;
  onPlaySong: (song: ArtistSongItem) => void;
  onPlayAllPopular: (songs: ArtistSongItem[], shuffled: boolean) => void;
  onOpenAlbum: (album: SearchAlbumResult) => void;
  onOpenArtist: (artist: ArtistSearchResult) => void;
  onPlayVideo: (video: YouTubeSearchResult) => void;
}

function formatMonthlyListeners(count?: number | null): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M monthly listeners`;
  if (count >= 1_000) return `${Math.round(count / 1_000)}K monthly listeners`;
  return `${count.toLocaleString()} monthly listeners`;
}

function formatDailyDelta(delta?: number | null): string {
  if (!delta || Math.abs(delta) < 1000) return '';
  const sign = delta > 0 ? '+' : '';
  const abs = Math.abs(delta);
  if (abs >= 1_000_000) return `${sign}${(delta / 1_000_000).toFixed(2)}M/day`;
  return `${sign}${Math.round(delta / 1_000)}K/day`;
}

function formatSpotifyCompact(n?: number | null, trend?: 'up' | 'down' | 'steady' | 'flat' | null): string {
  if (!n || n <= 0) return '';
  const formatted =
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
      : `${Math.round(n / 1_000)}K`;
  const arrow = trend === 'up' ? ' ↑' : trend === 'down' ? ' ↓' : '';
  return `${formatted} monthly listeners${arrow}`;
}

export function ArtistView({
  artistId,
  name,
  fallback,
  onPlaySong,
  onPlayAllPopular,
  onOpenAlbum,
  onOpenArtist,
  onPlayVideo,
}: ArtistViewProps) {
  const [detail, setDetail] = useState<ArtistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ArtistTab>('overview');
  const [bioExpanded, setBioExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);
    setTab('overview');
    setBioExpanded(false);

    const identifier = artistId ? String(artistId) : encodeURIComponent(name);
    const url = `/api/artists/${identifier}?name=${encodeURIComponent(name)}`;

    fetch(url)
      .then(async (res) => {
        const json = (await res.json()) as ArtistDetail & { error?: string };
        if (!res.ok) throw new Error(json.error || 'Could not load artist page.');
        return json;
      })
      .then((json) => {
        if (!cancelled) {
          setDetail(json);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load artist right now.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [artistId, name]);

  const displayName = detail?.name || fallback?.name || name;
  const displayImage = detail?.imageUrl || fallback?.imageUrl;
  const displayGenre = detail?.genre || fallback?.genre;
  const displayOrigin = detail?.origin || fallback?.origin;
  const monthlyListeners =
    detail?.metrics?.spotifyMonthlyListeners ??
    detail?.spotifyMonthlyListeners ??
    fallback?.spotifyMonthlyListeners ??
    null;
  const dailyChange =
    detail?.metrics?.dailyListenerChange ??
    detail?.dailyListenerChange ??
    fallback?.dailyListenerChange ??
    null;
  const trend = detail?.metrics?.trend ?? detail?.trend ?? fallback?.trend ?? null;
  const bb = detail?.metrics?.billboardTopSong ?? null;

  const metaParts = [
    'Artist',
    displayGenre || undefined,
    displayOrigin || undefined,
  ].filter(Boolean);

  const totalDiscographyCount = detail
    ? detail.albums.length +
      (detail.eps?.length ?? 0) +
      (detail.singles?.length ?? 0) +
      (detail.liveAlbums?.length ?? 0) +
      (detail.remixAlbums?.length ?? 0) +
      (detail.compilations?.length ?? 0) +
      (detail.soundtracks?.length ?? 0) +
      (detail.otherReleases?.length ?? 0)
    : 0;

  const renderAlbumGrid = (items: SearchAlbumResult[], heading: string) => {
    if (items.length === 0) return null;
    return (
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Disc3 size={16} className="text-[#F28FB0]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#FBF0F2]">
            {heading} <span className="text-sm font-normal text-[#9C8085]">({items.length})</span>
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((alb) => (
            <button
              key={alb.collectionId || `${alb.artist}_${alb.title}`}
              type="button"
              onClick={() => onOpenAlbum(alb)}
              className="soundline-card group flex flex-col rounded-xl p-3 text-left"
            >
              <ArtworkImage
                src={alb.artworkUrl}
                alt={alb.title}
                className="mb-2.5 aspect-square w-full rounded-lg border border-[#F28FB0]/10 shadow-md"
                iconSize={22}
              />
              <p className="truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                {alb.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[#9C8085] tabular-nums">
                {[
                  formatReleaseLabelShort(alb.releaseType),
                  alb.year,
                  alb.trackCount > 0 ? `${alb.trackCount} tracks` : '',
                  formatEditionMeta(alb.editionCount),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </button>
          ))}
        </div>
      </section>
    );
  };

  const renderSongsList = (songs: ArtistSongItem[]) => (
    <div className="divide-y divide-[#F28FB0]/[0.06]">
      {songs.map((song, idx) => (
        <button
          key={song.id || `${song.title}_${idx}`}
          type="button"
          onClick={() => onPlaySong(song)}
          className="group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#F28FB0]/[0.07] sm:gap-4"
        >
          <span className="w-6 shrink-0 text-right font-mono text-xs text-[#9C8085] tabular-nums group-hover:hidden">
            {idx + 1}
          </span>
          <span className="hidden w-6 shrink-0 items-center justify-end text-[#FFA6C4] group-hover:flex">
            <Play size={13} className="fill-current" />
          </span>

          <ArtworkImage
            src={song.artworkUrl}
            alt={song.title}
            className="h-10 w-10 shrink-0 rounded-md border border-[#F28FB0]/10"
            iconSize={15}
          />

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[#FBF0F2] group-hover:text-[#FFA6C4]">
              {song.title}
            </p>
            <p className="truncate text-xs text-[#C2A6AB]">
              {song.album || song.artist}
              {song.genre ? ` · ${song.genre}` : ''}
            </p>
          </div>

          <span className="shrink-0 font-mono text-xs text-[#AB8E93] tabular-nums">
            {formatDuration(song.durationSeconds)}
          </span>
        </button>
      ))}
    </div>
  );

  const renderVideoGrid = (videos: YouTubeSearchResult[]) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {videos.map((v) => (
        <button
          key={v.youtubeId}
          type="button"
          onClick={() => onPlayVideo(v)}
          className="soundline-card group flex flex-col rounded-xl p-3 text-left"
        >
          <div className="relative mb-2.5 aspect-video w-full overflow-hidden rounded-lg bg-[#07090F]">
            <ArtworkImage
              src={v.thumbnailUrl}
              alt={v.originalTitle || v.title}
              className="h-full w-full"
              iconSize={22}
            />
            <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
              <span className="soundline-play-btn flex h-11 w-11 items-center justify-center rounded-full shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
                <Play size={18} className="translate-x-[1px] fill-current" />
              </span>
            </span>
            <span className="absolute right-2 bottom-2 rounded bg-[#1A110E]/85 px-1.5 py-0.5 font-mono text-[11px] text-[#FBF0F2] tabular-nums">
              {formatDuration(v.durationSeconds, v.isLive)}
            </span>
          </div>
          <p className="line-clamp-2 text-sm font-medium leading-snug text-[#FBF0F2] group-hover:text-[#FFA6C4]">
            {v.originalTitle || v.title}
          </p>
          <p className="mt-1 truncate text-xs text-[#C2A6AB]">
            {[v.versionLabel || 'Music Video', v.viewsText].filter(Boolean).join(' · ')}
          </p>
        </button>
      ))}
    </div>
  );

  return (
    <div className="animate-view-enter space-y-7 pb-16 pt-1">
      {/* Artist Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-[#F28FB0]/16 bg-[#0F131E] p-6 shadow-[0_18px_40px_rgba(0,0,0,0.38)] sm:p-8">
        {displayImage && (
          <img
            src={displayImage}
            alt=""
            referrerPolicy="no-referrer"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-22 blur-3xl saturate-125"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#13110C]/95 via-[#17140E]/82 to-[#211C10]/58"
        />

        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end">
          <div className="h-32 w-32 shrink-0 overflow-hidden rounded-full border border-[#F28FB0]/28 bg-[#1E1B13] shadow-2xl sm:h-40 sm:w-40">
            {displayImage ? (
              <img
                src={displayImage}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-[#9C8085]">
                <Users size={42} />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium tracking-wide text-[#FFA6C4]">
              {metaParts.join(' · ')}
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#FBF0F2] sm:text-5xl">
              {displayName}
            </h1>

            {(monthlyListeners || bb) && (
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                {monthlyListeners && (
                  <div className="flex flex-wrap items-center gap-2 text-[#FBF0F2]">
                    <span className="font-semibold tabular-nums">
                      {formatMonthlyListeners(monthlyListeners)}
                    </span>
                    {dailyChange !== null && Math.abs(dailyChange) >= 1000 && (
                      <span
                        className={`inline-flex items-center gap-0.5 font-medium tabular-nums ${
                          trend === 'up'
                            ? 'text-emerald-400'
                            : trend === 'down'
                              ? 'text-rose-400'
                              : 'text-[#C2A6AB]'
                        }`}
                      >
                        {trend === 'up' && <TrendingUp size={12} />}
                        {trend === 'down' && <TrendingDown size={12} />}
                        {formatDailyDelta(dailyChange)}
                      </span>
                    )}
                    <span className="text-[10.5px] text-[#9C8085]">
                      {detail?.metrics?.source || 'Spotify'}
                    </span>
                  </div>
                )}

                {bb && (
                  <span className="text-[#C3CADB] tabular-nums">
                    Hot 100 #{bb.rank}{' '}
                    <span className="text-[#C2A6AB]">({bb.title})</span>
                    {typeof bb.movement === 'number' && bb.movement !== 0 && (
                      <span
                        className={`ml-1 font-medium ${
                          bb.movement > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {bb.movement > 0 ? `↑${bb.movement}` : `↓${Math.abs(bb.movement)}`}
                      </span>
                    )}
                  </span>
                )}
              </div>
            )}

            {detail?.bio && (
              <div className="mt-3 max-w-2xl">
                <p
                  className={`text-sm leading-relaxed text-[#C3CADB] ${
                    bioExpanded ? '' : 'line-clamp-2'
                  }`}
                >
                  {detail.bio}
                </p>
                <div className="mt-1 flex items-center gap-3 text-xs text-[#AB8E93]">
                  {detail.bio.length > 150 && (
                    <button
                      type="button"
                      onClick={() => setBioExpanded((v) => !v)}
                      className="font-medium text-[#F2DFE2] hover:text-[#FFA6C4]"
                    >
                      {bioExpanded ? 'Show less' : 'Read more'}
                    </button>
                  )}
                  {safeExternalUrl(detail.bioSource) && (
                    <a
                      href={safeExternalUrl(detail.bioSource)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:text-[#FFA6C4]"
                    >
                      <span>Wikipedia</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={!detail || detail.popularSongs.length === 0}
                onClick={() => detail && onPlayAllPopular(detail.popularSongs, false)}
                className="soundline-play-btn inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-40"
              >
                <Play size={15} className="fill-current" />
                <span>Play Popular</span>
              </button>
              <button
                type="button"
                disabled={!detail || detail.popularSongs.length === 0}
                onClick={() => detail && onPlayAllPopular(detail.popularSongs, true)}
                className="soundline-transport-btn inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-[#FBF0F2] disabled:opacity-40"
              >
                <Shuffle size={15} />
                <span>Shuffle</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {loading && (
        <div className="flex items-center gap-2.5 py-10 text-sm text-[#CDB3B8]">
          <Loader2 size={18} className="animate-spin text-[#F28FB0]" />
          <span>Loading {displayName} discography, popular songs, and music videos...</span>
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-[#F28FB0]/28 bg-[#F28FB0]/10 p-4 text-sm text-[#FBF0F2]">
          {error}
        </div>
      )}

      {!loading && detail && (
        <>
          {/* Section tabs */}
          <div className="soundline-surface-soft flex w-fit flex-wrap items-center gap-1 rounded-xl p-1">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'songs', label: `Songs (${detail.popularSongs.length})` },
                { id: 'albums', label: `Discography (${totalDiscographyCount})` },
                { id: 'videos', label: `Music Videos (${detail.musicVideos.length})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-[#F28FB0]/14 text-[#FFA6C4]'
                    : 'text-[#C2A6AB] hover:text-[#FBF0F2]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="space-y-8">
              {detail.popularSongs.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Music2 size={16} className="text-[#F28FB0]" aria-hidden="true" />
                      <h2 className="text-lg font-bold text-[#FBF0F2]">Popular songs</h2>
                    </div>
                    {detail.popularSongs.length > 5 && (
                      <button
                        type="button"
                        onClick={() => setTab('songs')}
                        className="text-xs font-medium text-[#C2A6AB] hover:text-[#FFA6C4]"
                      >
                        Show all ({detail.popularSongs.length})
                      </button>
                    )}
                  </div>
                  {renderSongsList(detail.popularSongs.slice(0, 6))}
                </section>
              )}

              {detail.albums.length > 0 && renderAlbumGrid(detail.albums, 'Studio Albums')}

              {(detail.eps?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.eps.slice(0, 6), 'EPs')}

              {(detail.singles?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.singles.slice(0, 6), 'Singles')}

              {((detail.liveAlbums?.length ?? 0) > 0 ||
                (detail.remixAlbums?.length ?? 0) > 0 ||
                (detail.compilations?.length ?? 0) > 0 ||
                (detail.soundtracks?.length ?? 0) > 0) && (
                <div className="space-y-8">
                  {(detail.liveAlbums?.length ?? 0) > 0 &&
                    renderAlbumGrid(detail.liveAlbums.slice(0, 6), 'Live Albums')}
                  {(detail.remixAlbums?.length ?? 0) > 0 &&
                    renderAlbumGrid(detail.remixAlbums.slice(0, 6), 'Remix Albums')}
                  {(detail.compilations?.length ?? 0) > 0 &&
                    renderAlbumGrid(detail.compilations.slice(0, 6), 'Compilations')}
                  {(detail.soundtracks?.length ?? 0) > 0 &&
                    renderAlbumGrid(detail.soundtracks.slice(0, 6), 'Soundtracks')}
                </div>
              )}

              {detail.musicVideos.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Film size={16} className="text-[#F28FB0]" aria-hidden="true" />
                      <h2 className="text-lg font-bold text-[#FBF0F2]">Music videos</h2>
                    </div>
                    {detail.musicVideos.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setTab('videos')}
                        className="text-xs font-medium text-[#C2A6AB] hover:text-[#FFA6C4]"
                      >
                        View all ({detail.musicVideos.length})
                      </button>
                    )}
                  </div>
                  {renderVideoGrid(detail.musicVideos.slice(0, 3))}
                </section>
              )}

              {detail.relatedArtists.length > 0 && (
                <section>
                  <div className="mb-3 flex items-center gap-2">
                    <Users size={16} className="text-[#F28FB0]" aria-hidden="true" />
                    <h2 className="text-lg font-bold text-[#FBF0F2]">Related artists</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {detail.relatedArtists.map((rel) => (
                      <button
                        key={rel.id}
                        type="button"
                        onClick={() => onOpenArtist(rel)}
                        className="soundline-card group flex flex-col items-center rounded-xl p-3 text-center"
                      >
                        <div className="mb-2.5 h-24 w-24 overflow-hidden rounded-full border border-[#F28FB0]/14 bg-[#2C1D18]">
                          {rel.imageUrl ? (
                            <img
                              src={rel.imageUrl}
                              alt={rel.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#9C8085]">
                              <Users size={24} />
                            </div>
                          )}
                        </div>
                        <p className="w-full truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                          {rel.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#AB8E93]">
                          {formatSpotifyCompact(rel.spotifyMonthlyListeners, rel.trend) || 'Artist'}
                        </p>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {tab === 'songs' && (
            <section>
              <h2 className="mb-3 text-lg font-bold text-[#FBF0F2]">Popular songs</h2>
              {detail.popularSongs.length > 0 ? (
                renderSongsList(detail.popularSongs)
              ) : (
                <p className="py-8 text-sm text-[#9C8085]">No songs found for this artist.</p>
              )}
            </section>
          )}

          {tab === 'albums' && (
            <div className="space-y-9">
              {detail.albums.length > 0 && renderAlbumGrid(detail.albums, 'Studio Albums')}
              {(detail.eps?.length ?? 0) > 0 && renderAlbumGrid(detail.eps, 'EPs')}
              {(detail.singles?.length ?? 0) > 0 && renderAlbumGrid(detail.singles, 'Singles')}
              {(detail.liveAlbums?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.liveAlbums, 'Live Albums')}
              {(detail.remixAlbums?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.remixAlbums, 'Remix Albums')}
              {(detail.compilations?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.compilations, 'Compilations')}
              {(detail.soundtracks?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.soundtracks, 'Soundtracks')}
              {(detail.otherReleases?.length ?? 0) > 0 &&
                renderAlbumGrid(detail.otherReleases, 'Featured & Other Releases')}
              {totalDiscographyCount === 0 && (
                <p className="py-8 text-sm text-[#9C8085]">No releases found for this artist.</p>
              )}
            </div>
          )}

          {tab === 'videos' && (
            <section>
              <h2 className="mb-3 text-lg font-bold text-[#FBF0F2]">Music videos</h2>
              {detail.musicVideos.length > 0 ? (
                renderVideoGrid(detail.musicVideos)
              ) : (
                <p className="py-8 text-sm text-[#9C8085]">No music videos found for this artist.</p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
