import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, Disc3, Play, RotateCcw } from 'lucide-react';
import { formatReleaseLabelShort } from '../../lib/release';
import type {
  GenreCollectionSummary,
  HomeAlbumShelf,
  ListeningHistoryEntry,
  RecommendationProfile,
  SearchAlbumResult,
  Track,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { PigSilhouetteTiny } from '../PigDecorations';

interface HomeAlbumsViewProps {
  profile: RecommendationProfile;
  libraryTracks: Track[];
  historyEntries?: ListeningHistoryEntry[];
  onOpenAlbum: (album: SearchAlbumResult) => void;
  onOpenGenre: (genreId: string) => void;
  onBrowseAllGenres: () => void;
  onOpenHistory?: () => void;
  onPlayHistoryEntry?: (entry: ListeningHistoryEntry, listContext: ListeningHistoryEntry[]) => void;
  onResetRecommendations: () => void;
}

export function HomeAlbumsView({
  profile,
  libraryTracks,
  historyEntries = [],
  onOpenAlbum,
  onOpenGenre,
  onBrowseAllGenres,
  onOpenHistory,
  onPlayHistoryEntry,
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
    const artistWeights = new Map<string, number>();
    const genreWeights = new Map<string, number>();
    for (const [a, c] of Object.entries(profile.artistCounts)) {
      if (a && Number.isFinite(c)) artistWeights.set(a, (artistWeights.get(a) || 0) + c);
    }
    for (const [g, c] of Object.entries(profile.genreCounts)) {
      if (g && Number.isFinite(c)) genreWeights.set(g, (genreWeights.get(g) || 0) + c);
    }
    // Weight recent listening history sessions so Home recommendations evolve smoothly with what you actually play
    const sevenDaysAgo = Date.now() - 7 * 86_400_000;
    for (const entry of historyEntries.slice(0, 120)) {
      const w = entry.playedAt >= sevenDaysAgo ? 2 : 1;
      const artist = entry.artist?.trim();
      if (artist && artist !== 'YouTube' && artist !== 'YouTube Artist') {
        artistWeights.set(artist, (artistWeights.get(artist) || 0) + w);
      }
      const genre = entry.genre?.trim();
      if (genre) {
        genreWeights.set(genre, (genreWeights.get(genre) || 0) + w);
      }
    }
    const topArtists = Array.from(artistWeights.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([a]) => a);
    const topGenres = Array.from(genreWeights.entries())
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
      totalPlays: totalPlays + historyEntries.length,
      resetMark: profile.lastUpdated,
    });
  }, [profile.artistCounts, profile.genreCounts, profile.lastUpdated, historyEntries, libraryTracks, totalPlays]);

  const recentUniqueSongs = useMemo(() => {
    const seen = new Set<string>();
    const list: ListeningHistoryEntry[] = [];
    for (const entry of historyEntries) {
      const key = `${entry.artist.toLowerCase()}::${entry.title.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(entry);
      if (list.length >= 6) break;
    }
    return list;
  }, [historyEntries]);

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
      <header className="relative overflow-hidden rounded-2xl border border-[#F28FB0]/20 bg-[#231511] shadow-2xl">
        <img
          src="/src/assets/images/pig_home_banner_1798554818801.jpg"
          alt="Blush-pink ceramic pigs beside vinyl sleeves on dark chocolate brown"
          referrerPolicy="no-referrer"
          className="h-[152px] w-full object-cover object-right sm:h-[220px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1D120F]/96 via-[#1D120F]/82 to-[#1D120F]/15"
        />
        <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-8">
          <div className="max-w-xl">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#FBF0F2] sm:text-4xl">
              Your Music Lounge
            </h1>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#E2C8CC] sm:mt-2 sm:text-sm">
              {hasListeningSignal
                ? 'Popular picks and deeper cuts shaped by your listening taste and favorite genres.'
                : 'Widely acclaimed albums, rising releases, and genre collections to get you started.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {confirmReset ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-[#F28FB0]/40 bg-[#2B1A16]/92 px-3.5 py-2 text-xs backdrop-blur-md">
                <span className="text-[#FBF0F2]">Clear listening taste?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetRecommendations();
                    setConfirmReset(false);
                  }}
                  className="font-semibold text-[#F9B4CB] hover:underline whitespace-nowrap"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="text-[#C8AEB2] hover:text-[#FBF0F2] whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#F28FB0]/28 bg-[#241612]/80 px-3.5 text-xs font-medium text-[#F5D6E0] backdrop-blur-md transition-colors hover:border-[#F28FB0]/55 hover:bg-[#331F19] whitespace-nowrap shrink-0"
              >
                <RotateCcw size={13} />
                <span>Reset Recommendations</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {recentUniqueSongs.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-[#F28FB0]" aria-hidden="true" />
              <h2 className="text-lg font-bold tracking-tight text-[#FBF0F2]">Recently Played</h2>
              <PigSilhouetteTiny size={30} className="opacity-95" />
            </div>
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#CDB3B8] transition-colors hover:text-[#FFA6C4]"
              >
                <span>View history</span>
                <ArrowRight size={13} />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {recentUniqueSongs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onPlayHistoryEntry?.(entry, recentUniqueSongs)}
                className="soundline-card group flex items-center gap-3 rounded-lg p-2.5 text-left"
              >
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-white/[0.08] bg-[#2C1D18]">
                  <ArtworkImage
                    src={entry.artworkUrl || entry.thumbnailUrl}
                    alt={entry.title}
                    className="h-full w-full"
                    iconSize={16}
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                    <Play size={15} className="translate-x-[1px] fill-[#F28FB0] text-[#F28FB0]" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                    {entry.title}
                  </p>
                  <p className="truncate text-xs text-[#C2A6AB]">
                    {entry.artist}
                    {entry.album ? ` · ${entry.album}` : ''}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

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
          <p className="text-sm font-medium text-[#FBF0F2]">{error}</p>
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
          <p className="text-sm font-semibold text-[#FBF0F2]">No albums to show yet</p>
          <p className="mt-1 text-xs text-[#C2A6AB]">
            Play a few tracks or search for an artist or genre to shape your Home shelves.
          </p>
        </div>
      )}

      {/* First shelf above the fold */}
      {!loading && !error && shelves[0] && (
        <section key={shelves[0].id}>
          <div className="mb-4">
            <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
              {shelves[0].title}
            </h2>
            {shelves[0].subtitle && (
              <p className="mt-0.5 text-xs text-[#C2A6AB]">{shelves[0].subtitle}</p>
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
                <div className="relative mb-3 aspect-square w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#231714] shadow-[0_10px_28px_rgba(0,0,0,0.48)]">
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
                <p className="truncate text-sm font-medium text-[#FBF0F2]">{alb.title}</p>
                <p className="mt-0.5 truncate text-xs text-[#C2A6AB]">{alb.artist}</p>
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
              <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
                Browse genres
              </h2>
              <p className="mt-0.5 text-xs text-[#C2A6AB]">
                Album-style collections built for exploring familiar sounds and new scenes.
              </p>
            </div>
            <button
              type="button"
              onClick={onBrowseAllGenres}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[#F28FB0] transition-colors hover:text-[#FFA6C4] whitespace-nowrap"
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
                className="group relative flex h-24 items-end overflow-hidden rounded-xl border border-white/[0.08] bg-[#231714] p-3.5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#F28FB0]/35"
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
                    background: `linear-gradient(95deg, #231714 38%, rgba(11,13,20,0.68) 72%, rgba(11,13,20,0.28) 100%)`,
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 h-[2px] w-14 opacity-85"
                  style={{ backgroundColor: g.accentColor }}
                />
                <div className="relative min-w-0">
                  <p className="truncate font-display text-base font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                    {g.name}
                  </p>
                  <p className="truncate text-[11px] text-[#C2A6AB]">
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
              <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
                {shelf.title}
              </h2>
              {shelf.subtitle && (
                <p className="mt-0.5 text-xs text-[#C2A6AB]">{shelf.subtitle}</p>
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
                  <div className="relative mb-3 aspect-square w-full overflow-hidden rounded-lg border border-white/[0.06] bg-[#231714] shadow-[0_10px_28px_rgba(0,0,0,0.48)]">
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
                  <p className="truncate text-sm font-medium text-[#FBF0F2]">{alb.title}</p>
                  <p className="mt-0.5 truncate text-xs text-[#C2A6AB]">{alb.artist}</p>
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

