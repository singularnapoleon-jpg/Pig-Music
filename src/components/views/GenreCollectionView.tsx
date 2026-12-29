import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Play, Shuffle } from 'lucide-react';
import { formatDuration } from '../../lib/youtube';
import type { ArtistSongItem, GenreCollectionDetail } from '../../types';
import { ArtworkImage } from '../ArtworkImage';

interface GenreCollectionViewProps {
  genreId: string;
  onBack: () => void;
  onOpenGenre: (genreId: string) => void;
  onOpenAlbum: (collectionId: number, fallbackTitle?: string) => void;
  onOpenArtist: (artistName: string, artistId?: number) => void;
  onPlaySong: (song: ArtistSongItem, contextSongs?: ArtistSongItem[], shuffle?: boolean) => void;
  onSearchSubgenre: (term: string) => void;
}

export function GenreCollectionView({
  genreId,
  onBack,
  onOpenGenre,
  onOpenAlbum,
  onOpenArtist,
  onPlaySong,
  onSearchSubgenre,
}: GenreCollectionViewProps) {
  const [detail, setDetail] = useState<GenreCollectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/genres/${encodeURIComponent(genreId)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('Genre not found.');
        const data = (await r.json()) as GenreCollectionDetail;
        if (!cancelled) setDetail(data);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load this genre collection right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [genreId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-28 text-sm text-[#CDB3B8]">
        <Loader2 size={22} className="animate-spin text-[#F28FB0]" />
        <span>Loading genre collection...</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-sm text-[#CDB3B8]">{error || 'Genre collection unavailable.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.1] px-4 py-2 text-xs font-medium text-[#FBF0F2] hover:border-[#F28FB0]/40"
        >
          <ArrowLeft size={14} />
          <span>All genres</span>
        </button>
      </div>
    );
  }

  const heroCovers = detail.coverUrls.slice(0, 4);

  return (
    <div className="animate-view-enter space-y-10 pb-14 pt-1">
      {/* Back breadcrumb */}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#CDB3B8] transition-colors hover:text-[#FBF0F2]"
      >
        <ArrowLeft size={14} />
        <span>All genres</span>
      </button>

      {/* Album-style collection header */}
      <header className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#231714] p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 h-72 w-72 rounded-full opacity-20 blur-3xl"
          style={{ background: detail.accentColor }}
        />

        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end">
          <div className="h-36 w-36 shrink-0 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#231714] shadow-2xl sm:h-44 sm:w-44">
            {heroCovers.length >= 4 ? (
              <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-px bg-[#1A110E]">
                {heroCovers.map((url, idx) => (
                  <ArtworkImage
                    key={`${detail.id}-hero-${idx}`}
                    src={url}
                    alt={detail.name}
                    accentColor={detail.accentColor}
                    className="h-full w-full"
                    iconSize={18}
                  />
                ))}
              </div>
            ) : (
              <ArtworkImage
                src={heroCovers[0]}
                alt={detail.name}
                accentColor={detail.accentColor}
                className="h-full w-full"
                iconSize={38}
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <p className="text-[11px] font-semibold tracking-[0.16em] text-[#F28FB0] uppercase">
              Genre Collection
            </p>
            <h1 className="font-display text-4xl font-bold tracking-tight text-[#FBF0F2] sm:text-5xl">
              {detail.name}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#CDB3B8]">
              {detail.description}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {detail.tracks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onPlaySong(detail.tracks[0], detail.tracks, false)}
                    className="soundline-play-btn inline-flex h-10 items-center gap-2 rounded-full px-6 text-sm font-semibold"
                  >
                    <Play size={15} className="translate-x-[1px] fill-current" />
                    <span>Play collection</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaySong(detail.tracks[0], detail.tracks, true)}
                    className="inline-flex h-10 items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-5 text-xs font-medium text-[#FBF0F2] transition-colors hover:border-[#F28FB0]/40 hover:bg-white/[0.08]"
                  >
                    <Shuffle size={14} />
                    <span>Shuffle</span>
                  </button>
                </>
              )}
              <span className="text-xs text-[#9C8085] tabular-nums">
                {detail.albums.length + detail.nicheAlbums.length} albums · {detail.tracks.length} tracks
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Subgenres strip (plain interactive editorial links) */}
      {detail.subgenres.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-semibold tracking-[0.14em] text-[#9C8085] uppercase">
            Explore subgenres
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {detail.subgenres.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => onSearchSubgenre(sub)}
                className="border-b border-transparent pb-0.5 text-sm font-medium text-[#C3CADB] transition-colors hover:border-[#F28FB0] hover:text-[#FFA6C4]"
              >
                {sub}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Essential Albums */}
      {detail.albums.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
            Essential {detail.name} albums
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {detail.albums.map((album) => (
              <button
                key={album.collectionId}
                type="button"
                onClick={() => onOpenAlbum(album.collectionId, album.title)}
                className="soundline-card group rounded-2xl p-3 text-left"
              >
                <div className="relative overflow-hidden rounded-xl border border-white/[0.06]">
                  <ArtworkImage
                    src={album.artworkUrl}
                    alt={album.title}
                    accentColor={detail.accentColor}
                    className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    iconSize={28}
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

      {/* Top Tracks */}
      {detail.tracks.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
            Key tracks
          </h2>
          <div className="divide-y divide-white/[0.05] overflow-hidden rounded-2xl border border-white/[0.07] bg-[#231714]/75">
            {detail.tracks.slice(0, 14).map((song, idx) => (
              <button
                key={`${song.id}-${idx}`}
                type="button"
                onClick={() => onPlaySong(song, detail.tracks, false)}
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

      {/* Deeper Cuts / Niche Albums */}
      {detail.nicheAlbums.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
              Deeper cuts
            </h2>
            <p className="mt-0.5 text-xs text-[#C2A6AB]">
              Less obvious releases and underground favorites across {detail.name}.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {detail.nicheAlbums.map((album) => (
              <button
                key={`niche-${album.collectionId}`}
                type="button"
                onClick={() => onOpenAlbum(album.collectionId, album.title)}
                className="soundline-card group rounded-2xl p-3 text-left"
              >
                <div className="relative overflow-hidden rounded-xl border border-white/[0.06]">
                  <ArtworkImage
                    src={album.artworkUrl}
                    alt={album.title}
                    accentColor={detail.accentColor}
                    className="aspect-square w-full transition-transform duration-300 group-hover:scale-[1.03]"
                    iconSize={28}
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

      {/* Featured Artists */}
      {detail.artists.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#FBF0F2]">
            Key artists
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {detail.artists.map((artist) => (
              <button
                key={`${artist.id}-${artist.name}`}
                type="button"
                onClick={() => onOpenArtist(artist.name, artist.deezerId)}
                className="soundline-card group flex flex-col items-center rounded-2xl p-3 text-center"
              >
                <ArtworkImage
                  src={artist.imageUrl}
                  alt={artist.name}
                  accentColor={detail.accentColor}
                  className="h-24 w-24 rounded-full border border-white/[0.08] transition-transform duration-300 group-hover:scale-[1.04]"
                  iconSize={24}
                />
                <p className="mt-2.5 w-full truncate text-xs font-semibold text-[#FBF0F2]">
                  {artist.name}
                </p>
                {artist.spotifyMonthlyListeners && artist.spotifyMonthlyListeners > 0 && (
                  <p className="mt-0.5 w-full truncate text-[10.5px] text-[#AB8E93] tabular-nums">
                    {artist.spotifyMonthlyListeners >= 1_000_000
                      ? `${(artist.spotifyMonthlyListeners / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
                      : `${Math.round(artist.spotifyMonthlyListeners / 1_000)}K`}{' '}
                    monthly listeners
                    {artist.trend === 'up' ? ' ↑' : artist.trend === 'down' ? ' ↓' : ''}
                  </p>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Related genres */}
      {detail.relatedGenres.length > 0 && (
        <section className="space-y-3 border-t border-white/[0.06] pt-6">
          <h2 className="text-[11px] font-semibold tracking-[0.14em] text-[#9C8085] uppercase">
            Related sounds
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {detail.relatedGenres.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onOpenGenre(rel.id)}
                className="group flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#231714] px-4 py-3 text-left transition-colors hover:border-[#F28FB0]/35 hover:bg-[#2F1F1A]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#FBF0F2]">{rel.name}</p>
                  <p className="truncate text-xs text-[#C2A6AB]">{rel.tagline}</p>
                </div>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-[#F28FB0] opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
