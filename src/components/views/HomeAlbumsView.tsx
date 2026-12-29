import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Disc3, Play, RotateCcw } from 'lucide-react';
import { formatReleaseLabelShort } from '../../lib/release';
import type {
  GenreCollectionSummary,
  HomeAlbumShelf,
  RecommendationProfile,
  SearchAlbumResult,
  Track,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';

interface HomeAlbumsViewProps {
  profile: RecommendationProfile;
  libraryTracks: Track[];
  onOpenAlbum: (album: SearchAlbumResult) => void;
  onOpenGenre: (genreId: string) => void;
  onBrowseAllGenres: () => void;
  onResetRecommendations: () => void;
}

export function HomeAlbumsView({
  profile,
  libraryTracks,
  onOpenAlbum,
  onOpenGenre,
  onBrowseAllGenres,
  onResetRecommendations,
}: HomeAlbumsViewProps) {
  const [shelves, setShelves] = useState<HomeAlbumShelf[]>([]);
  const [featuredGenres, setFeaturedGenres] = useState<GenreCollectionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const totalPlays = useMemo(
    () =>
      Object.values(profile.trackCounts || {}).reduce(
        (sum, count) => sum + (Number.isFinite(count) ? count : 0),
        0,
      ),
    [profile.trackCounts],
  );

  const seedSignature = useMemo(() => {
    const topArtists = Object.entries(profile.artistCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([a]) => a);
    const topGenres = Object.entries(profile.genreCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([g]) => g);
    const fallbackArtists =
      topArtists.length === 0
        ? Array.from(
            new Set(
              libraryTracks
                .map((t) => t.artist.trim())
                .filter((a) => a && a !== 'YouTube' && a !== 'YouTube Artist'),
            ),
          ).slice(0, 5)
        : [];
    return JSON.stringify({
      artists: topArtists.length > 0 ? topArtists : fallbackArtists,
      genres: topGenres,
      totalPlays,
      resetMark: profile.lastUpdated,
    });
  }, [profile.artistCounts, profile.genreCounts, profile.lastUpdated, libraryTracks, totalPlays]);

  const fetchHomeShelves = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const parsed = JSON.parse(seedSignature) as {
        artists: string[];
        genres: string[];
        totalPlays: number;
      };
      const res = await fetch('/api/albums/home', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          artists: parsed.artists,
          genres: parsed.genres,
          totalPlays: parsed.totalPlays,
        }),
      });
      if (!res.ok) {
        setError('Could not load album recommendations right now.');
        setShelves([]);
        return;
      }
      const data = (await res.json()) as {
        shelves?: HomeAlbumShelf[];
        featuredGenres?: GenreCollectionSummary[];
      };
      setShelves(Array.isArray(data.shelves) ? data.shelves : []);
      setFeaturedGenres(Array.isArray(data.featuredGenres) ? data.featuredGenres : []);
    } catch {
      setError('Unable to reach the album catalog. Please try again.');
      setShelves([]);
    } finally {
      setLoading(false);
    }
  }, [seedSignature]);

  useEffect(() => {
    void fetchHomeShelves();
  }, [fetchHomeShelves]);

  const hasListeningSignal = totalPlays > 0 || Object.keys(profile.artistCounts).length > 0;

  return (
    <div className="animate-view-enter space-y-10 pb-14 pt-1">
      <header className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-[#8B95AC]">
          {hasListeningSignal
            ? 'Popular picks and deeper cuts shaped by your listening taste and favorite genres.'
            : 'Widely acclaimed albums, rising releases, and genre collections to get you started.'}
        </p>

        <div className="shrink-0">
          {confirmReset ? (
            <div className="flex items-center gap-2.5 rounded-lg border border-[#FFD400]/32 bg-[#FFD400]/12 px-3 py-2 text-xs">
              <span className="text-[#FAFAFA]">Clear listening taste?</span>
              <button
                type="button"
                onClick={() => {
                  onResetRecommendations();
                  setConfirmReset(false);
                }}
                className="font-semibold text-[#FFE44D] hover:underline whitespace-nowrap"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="text-[#8B95AC] hover:text-[#FAFAFA] whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="soundline-transport-btn inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-xs font-medium text-[#B8C1D6] whitespace-nowrap shrink-0"
            >
              <RotateCcw size={13} />
              <span>Reset Recommendations</span>
            </button>
          )}
        </div>
      </header>

      {loading && (
        <div className="space-y-9">
          {Array.from({ length: 3 }).map((_, shelfIdx) => (
            <section key={shelfIdx}>
              <div className="mb-4 h-5 w-48 rounded bg-white/[0.06] animate-pulse" />
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {Array.from({ length: 6 }).map((__, i) => (
                  <div key={i} className="space-y-2.5 animate-pulse">
                    <div className="aspect-square w-full rounded-xl bg-white/[0.05]" />
                    <div className="h-3.5 w-3/4 rounded bg-white/[0.06]" />
                    <div className="h-2.5 w-1/2 rounded bg-white/[0.04]" />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="soundline-surface-soft rounded-2xl p-6 text-center">
          <p className="text-sm font-medium text-[#FAFAFA]">{error}</p>
          <button
            type="button"
            onClick={() => void fetchHomeShelves()}
            className="soundline-play-btn mt-3 rounded-lg px-4 py-2 text-xs font-semibold"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && shelves.length === 0 && (
        <div className="soundline-surface-soft rounded-2xl p-12 text-center">
          <Disc3 size={30} className="mx-auto mb-3 text-[#667085]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#FAFAFA]">No albums to show yet</p>
          <p className="mt-1 text-xs text-[#8B95AC]">
            Play a few tracks or search for an artist or genre to shape your Home shelves.
          </p>
        </div>
      )}

      {/* First shelf above the fold */}
      {!loading && !error && shelves[0] && (
        <section key={shelves[0].id}>
          <div className="mb-4">
            <h2 className="font-display text-xl font-bold tracking-tight text-[#FAFAFA]">
              {shelves[0].title}
            </h2>
            {shelves[0].subtitle && (
              <p className="mt-0.5 text-xs text-[#8B95AC]">{shelves[0].subtitle}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {shelves[0].albums.map((alb) => (
              <button
                key={`${shelves[0].id}_${alb.collectionId}`}
                type="button"
                onClick={() => onOpenAlbum(alb)}
                className="soundline-card group flex flex-col rounded-xl p-3 text-left"
              >
                <div className="relative mb-3 aspect-square w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#0A0A0D] shadow-[0_10px_28px_rgba(0,0,0,0.48)]">
                  <ArtworkImage
                    src={alb.artworkUrl}
                    alt={alb.title}
                    className="h-full w-full"
                    iconSize={26}
                  />
                  <span className="soundline-play-btn pointer-events-none absolute right-2 bottom-2 flex h-10 w-10 translate-y-1.5 items-center justify-center rounded-full opacity-0 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                    <Play size={16} className="translate-x-[1px] fill-current" />
                  </span>
                </div>
                <p className="truncate text-sm font-medium text-[#FAFAFA]">{alb.title}</p>
                <p className="mt-0.5 truncate text-xs text-[#8B95AC]">{alb.artist}</p>
                <p className="mt-0.5 truncate text-[11px] text-[#667085] tabular-nums">
                  {[formatReleaseLabelShort(alb.releaseType), alb.year, alb.genre]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Browse Genres album-collection strip */}
      {!loading && !error && featuredGenres.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold tracking-tight text-[#FAFAFA]">
                Browse genres
              </h2>
              <p className="mt-0.5 text-xs text-[#8B95AC]">
                Album-style collections built for exploring familiar sounds and new scenes.
              </p>
            </div>
            <button
              type="button"
              onClick={onBrowseAllGenres}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#FFD400] transition-colors hover:text-[#FFE44D] whitespace-nowrap"
            >
              <span>All 19 genres</span>
              <ArrowRight size={13} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {featuredGenres.slice(0, 8).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGenre(g.id)}
                className="group relative flex h-24 items-end overflow-hidden rounded-xl border border-white/[0.08] bg-[#0A0A0D] p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#FFD400]/35"
              >
                {g.coverUrls[0] && (
                  <img
                    src={g.coverUrls[0]}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="pointer-events-none absolute right-0 top-0 h-full w-24 object-cover opacity-35 transition-transform duration-300 group-hover:scale-105"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `linear-gradient(95deg, #0A0A0D 38%, rgba(11,13,20,0.68) 72%, rgba(11,13,20,0.28) 100%)`,
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-14 opacity-85"
                  style={{ backgroundColor: g.accentColor }}
                />
                <div className="relative min-w-0">
                  <p className="truncate font-display text-base font-bold text-[#FAFAFA] group-hover:text-[#FFE44D]">
                    {g.name}
                  </p>
                  <p className="truncate text-[11px] text-[#8B95AC]">
                    {g.subgenres.slice(0, 2).join(' · ')}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Remaining personalized / discovery shelves */}
      {!loading &&
        !error &&
        shelves.slice(1).map((shelf) => (
          <section key={shelf.id}>
            <div className="mb-4">
              <h2 className="font-display text-xl font-bold tracking-tight text-[#FAFAFA]">
                {shelf.title}
              </h2>
              {shelf.subtitle && (
                <p className="mt-0.5 text-xs text-[#8B95AC]">{shelf.subtitle}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {shelf.albums.map((alb) => (
                <button
                  key={`${shelf.id}_${alb.collectionId}`}
                  type="button"
                  onClick={() => onOpenAlbum(alb)}
                  className="soundline-card group flex flex-col rounded-xl p-3 text-left"
                >
                  <div className="relative mb-3 aspect-square w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#0A0A0D] shadow-[0_10px_28px_rgba(0,0,0,0.48)]">
                    <ArtworkImage
                      src={alb.artworkUrl}
                      alt={alb.title}
                      className="h-full w-full"
                      iconSize={26}
                    />
                    <span className="soundline-play-btn pointer-events-none absolute right-2 bottom-2 flex h-10 w-10 translate-y-1.5 items-center justify-center rounded-full opacity-0 transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                      <Play size={16} className="translate-x-[1px] fill-current" />
                    </span>
                  </div>
                  <p className="truncate text-sm font-medium text-[#FAFAFA]">{alb.title}</p>
                  <p className="mt-0.5 truncate text-xs text-[#8B95AC]">{alb.artist}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#667085] tabular-nums">
                    {[formatReleaseLabelShort(alb.releaseType), alb.year, alb.genre]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </button>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

