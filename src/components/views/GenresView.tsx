import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Play, Search, Shuffle } from 'lucide-react';
import { formatDuration } from '../../lib/youtube';
import type {
  ArtistSongItem,
  GenreCollectionDetail,
  GenreCollectionSummary,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';

const HERO_IMAGE = '/src/assets/images/amuse_sonic_horizon_1798367980753.jpg';

interface GenresViewProps {
  onOpenGenre: (genreId: string) => void;
  onSearchMood: (query: string) => void;
  onOpenAlbum?: (collectionId: number, fallbackTitle?: string) => void;
  onOpenArtist?: (artistName: string, artistId?: number) => void;
  onPlaySong?: (song: ArtistSongItem, contextSongs?: ArtistSongItem[], shuffle?: boolean) => void;
}

const FEATURED_GENRE_ORDER = [
  'rap',
  'hip-hop',
  'k-pop',
  'pop',
  'rock',
  'r-and-b',
  'electronic',
  'latin',
  'country',
  'jazz',
  'classical',
  'indie',
  'alternative',
  'metal',
  'soul',
  'reggae',
  'folk',
  'blues',
  'punk',
  'gospel',
  'disco',
  'house',
  'techno',
];

function formatMonthlyListeners(n?: number | null, trend?: 'up' | 'down' | 'steady' | 'flat' | null): string {
  if (!n || n <= 0) return '';
  const val =
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
      : `${Math.round(n / 1_000)}K`;
  const arrow = trend === 'up' ? ' ↑' : trend === 'down' ? ' ↓' : '';
  return `${val} monthly listeners${arrow}`;
}

export function GenresView({
  onOpenGenre,
  onSearchMood,
  onOpenAlbum,
  onOpenArtist,
  onPlaySong,
}: GenresViewProps) {
  const [genres, setGenres] = useState<GenreCollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGenreId, setSelectedGenreId] = useState<string>('all');
  const [selectedDetail, setSelectedDetail] = useState<GenreCollectionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [filterText, setFilterText] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/genres')
      .then(async (r) => {
        if (!r.ok) throw new Error('Could not load genre collections.');
        const data = (await r.json()) as { genres?: GenreCollectionSummary[] };
        if (!cancelled) {
          setGenres(Array.isArray(data.genres) ? data.genres : []);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load genres right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load real albums, songs, and artists immediately when a genre tab like Rap or K-Pop is clicked
  useEffect(() => {
    if (selectedGenreId === 'all') {
      setSelectedDetail(null);
      setDetailLoading(false);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setSelectedDetail(null);

    fetch(`/api/genres/${encodeURIComponent(selectedGenreId)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('Could not load genre.');
        return (await r.json()) as GenreCollectionDetail;
      })
      .then((detail) => {
        if (!cancelled) setSelectedDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setSelectedDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedGenreId]);

  const orderedGenres = useMemo(() => {
    const rank = new Map(FEATURED_GENRE_ORDER.map((id, i) => [id, i]));
    return [...genres].sort((a, b) => {
      const ra = rank.get(a.id) ?? 999;
      const rb = rank.get(b.id) ?? 999;
      if (ra !== rb) return ra - rb;
      return a.name.localeCompare(b.name);
    });
  }, [genres]);

  const filtered = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return orderedGenres.filter((g) => {
      if (!q) return true;
      const hay = [g.name, ...g.subgenres].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }, [orderedGenres, filterText]);

  return (
    <div className="animate-view-enter space-y-7 pb-12 pt-1">
      {/* Studio banner */}
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#231714]">
        <img
          src={HERO_IMAGE}
          alt="SWINESONG sonic horizon"
          referrerPolicy="no-referrer"
          className="h-40 w-full object-cover opacity-55 sm:h-48"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#1A110E] via-[#1A110E]/82 to-[#1A110E]/25"
        />
        <div className="absolute inset-0 flex flex-col justify-end p-6 sm:p-8">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#F28FB0] uppercase">
            Genres
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#FBF0F2] sm:text-4xl">
            Browse by genre
          </h1>
          <p className="mt-1.5 max-w-xl text-sm text-[#CDB3B8]">
            Pick a genre below—like Rap, K-Pop, Pop, Rock, or Jazz—to jump straight into real albums, songs, and artists.
          </p>
        </div>
      </section>

      {/* Real Music Genre Category Tabs + quick filter */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-64">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#667085]"
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => {
                setFilterText(e.target.value);
                if (e.target.value.trim() && selectedGenreId !== 'all') {
                  setSelectedGenreId('all');
                }
              }}
              placeholder="Filter genres or subgenres..."
              className="h-9 w-full rounded-xl border border-white/[0.08] bg-[#0C0C10] pr-3 pl-9 text-xs text-[#FBF0F2] placeholder-[#667085] transition-colors focus:border-[#F28FB0]/55 focus:outline-none"
            />
          </div>
          {selectedGenreId !== 'all' && (
            <button
              type="button"
              onClick={() => onOpenGenre(selectedGenreId)}
              className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-[#F28FB0] hover:text-[#FFA6C4]"
            >
              <span>Open full {selectedDetail?.name || selectedGenreId} page</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.07] pb-3">
          <button
            type="button"
            onClick={() => setSelectedGenreId('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedGenreId === 'all'
                ? 'bg-[#F28FB0]/16 text-[#FFA6C4]'
                : 'text-[#C2A6AB] hover:bg-white/[0.05] hover:text-[#FBF0F2]'
            }`}
          >
            All Genres
          </button>
          {orderedGenres.map((genre) => {
            const active = selectedGenreId === genre.id;
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => setSelectedGenreId(genre.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#F28FB0]/16 text-[#FFA6C4]'
                    : 'text-[#C2A6AB] hover:bg-white/[0.05] hover:text-[#FBF0F2]'
                }`}
              >
                {genre.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Genre Inline Content (Albums, Songs, Artists) */}
      {selectedGenreId !== 'all' ? (
        detailLoading ? (
          <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-[#CDB3B8]">
            <Loader2 size={18} className="animate-spin text-[#F28FB0]" />
            <span>Loading albums and songs...</span>
          </div>
        ) : !selectedDetail || (selectedDetail.albums.length === 0 && selectedDetail.tracks.length === 0) ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#0C0C10] p-10 text-center">
            <p className="text-sm font-medium text-[#FBF0F2]">Could not load tracks for this genre right now.</p>
            <button
              type="button"
              onClick={() => onOpenGenre(selectedGenreId)}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#F28FB0] hover:text-[#FFA6C4]"
            >
              <span>Try full genre page</span>
              <ArrowRight size={13} />
            </button>
          </div>
        ) : (
          <div className="space-y-9">
            {/* Compact header actions */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-[#FBF0F2] sm:text-3xl">
                  {selectedDetail.name}
                </h2>
                <p className="mt-1 text-xs text-[#C2A6AB]">
                  {selectedDetail.albums.length + selectedDetail.nicheAlbums.length} albums · {selectedDetail.tracks.length} tracks
                </p>
              </div>
              {selectedDetail.tracks.length > 0 && onPlaySong && (
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onPlaySong(selectedDetail.tracks[0], selectedDetail.tracks, false)}
                    className="soundline-play-btn inline-flex h-9 items-center gap-2 rounded-full px-5 text-xs font-semibold"
                  >
                    <Play size={14} className="translate-x-[1px] fill-current" />
                    <span>Play {selectedDetail.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaySong(selectedDetail.tracks[0], selectedDetail.tracks, true)}
                    className="inline-flex h-9 items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-medium text-[#FBF0F2] transition-colors hover:border-[#F28FB0]/40 hover:bg-white/[0.08]"
                  >
                    <Shuffle size={13} />
                    <span>Shuffle</span>
                  </button>
                </div>
              )}
            </div>

            {/* Albums */}
            {(selectedDetail.albums.length > 0 || selectedDetail.nicheAlbums.length > 0) && (
              <section className="space-y-3.5">
                <h3 className="font-display text-lg font-bold text-[#FBF0F2]">
                  {selectedDetail.name} albums
                </h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {[...selectedDetail.albums, ...selectedDetail.nicheAlbums].slice(0, 10).map((album) => (
                    <button
                      key={album.collectionId}
                      type="button"
                      onClick={() =>
                        onOpenAlbum
                          ? onOpenAlbum(album.collectionId, album.title)
                          : onOpenGenre(selectedDetail.id)
                      }
                      className="soundline-card group rounded-2xl p-3 text-left"
                    >
                      <div className="relative overflow-hidden rounded-xl border border-white/[0.06]">
                        <ArtworkImage
                          src={album.artworkUrl}
                          alt={album.title}
                          accentColor={selectedDetail.accentColor}
                          className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
                          iconSize={26}
                        />
                      </div>
                      <p className="mt-2.5 truncate text-sm font-semibold text-[#FBF0F2]">
                        {album.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#C2A6AB]">
                        {album.artist}
                        {album.year ? ` · ${album.year}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Key Tracks */}
            {selectedDetail.tracks.length > 0 && (
              <section className="space-y-3">
                <h3 className="font-display text-lg font-bold text-[#FBF0F2]">
                  Popular {selectedDetail.name} songs
                </h3>
                <div className="divide-y divide-white/[0.05] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#231714]/75">
                  {selectedDetail.tracks.slice(0, 12).map((song, idx) => (
                    <button
                      key={`${song.id}-${idx}`}
                      type="button"
                      onClick={() =>
                        onPlaySong
                          ? onPlaySong(song, selectedDetail.tracks, false)
                          : onOpenGenre(selectedDetail.id)
                      }
                      className="group flex w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <span className="w-5 shrink-0 text-right font-mono text-xs text-[#667085] tabular-nums group-hover:text-[#F28FB0]">
                        {idx + 1}
                      </span>
                      <ArtworkImage
                        src={song.artworkUrl}
                        alt={song.title}
                        className="h-10 w-10 shrink-0 rounded-lg"
                        iconSize={14}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                          {song.title}
                        </p>
                        <p className="truncate text-xs text-[#C2A6AB]">
                          {song.artist}
                          {song.album ? ` · ${song.album}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-xs text-[#667085] tabular-nums">
                        {formatDuration(song.durationSeconds)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Key Artists */}
            {selectedDetail.artists.length > 0 && (
              <section className="space-y-3.5">
                <h3 className="font-display text-lg font-bold text-[#FBF0F2]">
                  {selectedDetail.name} artists
                </h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {selectedDetail.artists.map((artist) => {
                    const listenersText = formatMonthlyListeners(
                      artist.spotifyMonthlyListeners,
                      artist.trend,
                    );
                    return (
                      <button
                        key={`${artist.id}-${artist.name}`}
                        type="button"
                        onClick={() =>
                          onOpenArtist
                            ? onOpenArtist(artist.name, artist.deezerId)
                            : onOpenGenre(selectedDetail.id)
                        }
                        className="soundline-card group flex flex-col items-center rounded-2xl p-3 text-center"
                      >
                        <ArtworkImage
                          src={artist.imageUrl}
                          alt={artist.name}
                          accentColor={selectedDetail.accentColor}
                          className="h-24 w-24 rounded-full border border-white/[0.08] transition-transform duration-300 group-hover:scale-[1.04]"
                          iconSize={24}
                        />
                        <p className="mt-2.5 w-full truncate text-xs font-semibold text-[#FBF0F2]">
                          {artist.name}
                        </p>
                        {listenersText && (
                          <p className="mt-0.5 w-full truncate text-[10.5px] text-[#AB8E93] tabular-nums">
                            {listenersText}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )
      ) : loading ? (
        <div className="flex items-center justify-center gap-2.5 py-20 text-sm text-[#CDB3B8]">
          <Loader2 size={18} className="animate-spin text-[#F28FB0]" />
          <span>Assembling genre collections...</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0C0C10] p-8 text-center text-sm text-[#CDB3B8]">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0C0C10] p-10 text-center">
          <p className="text-sm font-medium text-[#FBF0F2]">No genres match that search.</p>
          <button
            type="button"
            onClick={() => onSearchMood(filterText.trim())}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#F28FB0] hover:text-[#FFA6C4]"
          >
            <span>Search catalog instead</span>
            <ArrowRight size={13} />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((genre) => {
            const covers = genre.coverUrls.slice(0, 4);
            return (
              <button
                key={genre.id}
                type="button"
                onClick={() => onOpenGenre(genre.id)}
                className="soundline-card group relative flex flex-col overflow-hidden rounded-2xl p-3 text-left"
              >
                {/* 2x2 real album mosaic */}
                <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-white/[0.07] bg-[#0C0F17]">
                  {covers.length >= 4 ? (
                    <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-[#1A110E]">
                      {covers.map((url, idx) => (
                        <ArtworkImage
                          key={`${genre.id}-${idx}`}
                          src={url}
                          alt={`${genre.name} cover ${idx + 1}`}
                          accentColor={genre.accentColor}
                          className="h-full w-full transition-transform duration-500 group-hover:scale-[1.04]"
                          iconSize={18}
                        />
                      ))}
                    </div>
                  ) : (
                    <ArtworkImage
                      src={covers[0]}
                      alt={genre.name}
                      accentColor={genre.accentColor}
                      className="h-full w-full transition-transform duration-500 group-hover:scale-[1.04]"
                      iconSize={34}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background: `linear-gradient(180deg, transparent 42%, rgba(7, 8, 12, 0.88) 100%)`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-1 opacity-75"
                    style={{
                      background: `linear-gradient(90deg, ${genre.accentColor}, transparent)`,
                    }}
                  />
                  <div className="absolute right-3 bottom-3 left-3 flex items-end justify-between gap-2">
                    <h2 className="font-display text-xl font-bold leading-tight tracking-tight text-[#FBF0F2]">
                      {genre.name}
                    </h2>
                    <ArrowRight
                      size={16}
                      className="shrink-0 text-[#F28FB0] opacity-75 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-100"
                    />
                  </div>
                </div>

                <div className="mt-3 px-0.5">
                  <p className="truncate text-xs text-[#C2A6AB]">
                    {genre.subgenres.slice(0, 3).join(' · ')}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
