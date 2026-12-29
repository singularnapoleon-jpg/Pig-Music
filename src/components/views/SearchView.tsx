import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Disc3,
  ExternalLink,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import { formatEditionMeta, formatReleaseLabelShort } from '../../lib/release';
import { safeExternalUrl } from '../../lib/safeUrl';
import { formatDuration } from '../../lib/youtube';
import type {
  ArtistSearchResult,
  ArtistSongItem,
  GenreCollectionSummary,
  SearchAlbumResult,
  SearchQueryIntent,
  Track,
  YouTubeSearchResult,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { TrackTable } from '../TrackTable';

type SearchTab = 'all' | 'genres' | 'artists' | 'songs' | 'albums' | 'eps-singles' | 'videos';

interface SearchViewProps {
  initialQuery?: string;
  libraryTracks: Track[];
  likedSet: Set<string>;
  currentTrackId: string | null;
  isPlaying: boolean;
  onPlayTrack: (track: Track, listContext: Track[]) => void;
  onOpenAlbum: (album: SearchAlbumResult) => void;
  onOpenArtist: (artist: ArtistSearchResult) => void;
  onOpenGenre: (genreId: string) => void;
  onPlaySearchSong: (song: ArtistSongItem) => void;
  onPlayYouTubeResult: (result: YouTubeSearchResult, mode: 'music' | 'video') => void;
  onSaveYouTubeResult: (result: YouTubeSearchResult) => void;
  onAddYouTubeResultToPlaylist: (result: YouTubeSearchResult) => void;
  onTogglePause: () => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track) => void;
  onOpenAddToPlaylist: (track: Track) => void;
  onPickSuggestion?: (term: string) => void;
}

const SUGGESTED_SEARCHES = [
  'K-Pop',
  'Rap',
  'Hip-Hop',
  'Pop',
  'R&B',
  'Rock',
  'Jazz',
  'Electronic',
];

function formatArtistPopularity(artist: ArtistSearchResult): string {
  if (artist.spotifyMonthlyListeners && artist.spotifyMonthlyListeners > 0) {
    const ml = artist.spotifyMonthlyListeners;
    const formatted =
      ml >= 1_000_000
        ? `${(ml / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
        : `${Math.round(ml / 1_000)}K`;
    const arrow = artist.trend === 'up' ? ' ↑' : artist.trend === 'down' ? ' ↓' : '';
    return `${formatted} monthly listeners${arrow}`;
  }
  return '';
}

export function SearchView({
  initialQuery = '',
  libraryTracks,
  likedSet,
  currentTrackId,
  isPlaying,
  onPlayTrack,
  onOpenAlbum,
  onOpenArtist,
  onOpenGenre,
  onPlaySearchSong,
  onPlayYouTubeResult,
  onSaveYouTubeResult,
  onAddYouTubeResultToPlaylist,
  onTogglePause,
  onToggleLike,
  onAddToQueue,
  onOpenAddToPlaylist,
  onPickSuggestion,
}: SearchViewProps) {
  const [activeTab, setActiveTab] = useState<SearchTab>('all');
  const [queryIntent, setQueryIntent] = useState<SearchQueryIntent>('general');
  const [matchedGenres, setMatchedGenres] = useState<GenreCollectionSummary[]>([]);
  const [artists, setArtists] = useState<ArtistSearchResult[]>([]);
  const [rankedSongs, setRankedSongs] = useState<ArtistSongItem[]>([]);
  const [audioResults, setAudioResults] = useState<YouTubeSearchResult[]>([]);
  const [videoResults, setVideoResults] = useState<YouTubeSearchResult[]>([]);
  const [albums, setAlbums] = useState<SearchAlbumResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');

  const libraryByYtId = useMemo(
    () => new Map(libraryTracks.map((t) => [t.youtubeId, t])),
    [libraryTracks],
  );

  const matchingLibrary = useMemo(() => {
    const q = initialQuery.trim().toLowerCase();
    if (!q) return [];
    return libraryTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album?.toLowerCase().includes(q) ?? false),
    );
  }, [initialQuery, libraryTracks]);

  const fullAlbums = useMemo(
    () => albums.filter((a) => a.releaseType === 'album'),
    [albums],
  );
  const epsAndSingles = useMemo(
    () =>
      albums.filter(
        (a) =>
          a.releaseType === 'ep' ||
          a.releaseType === 'single' ||
          a.releaseType === 'live' ||
          a.releaseType === 'remix' ||
          a.releaseType === 'compilation' ||
          a.releaseType === 'soundtrack' ||
          a.releaseType === 'feature' ||
          a.releaseType === 'other',
      ),
    [albums],
  );

  const runSearch = useCallback(async (searchTerm: string) => {
    const cleaned = searchTerm.trim();
    if (cleaned.length < 2) return;
    setLoading(true);
    setSearchError(null);
    setLastSearchedQuery(cleaned);
    setActiveTab('all');

    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(cleaned)}`);
      const payload = (await res.json()) as {
        queryIntent?: SearchQueryIntent;
        matchedGenres?: GenreCollectionSummary[];
        artists?: ArtistSearchResult[];
        songs?: ArtistSongItem[];
        albums?: SearchAlbumResult[];
        results?: YouTubeSearchResult[];
        audioResults?: YouTubeSearchResult[];
        videoResults?: YouTubeSearchResult[];
        error?: string;
      };
      if (!res.ok) {
        setSearchError(payload.error || 'Could not search right now.');
        setMatchedGenres([]);
        setArtists([]);
        setRankedSongs([]);
        setAudioResults([]);
        setVideoResults([]);
        setAlbums([]);
      } else {
        setQueryIntent(payload.queryIntent || 'general');
        setMatchedGenres(Array.isArray(payload.matchedGenres) ? payload.matchedGenres : []);
        setArtists(Array.isArray(payload.artists) ? payload.artists : []);
        setRankedSongs(Array.isArray(payload.songs) ? payload.songs : []);
        setAudioResults(
          Array.isArray(payload.audioResults)
            ? payload.audioResults
            : Array.isArray(payload.results)
              ? payload.results.filter((r) => r.mediaType !== 'video')
              : [],
        );
        setVideoResults(
          Array.isArray(payload.videoResults)
            ? payload.videoResults
            : Array.isArray(payload.results)
              ? payload.results.filter((r) => r.mediaType === 'video')
              : [],
        );
        setAlbums(Array.isArray(payload.albums) ? payload.albums : []);
      }
    } catch {
      setSearchError('Network error while searching. Please try again.');
      setMatchedGenres([]);
      setArtists([]);
      setRankedSongs([]);
      setAudioResults([]);
      setVideoResults([]);
      setAlbums([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialQuery && initialQuery.trim().length >= 2) {
      void runSearch(initialQuery);
    }
  }, [initialQuery, runSearch]);

  const primaryArtist = artists[0] ?? null;
  const totalSongCount = rankedSongs.length > 0 ? rankedSongs.length : audioResults.length;

  const renderPrimaryArtistHero = (artist: ArtistSearchResult) => {
    const meta = [
      'Artist',
      artist.genre || undefined,
      artist.origin || undefined,
      formatArtistPopularity(artist) || undefined,
    ]
      .filter(Boolean)
      .join(' · ');

    const previewSongs = rankedSongs.slice(0, 3);

    return (
      <section>
        <div className="relative overflow-hidden rounded-2xl border border-[#F28FB0]/18 bg-gradient-to-br from-[#161B2B] via-[#0F131E] to-[#231714] p-5 shadow-[0_14px_34px_rgba(0,0,0,0.34)] sm:p-6">
          {artist.imageUrl && (
            <img
              src={artist.imageUrl}
              alt=""
              referrerPolicy="no-referrer"
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full object-cover opacity-15 blur-3xl saturate-125"
            />
          )}

          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex min-w-0 flex-1 items-start gap-4 sm:gap-5">
              <button
                type="button"
                onClick={() => onOpenArtist(artist)}
                className="group/img h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[#F28FB0]/28 bg-[#1E1B13] shadow-xl sm:h-24 sm:w-24"
                aria-label={`Open ${artist.name} artist page`}
              >
                {artist.imageUrl ? (
                  <img
                    src={artist.imageUrl}
                    alt={artist.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover/img:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#AB8E93]">
                    <Users size={30} />
                  </div>
                )}
              </button>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium tracking-wide text-[#FFA6C4]">{meta}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button
                    type="button"
                    onClick={() => onOpenArtist(artist)}
                    className="text-left font-display text-2xl font-bold tracking-tight text-[#FBF0F2] transition-colors hover:text-[#FFA6C4] sm:text-3xl"
                  >
                    {artist.name}
                  </button>
                </div>

                {artist.bio ? (
                  <p className="mt-2 max-w-2xl text-xs leading-relaxed text-[#C3CADB] sm:text-[13px]">
                    {artist.bio}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-[#C2A6AB]">
                    Explore popular songs, studio albums, EPs, singles, and music videos.
                  </p>
                )}

                <div className="mt-3.5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenArtist(artist)}
                    className="soundline-transport-btn-active inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-all hover:brightness-110"
                  >
                    <span>Open artist page</span>
                    <ChevronRight size={14} />
                  </button>
                  {safeExternalUrl(artist.bioSource) && (
                    <a
                      href={safeExternalUrl(artist.bioSource)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#AB8E93] transition-colors hover:text-[#FFA6C4]"
                    >
                      <span>Wikipedia</span>
                      <ExternalLink size={10} />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {previewSongs.length > 0 && (
              <div className="w-full shrink-0 border-t border-[#F28FB0]/12 pt-3 lg:w-72 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#C2A6AB]">
                  Popular songs
                </p>
                <div className="space-y-0.5">
                  {previewSongs.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => onPlaySearchSong(s)}
                      className="group/song flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-[#F28FB0]/10"
                    >
                      <ArtworkImage
                        src={s.artworkUrl}
                        alt={s.title}
                        className="h-8 w-8 shrink-0 rounded"
                        iconSize={13}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[#FBF0F2] group-hover/song:text-[#FFA6C4]">
                          {s.title}
                        </p>
                        <p className="truncate text-[10px] text-[#AB8E93]">
                          {s.album || s.artist}
                        </p>
                      </div>
                      <Play
                        size={12}
                        className="shrink-0 fill-current text-[#F28FB0] opacity-0 transition-opacity group-hover/song:opacity-100"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    );
  };

  const renderArtistsGrid = (items: ArtistSearchResult[], heading = 'Artists') => {
    if (items.length === 0) return null;
    return (
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Users size={17} className="text-[#F28FB0]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#FBF0F2]">
            {heading} <span className="text-sm font-normal text-[#9C8085]">({items.length})</span>
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {items.map((artist) => (
            <button
              key={artist.id}
              type="button"
              onClick={() => onOpenArtist(artist)}
              className="soundline-card group flex flex-col items-center rounded-xl p-4 text-center"
            >
              <div className="mb-3 h-24 w-24 overflow-hidden rounded-full border border-[#F28FB0]/14 bg-[#2C1D18] sm:h-28 sm:w-28">
                {artist.imageUrl ? (
                  <img
                    src={artist.imageUrl}
                    alt={artist.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[#9C8085]">
                    <Users size={26} />
                  </div>
                )}
              </div>
              <p className="w-full truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                {artist.name}
              </p>
              <p className="mt-0.5 w-full truncate text-[11px] text-[#AB8E93]">
                {[formatArtistPopularity(artist) || 'Artist', artist.genre]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </button>
          ))}
        </div>
      </section>
    );
  };

  const renderAlbumGrid = (items: SearchAlbumResult[], heading: string) => {
    if (items.length === 0) return null;
    return (
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Disc3 size={17} className="text-[#F28FB0]" aria-hidden="true" />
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
              <p className="mt-0.5 truncate text-xs text-[#CDB3B8]">{alb.artist}</p>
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

  const renderRankedSongRow = (song: ArtistSongItem) => (
    <button
      key={song.id}
      type="button"
      onClick={() => onPlaySearchSong(song)}
      className="group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[#F28FB0]/[0.07] sm:gap-4"
    >
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[#F28FB0]/10 bg-[#2C1D18]">
        <ArtworkImage
          src={song.artworkUrl}
          alt={song.title}
          className="h-full w-full"
          iconSize={16}
        />
        <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
          <Play size={16} className="translate-x-[1px] fill-[#FBF0F2] text-[#FBF0F2]" />
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[#FBF0F2] group-hover:text-[#FFA6C4]">
          {song.title}
        </p>
        <p className="truncate text-xs text-[#C2A6AB]">
          {song.artist}
          {song.album ? ` · ${song.album}` : ''}
        </p>
      </div>

      <span className="hidden shrink-0 font-mono text-xs text-[#AB8E93] tabular-nums sm:block">
        {formatDuration(song.durationSeconds)}
      </span>
    </button>
  );

  const renderYtSongRow = (item: YouTubeSearchResult) => {
    const savedTrack = libraryByYtId.get(item.youtubeId);
    const isCurrent = Boolean(savedTrack && savedTrack.id === currentTrackId);

    return (
      <div
        key={item.youtubeId}
        onClick={() => {
          if (isCurrent) onTogglePause();
          else onPlayYouTubeResult(item, 'music');
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (isCurrent) onTogglePause();
            else onPlayYouTubeResult(item, 'music');
          }
        }}
        className={`group flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors sm:gap-4 ${
          isCurrent ? 'soundline-active-row' : 'hover:bg-[#F28FB0]/[0.07]'
        }`}
      >
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-[#F28FB0]/10 bg-[#2C1D18]">
          <ArtworkImage
            src={item.artworkUrl || item.thumbnailUrl}
            alt={item.title}
            className="h-full w-full"
            iconSize={16}
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            {isCurrent && isPlaying ? (
              <Pause size={16} className="fill-[#FBF0F2] text-[#FBF0F2]" />
            ) : (
              <Play size={16} className="translate-x-[1px] fill-[#FBF0F2] text-[#FBF0F2]" />
            )}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <p
            className={`truncate text-sm font-medium ${
              isCurrent ? 'text-[#FFA6C4]' : 'text-[#FBF0F2] group-hover:text-[#FBF0F2]'
            }`}
          >
            {item.title}
          </p>
          <p className="truncate text-xs text-[#C2A6AB]">
            {[item.artist, item.versionLabel || item.album].filter(Boolean).join(' · ')}
          </p>
        </div>

        <span
          className={`hidden font-mono text-xs tabular-nums sm:block ${
            item.isLive ? 'text-[#F28FB0]' : 'text-[#AB8E93]'
          }`}
        >
          {formatDuration(item.durationSeconds, item.isLive)}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSaveYouTubeResult(item);
            }}
            disabled={Boolean(savedTrack)}
            className={`inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              savedTrack
                ? 'bg-[#F28FB0]/10 text-[#FFA6C4] cursor-default'
                : 'soundline-transport-btn text-[#EAE3CE]'
            }`}
          >
            {savedTrack ? <Check size={13} /> : <Plus size={13} />}
            <span className="hidden sm:inline">{savedTrack ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddYouTubeResultToPlaylist(item);
            }}
            aria-label={`Add ${item.title} to playlist`}
            title="Add to playlist"
            className="soundline-transport-btn flex h-8 w-8 items-center justify-center rounded-lg text-[#B3BCCF]"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>
    );
  };

  const renderVideoCard = (item: YouTubeSearchResult) => {
    const savedTrack = libraryByYtId.get(item.youtubeId);
    return (
      <div
        key={item.youtubeId}
        className="soundline-card group flex flex-col rounded-xl p-3"
      >
        <button
          type="button"
          onClick={() => onPlayYouTubeResult(item, 'video')}
          className="relative mb-3 aspect-video w-full overflow-hidden rounded-lg bg-[#07090F]"
        >
          <ArtworkImage
            src={item.thumbnailUrl}
            alt={item.originalTitle || item.title}
            className="h-full w-full"
            iconSize={22}
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
            <span className="soundline-play-btn flex h-11 w-11 items-center justify-center rounded-full shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
              <Play size={18} className="translate-x-[1px] fill-current" />
            </span>
          </span>
          <span className="absolute right-2 bottom-2 rounded bg-[#1A110E]/85 px-1.5 py-0.5 font-mono text-[11px] text-[#FBF0F2] tabular-nums">
            {formatDuration(item.durationSeconds, item.isLive)}
          </span>
        </button>

        <p className="line-clamp-2 text-sm font-medium leading-snug text-[#FBF0F2] group-hover:text-[#FFA6C4]">
          {item.originalTitle || item.title}
        </p>
        <p className="mt-1 truncate text-xs text-[#C2A6AB]">
          {[item.versionLabel || 'Music Video', item.channelName, item.viewsText]
            .filter(Boolean)
            .join(' · ')}
        </p>

        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPlayYouTubeResult(item, 'video')}
            className="soundline-transport-btn inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium text-[#FBF0F2]"
          >
            <Film size={13} />
            <span>Watch video</span>
          </button>
          <button
            type="button"
            onClick={() => onSaveYouTubeResult(item)}
            disabled={Boolean(savedTrack)}
            title={savedTrack ? 'Saved in library' : 'Save to library'}
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              savedTrack
                ? 'bg-[#F28FB0]/12 text-[#FFA6C4]'
                : 'soundline-transport-btn text-[#B3BCCF]'
            }`}
          >
            {savedTrack ? <Check size={13} /> : <Plus size={14} />}
          </button>
        </div>
      </div>
    );
  };

  const hasAnyResult =
    matchedGenres.length > 0 ||
    artists.length > 0 ||
    rankedSongs.length > 0 ||
    audioResults.length > 0 ||
    videoResults.length > 0 ||
    albums.length > 0;

  const renderGenresSection = (items: GenreCollectionSummary[], featured = false) => {
    if (items.length === 0) return null;
    const hero = featured ? items[0] : null;
    const rest = featured ? items.slice(1) : items;

    return (
      <section key="genres-results" className="space-y-4">
        {hero && (
          <button
            type="button"
            onClick={() => onOpenGenre(hero.id)}
            className="group relative flex w-full flex-col gap-5 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#231714] p-5 text-left transition-all duration-200 hover:border-[#F28FB0]/40 sm:flex-row sm:items-center sm:p-6"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full opacity-20 blur-3xl"
              style={{ background: hero.accentColor }}
            />
            <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-white/[0.1] bg-[#231714] shadow-xl sm:h-32 sm:w-32">
              {hero.coverUrls.length >= 4 ? (
                <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-[#1A110E]">
                  {hero.coverUrls.slice(0, 4).map((url, idx) => (
                    <ArtworkImage
                      key={`${hero.id}-sg-${idx}`}
                      src={url}
                      alt={hero.name}
                      accentColor={hero.accentColor}
                      className="h-full w-full"
                      iconSize={16}
                    />
                  ))}
                </div>
              ) : (
                <ArtworkImage
                  src={hero.coverUrls[0]}
                  alt={hero.name}
                  accentColor={hero.accentColor}
                  className="h-full w-full"
                  iconSize={28}
                />
              )}
            </div>
            <div className="relative min-w-0 flex-1 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-[0.16em] text-[#F28FB0] uppercase">
                Genre Collection{hero.matchedTerm ? ` · ${hero.matchedTerm}` : ''}
              </p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#FBF0F2] group-hover:text-[#FFA6C4] sm:text-3xl">
                {hero.name}
              </h2>
              <p className="line-clamp-2 max-w-2xl text-xs leading-relaxed text-[#CDB3B8] sm:text-sm">
                {hero.description}
              </p>
              <p className="pt-1 text-xs text-[#AB8E93]">
                {hero.subgenres.slice(0, 4).join(' · ')}
              </p>
            </div>
            <span className="relative inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#F28FB0]/35 bg-[#F28FB0]/12 px-4 py-2 text-xs font-semibold text-[#FFA6C4] sm:self-center">
              <span>Explore collection</span>
              <ChevronRight size={14} />
            </span>
          </button>
        )}

        {rest.length > 0 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rest.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onOpenGenre(g.id)}
                className="soundline-card group flex items-center gap-3.5 rounded-xl p-3 text-left"
              >
                <ArtworkImage
                  src={g.coverUrls[0]}
                  alt={g.name}
                  accentColor={g.accentColor}
                  className="h-14 w-14 shrink-0 rounded-lg border border-white/[0.08]"
                  iconSize={18}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-base font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                    {g.name}
                  </p>
                  <p className="truncate text-xs text-[#C2A6AB]">{g.tagline}</p>
                </div>
                <ChevronRight size={15} className="shrink-0 text-[#667085] group-hover:text-[#F28FB0]" />
              </button>
            ))}
          </div>
        )}
      </section>
    );
  };

  const songsSection =
    rankedSongs.length > 0 ? (
      <section key="ranked-songs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Music size={17} className="text-[#F28FB0]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#FBF0F2]">
              Songs <span className="text-sm font-normal text-[#9C8085]">({rankedSongs.length})</span>
            </h2>
          </div>
          {activeTab === 'all' && rankedSongs.length > 8 && (
            <button
              type="button"
              onClick={() => setActiveTab('songs')}
              className="text-xs font-medium text-[#C2A6AB] hover:text-[#FFA6C4]"
            >
              Show all ({rankedSongs.length})
            </button>
          )}
        </div>
        <div className="divide-y divide-[#F28FB0]/[0.06]">
          {(activeTab === 'all' ? rankedSongs.slice(0, 8) : rankedSongs).map(renderRankedSongRow)}
        </div>
      </section>
    ) : audioResults.length > 0 ? (
      <section key="yt-songs">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Music size={17} className="text-[#F28FB0]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#FBF0F2]">
              Songs <span className="text-sm font-normal text-[#9C8085]">({audioResults.length})</span>
            </h2>
          </div>
        </div>
        <div className="divide-y divide-[#F28FB0]/[0.06]">
          {(activeTab === 'all' ? audioResults.slice(0, 8) : audioResults).map(renderYtSongRow)}
        </div>
      </section>
    ) : null;

  const videosSection = videoResults.length > 0 && (
    <section key="videos">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Film size={17} className="text-[#F28FB0]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#FBF0F2]">
            Music Videos <span className="text-sm font-normal text-[#9C8085]">({videoResults.length})</span>
          </h2>
        </div>
        {activeTab === 'all' && videoResults.length > 6 && (
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className="text-xs font-medium text-[#C2A6AB] hover:text-[#FFA6C4]"
          >
            Show all ({videoResults.length})
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(activeTab === 'all' ? videoResults.slice(0, 6) : videoResults).map(renderVideoCard)}
      </div>
    </section>
  );

  const librarySection = matchingLibrary.length > 0 && (
    <section key="library">
      <h2 className="mb-3 text-lg font-bold text-[#FBF0F2]">In your library</h2>
      <TrackTable
        tracks={matchingLibrary}
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        likedSet={likedSet}
        onPlayTrack={onPlayTrack}
        onTogglePause={onTogglePause}
        onToggleLike={onToggleLike}
        onAddToQueue={onAddToQueue}
        onOpenAddToPlaylist={onOpenAddToPlaylist}
      />
    </section>
  );

  return (
    <div className="animate-view-enter space-y-7 pb-14 pt-1">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#FBF0F2] sm:text-3xl">
            {lastSearchedQuery ? `Results for “${lastSearchedQuery}”` : 'Search music'}
          </h1>
          <p className="mt-1 text-xs text-[#C2A6AB]">
            Artists, popular songs, studio albums, EPs, singles, and official music videos.
          </p>
        </div>

        {!lastSearchedQuery && (
          <div className="flex flex-wrap items-center gap-2">
            {SUGGESTED_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  onPickSuggestion?.(term);
                  void runSearch(term);
                }}
                className="soundline-transport-btn rounded-lg px-3 py-1.5 text-xs font-medium text-[#C3CADB] whitespace-nowrap shrink-0"
              >
                {term}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Filter tabs */}
      {lastSearchedQuery && !loading && hasAnyResult && (
        <div className="soundline-surface-soft flex w-fit flex-wrap items-center gap-1 rounded-xl p-1">
          {(
            [
              { id: 'all', label: 'All' },
              ...(matchedGenres.length > 0
                ? [{ id: 'genres' as const, label: `Genres (${matchedGenres.length})` }]
                : []),
              { id: 'artists', label: `Artists (${artists.length})` },
              { id: 'songs', label: `Songs (${totalSongCount})` },
              { id: 'albums', label: `Studio Albums (${fullAlbums.length})` },
              { id: 'eps-singles', label: `EPs, Singles & More (${epsAndSingles.length})` },
              { id: 'videos', label: `Music Videos (${videoResults.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-[#F28FB0]/14 text-[#FFA6C4]'
                  : 'text-[#C2A6AB] hover:text-[#FBF0F2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2.5 py-10 text-sm text-[#CDB3B8]">
          <Loader2 size={17} className="animate-spin text-[#F28FB0]" />
          <span>Searching genres, artists, songs, albums, and music videos...</span>
        </div>
      )}

      {!loading && searchError && (
        <div className="rounded-xl border border-[#F28FB0]/28 bg-[#F28FB0]/10 p-4 text-sm text-[#FBF0F2]">
          {searchError}
        </div>
      )}

      {/* ALL tab — unified view showing Top Matches (artists + songs side by side) plus every category together */}
      {!loading && !searchError && activeTab === 'all' && (
        <>
          {queryIntent !== 'genre' && (primaryArtist || rankedSongs.length > 0) && (
            <section key="top-matches" className="space-y-3">
              <h2 className="text-lg font-bold text-[#FBF0F2]">Top Matches</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {rankedSongs[0] && (
                  <button
                    type="button"
                    onClick={() => onPlaySearchSong(rankedSongs[0])}
                    className="soundline-card group flex items-center gap-3.5 rounded-xl p-3.5 text-left"
                  >
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-white/[0.1] bg-[#2C1D18]">
                      <ArtworkImage
                        src={rankedSongs[0].artworkUrl}
                        alt={rankedSongs[0].title}
                        className="h-full w-full"
                        iconSize={20}
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                        <Play size={18} className="translate-x-[1px] fill-[#F28FB0] text-[#F28FB0]" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold tracking-wider text-[#F28FB0] uppercase">
                        Song
                      </p>
                      <p className="truncate text-sm font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                        {rankedSongs[0].title}
                      </p>
                      <p className="truncate text-xs text-[#CDB3B8]">
                        {rankedSongs[0].artist}
                        {rankedSongs[0].album ? ` · ${rankedSongs[0].album}` : ''}
                      </p>
                    </div>
                  </button>
                )}

                {primaryArtist && (
                  <button
                    type="button"
                    onClick={() => onOpenArtist(primaryArtist)}
                    className="soundline-card group flex items-center gap-3.5 rounded-xl p-3.5 text-left"
                  >
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#F28FB0]/28 bg-[#2C1D18]">
                      {primaryArtist.imageUrl ? (
                        <img
                          src={primaryArtist.imageUrl}
                          alt={primaryArtist.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[#AB8E93]">
                          <Users size={22} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold tracking-wider text-[#F28FB0] uppercase">
                        Artist
                      </p>
                      <p className="truncate text-sm font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                        {primaryArtist.name}
                      </p>
                      <p className="truncate text-xs text-[#CDB3B8]">
                        {formatArtistPopularity(primaryArtist) || primaryArtist.genre || 'View artist'}
                      </p>
                    </div>
                  </button>
                )}

                {albums[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(albums[0])}
                    className="soundline-card group flex items-center gap-3.5 rounded-xl p-3.5 text-left"
                  >
                    <ArtworkImage
                      src={albums[0].artworkUrl}
                      alt={albums[0].title}
                      className="h-14 w-14 shrink-0 rounded-lg border border-white/[0.1]"
                      iconSize={20}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold tracking-wider text-[#F28FB0] uppercase">
                        {formatReleaseLabelShort(albums[0].releaseType)}
                      </p>
                      <p className="truncate text-sm font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                        {albums[0].title}
                      </p>
                      <p className="truncate text-xs text-[#CDB3B8]">{albums[0].artist}</p>
                    </div>
                  </button>
                )}
              </div>
            </section>
          )}

          {queryIntent === 'genre' ? (
            <>
              {renderGenresSection(matchedGenres, true)}
              {fullAlbums.length > 0 && renderAlbumGrid(fullAlbums.slice(0, 12), 'Albums')}
              {artists.length > 0 && renderArtistsGrid(artists.slice(0, 6), 'Key Artists')}
              {songsSection}
              {epsAndSingles.length > 0 &&
                renderAlbumGrid(epsAndSingles.slice(0, 8), 'EPs, Singles & More')}
              {videosSection}
              {librarySection}
            </>
          ) : (
            <>
              {matchedGenres.length > 0 && renderGenresSection(matchedGenres, false)}
              {songsSection}
              {artists.length > 0 && renderArtistsGrid(artists.slice(0, 8), 'Artists')}
              {primaryArtist && primaryArtist.bio && renderPrimaryArtistHero(primaryArtist)}
              {fullAlbums.length > 0 && renderAlbumGrid(fullAlbums.slice(0, 12), 'Studio Albums')}
              {epsAndSingles.length > 0 &&
                renderAlbumGrid(epsAndSingles.slice(0, 12), 'EPs, Singles & Other Releases')}
              {videosSection}
              {librarySection}
            </>
          )}
        </>
      )}

      {!loading && !searchError && activeTab === 'genres' && (
        matchedGenres.length > 0
          ? renderGenresSection(matchedGenres, true)
          : <p className="py-8 text-sm text-[#C2A6AB]">No genre collections matched this search.</p>
      )}

      {!loading && !searchError && activeTab === 'artists' && (
        artists.length > 0
          ? renderArtistsGrid(artists, 'Artists')
          : <p className="py-8 text-sm text-[#C2A6AB]">No artists matched this search.</p>
      )}

      {!loading && !searchError && activeTab === 'songs' && (
        <div className="space-y-8">
          {rankedSongs.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <Music size={17} className="text-[#F28FB0]" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#FBF0F2]">
                  Songs <span className="text-sm font-normal text-[#9C8085]">({rankedSongs.length})</span>
                </h2>
              </div>
              <div className="divide-y divide-[#F28FB0]/[0.06]">
                {rankedSongs.map(renderRankedSongRow)}
              </div>
            </section>
          )}
          {audioResults.length > 0 && (
            <section>
              <h2 className="mb-3 text-base font-semibold text-[#C3CADB]">
                Audio Uploads <span className="text-sm font-normal text-[#9C8085]">({audioResults.length})</span>
              </h2>
              <div className="divide-y divide-[#F28FB0]/[0.06]">
                {audioResults.map(renderYtSongRow)}
              </div>
            </section>
          )}
          {rankedSongs.length === 0 && audioResults.length === 0 && (
            <p className="py-8 text-sm text-[#9C8085]">No songs matched this search.</p>
          )}
        </div>
      )}

      {!loading && !searchError && activeTab === 'albums' && (
        fullAlbums.length > 0
          ? renderAlbumGrid(fullAlbums, 'Studio Albums')
          : <p className="py-8 text-sm text-[#9C8085]">No studio albums matched this search.</p>
      )}

      {!loading && !searchError && activeTab === 'eps-singles' && (
        epsAndSingles.length > 0
          ? renderAlbumGrid(epsAndSingles, 'EPs, Singles & Other Releases')
          : <p className="py-8 text-sm text-[#9C8085]">No EPs, singles, or other releases matched this search.</p>
      )}

      {!loading && !searchError && activeTab === 'videos' && (
        videoResults.length > 0
          ? videosSection
          : <p className="py-8 text-sm text-[#9C8085]">No music videos matched this search.</p>
      )}

      {!loading && !searchError && lastSearchedQuery && !hasAnyResult && (
        <div className="soundline-surface-soft rounded-xl p-10 text-center">
          <p className="text-sm font-medium text-[#FBF0F2]">No results found</p>
          <p className="mt-1 text-xs text-[#C2A6AB]">
            Try a different keyword or paste a direct YouTube URL in Import.
          </p>
        </div>
      )}
    </div>
  );
}
