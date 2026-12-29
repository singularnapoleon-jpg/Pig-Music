import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ListPlus,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { formatDuration } from '../../lib/youtube';
import type {
  ArtistSearchResult,
  ArtistSongItem,
  FinderMood,
  FinderPopularity,
  SeedRecommendationItem,
  SeedRecommendationsResponse,
  SeedSongInput,
  SimilarArtistItem,
  Track,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';

function toSeedExclusionKey(title: string, artist: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s*\([^)]*\)|\s*\[[^\]]*\]/g, '')
      .replace(/\s*-\s*(ep|single)$/i, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  return `${norm(title)}::${norm(artist)}`;
}

interface PlaylistFinderViewProps {
  libraryTracks: Track[];
  currentTrack: Track | null;
  onPlayTrack: (item: SeedRecommendationItem, all: SeedRecommendationItem[]) => void;
  onQueueTrack: (item: SeedRecommendationItem) => void;
  onOpenArtist?: (artist: ArtistSearchResult) => void;
  onSaveAsPlaylist: (
    title: string,
    items: SeedRecommendationItem[],
    onProgress: (done: number, total: number) => void,
  ) => Promise<void>;
}

const MOOD_OPTIONS: Array<{ id: FinderMood; label: string }> = [
  { id: 'any', label: 'Any mood' },
  { id: 'upbeat', label: 'Upbeat' },
  { id: 'chill', label: 'Chill' },
  { id: 'late-night', label: 'Late night' },
  { id: 'workout', label: 'Workout' },
  { id: 'sad', label: 'Melancholic' },
];

const POPULARITY_OPTIONS: Array<{ id: FinderPopularity; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'hits', label: 'Mainstream hits' },
  { id: 'deep-cuts', label: 'Hidden gems' },
];

export function PlaylistFinderView({
  libraryTracks,
  currentTrack,
  onPlayTrack,
  onQueueTrack,
  onOpenArtist,
  onSaveAsPlaylist,
}: PlaylistFinderViewProps) {
  const [seedQuery, setSeedQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<ArtistSongItem[]>([]);
  const [seeds, setSeeds] = useState<SeedSongInput[]>([]);
  const [mood, setMood] = useState<FinderMood>('any');
  const [popularity, setPopularity] = useState<FinderPopularity>('balanced');
  const [targetBpm, setTargetBpm] = useState<number>(0);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SeedRecommendationsResponse | null>(null);

  const dismissedKeysRef = useRef<Set<string>>(new Set());
  const shownKeysRef = useRef<Set<string>>(new Set());

  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{ done: number; total: number } | null>(null);
  const [showAudioProfile, setShowAudioProfile] = useState(false);

  // Debounced live catalog song search for adding seed songs
  useEffect(() => {
    const q = seedQuery.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { songs?: ArtistSongItem[] };
        setSuggestions(Array.isArray(data.songs) ? data.songs.slice(0, 6) : []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [seedQuery]);

  const addSeed = useCallback((song: SeedSongInput) => {
    setSeeds((prev) => {
      if (prev.length >= 6) return prev;
      const key = `${song.title.toLowerCase()}::${song.artist.toLowerCase()}`;
      if (prev.some((s) => `${s.title.toLowerCase()}::${s.artist.toLowerCase()}` === key)) {
        return prev;
      }
      return [...prev, song];
    });
    setSeedQuery('');
    setSuggestions([]);
    setError(null);
  }, []);

  const removeSeed = (id: string) => {
    setSeeds((prev) => prev.filter((s) => s.id !== id));
  };

  const handleGenerate = async (isRefresh = false) => {
    if (seeds.length === 0) {
      setError('Add at least one seed song to build your recommendations.');
      return;
    }
    if (!isRefresh) {
      shownKeysRef.current = new Set();
    }
    const excludedKeys = Array.from(
      new Set([
        ...Array.from(dismissedKeysRef.current),
        ...(isRefresh ? Array.from(shownKeysRef.current) : []),
      ]),
    );
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch('/api/recommendations/from-seeds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seeds: seeds.map((s) => ({ title: s.title, artist: s.artist })),
          mood,
          popularity,
          targetBpm: targetBpm >= 60 && targetBpm <= 190 ? targetBpm : undefined,
          excludedKeys,
          limit: 24,
        }),
      });
      const data = (await res.json()) as SeedRecommendationsResponse & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not generate recommendations right now.');
        return;
      }
      if (data.recommendations.length === 0 && isRefresh) {
        setError('No fresh tracks left with those exclusions. Try adding another seed or adjusting mood.');
        return;
      }
      for (const rec of data.recommendations) {
        shownKeysRef.current.add(toSeedExclusionKey(rec.title, rec.artist));
      }
      setResult(data);
    } catch {
      setError('Unable to reach the recommendation engine. Try again in a moment.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDismissTrack = (item: SeedRecommendationItem) => {
    dismissedKeysRef.current.add(toSeedExclusionKey(item.title, item.artist));
    setResult((prev) =>
      prev
        ? {
            ...prev,
            recommendations: prev.recommendations.filter((r) => r.id !== item.id),
          }
        : prev,
    );
  };

  const handleOpenSimilarArtist = (artist: SimilarArtistItem) => {
    if (!onOpenArtist) return;
    onOpenArtist({
      id: artist.id,
      deezerId: artist.deezerId,
      name: artist.name,
      imageUrl: artist.imageUrl,
      fans: artist.fans,
    });
  };

  const handleSave = async () => {
    if (!result || result.recommendations.length === 0 || saving) return;
    setSaving(true);
    setSaveProgress({ done: 0, total: result.recommendations.length });
    try {
      await onSaveAsPlaylist(result.playlistTitle, result.recommendations, (done, total) => {
        setSaveProgress({ done, total });
      });
    } finally {
      setSaving(false);
      setSaveProgress(null);
    }
  };

  const quickLibrarySeeds = libraryTracks
    .filter((t) => t.artist && t.artist !== 'YouTube' && t.artist !== 'YouTube Artist')
    .slice(0, 6);

  return (
    <div className="animate-view-enter mx-auto max-w-4xl space-y-8 pb-16 pt-2">
      <header className="border-b border-white/[0.06] pb-5">
        <h1 className="text-3xl font-bold tracking-tight text-[#FAFAFA]">Playlist Finder</h1>
        <p className="mt-1.5 text-sm text-[#8B95AC]">
          List up to six songs you love to discover similar tracks, tune the mood, and save a custom playlist.
        </p>
      </header>

      {/* Seed builder */}
      <section className="soundline-surface-soft space-y-5 rounded-2xl p-5 sm:p-6">
        <div className="relative">
          <label htmlFor="seed-song-search" className="mb-2 block text-xs font-medium text-[#B3BCCF]">
            Add seed songs ({seeds.length}/6)
          </label>
          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0A0D14] px-3.5 transition-colors focus-within:border-[#FFD400]/55">
            <Search size={15} className="shrink-0 text-[#6E788E]" />
            <input
              id="seed-song-search"
              type="text"
              value={seedQuery}
              disabled={seeds.length >= 6}
              onChange={(e) => setSeedQuery(e.target.value)}
              placeholder={
                seeds.length >= 6
                  ? 'Maximum 6 seed songs added'
                  : 'Search a song or artist (e.g. Blinding Lights, Positions)...'
              }
              className="h-11 min-w-0 flex-1 bg-transparent text-sm text-[#FAFAFA] placeholder-[#5E687E] focus:outline-none disabled:opacity-50"
            />
            {searching && <Loader2 size={14} className="shrink-0 animate-spin text-[#FFD400]" />}
          </div>

          {suggestions.length > 0 && (
            <div className="glass-drawer absolute right-0 left-0 z-20 mt-1.5 overflow-hidden rounded-xl border">
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() =>
                    addSeed({
                      id: s.id,
                      title: s.title,
                      artist: s.artist,
                      artworkUrl: s.artworkUrl,
                    })
                  }
                  className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#FFD400]/10"
                >
                  <ArtworkImage
                    src={s.artworkUrl}
                    alt={s.title}
                    className="h-9 w-9 shrink-0 rounded-md"
                    iconSize={13}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#EDF0F7]">{s.title}</p>
                    <p className="truncate text-xs text-[#8B95AC]">{s.artist}</p>
                  </div>
                  <Plus size={15} className="shrink-0 text-[#FFD400]" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Selected seed list */}
        {seeds.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {seeds.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-full border border-[#FFD400]/28 bg-[#FFD400]/10 py-1 pr-2.5 pl-1.5 text-xs text-[#FAFAFA]"
              >
                <ArtworkImage
                  src={s.artworkUrl}
                  alt={s.title}
                  className="h-6 w-6 shrink-0 rounded-full"
                  iconSize={10}
                />
                <span className="max-w-[190px] truncate font-medium">{s.title}</span>
                <span className="hidden max-w-[120px] truncate text-[#9BA3B8] sm:inline">
                  {s.artist}
                </span>
                <button
                  type="button"
                  onClick={() => removeSeed(s.id)}
                  aria-label={`Remove ${s.title}`}
                  className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[#8B95AC] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-[#6E788E]">Quick add</p>
            <div className="flex flex-wrap gap-1.5">
              {currentTrack && (
                <button
                  type="button"
                  onClick={() =>
                    addSeed({
                      id: currentTrack.id,
                      title: currentTrack.title,
                      artist: currentTrack.artist,
                      artworkUrl: currentTrack.artworkUrl || currentTrack.thumbnailUrl,
                    })
                  }
                  className="rounded-full border border-[#FFD400]/28 bg-[#FFD400]/10 px-3 py-1.5 text-xs font-medium text-[#FFE44D] transition-colors hover:bg-[#FFD400]/18"
                >
                  + Playing: {currentTrack.title}
                </button>
              )}
              {quickLibrarySeeds
                .filter((t) => t.id !== currentTrack?.id)
                .slice(0, 4)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() =>
                      addSeed({
                        id: t.id,
                        title: t.title,
                        artist: t.artist,
                        artworkUrl: t.artworkUrl || t.thumbnailUrl,
                      })
                    }
                    className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-[#C3CADB] transition-colors hover:border-[#FFD400]/30 hover:text-[#FAFAFA]"
                  >
                    + {t.title}
                  </button>
                ))}
              {!currentTrack && quickLibrarySeeds.length === 0 && (
                <span className="text-xs text-[#5E687E]">
                  Search for any track above to start building a custom mix.
                </span>
              )}
            </div>
          </div>
        )}

        {/* Mood, discovery balance & optional target BPM */}
        <div className="flex flex-col gap-4 border-t border-white/[0.06] pt-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-[#6E788E]">Mood</p>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMood(opt.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      mood === opt.id
                        ? 'bg-[#FFD400]/20 text-[#FFE44D]'
                        : 'bg-white/[0.04] text-[#8B95AC] hover:bg-white/[0.08] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-5">
              <div>
                <p className="mb-1.5 text-[11px] font-medium text-[#6E788E]">Discovery balance</p>
                <div className="flex flex-wrap gap-1.5">
                  {POPULARITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPopularity(opt.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        popularity === opt.id
                          ? 'bg-[#FFD400]/20 text-[#FFE44D]'
                          : 'bg-white/[0.04] text-[#8B95AC] hover:bg-white/[0.08] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-[180px]">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#6E788E]">
                  <label htmlFor="target-bpm-slider">Target tempo</label>
                  <span className="tabular-nums text-[#FFE44D]">
                    {targetBpm >= 60 ? `${targetBpm} BPM` : 'Auto'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="target-bpm-slider"
                    type="range"
                    min={0}
                    max={185}
                    step={5}
                    value={targetBpm < 60 && targetBpm > 0 ? 60 : targetBpm}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setTargetBpm(v < 60 ? 0 : v);
                    }}
                    className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/[0.12] accent-[#FFD400]"
                  />
                  {targetBpm >= 60 && (
                    <button
                      type="button"
                      onClick={() => setTargetBpm(0)}
                      className="text-[11px] text-[#6E788E] hover:text-[#FAFAFA]"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={generating || seeds.length === 0}
            onClick={() => void handleGenerate(false)}
            className="soundline-play-btn inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold whitespace-nowrap disabled:opacity-45"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />}
            <span>{generating ? 'Finding songs...' : 'Generate playlist'}</span>
          </button>
        </div>

        {error && <p className="text-xs text-[#FFE44D]">{error}</p>}
      </section>

      {/* Recommendations output */}
      {result && (
        <section className="space-y-6">
          {/* Header + actions */}
          <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#FFD400]">
                <Sparkles size={13} />
                <span>Generated mix · {result.recommendations.length} songs</span>
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#FAFAFA]">
                {result.playlistTitle}
              </h2>
            </div>

            <div className="flex flex-wrap shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={generating || seeds.length === 0}
                onClick={() => void handleGenerate(true)}
                title="Refresh with new songs without repeating dismissed or previously shown tracks"
                className="soundline-transport-btn inline-flex h-10 items-center gap-1.5 rounded-full border border-white/[0.1] px-4 text-xs font-medium text-[#DCE2EE] whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw size={13} className={generating ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                disabled={result.recommendations.length === 0}
                onClick={() => onPlayTrack(result.recommendations[0], result.recommendations)}
                className="soundline-play-btn inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold whitespace-nowrap disabled:opacity-45"
              >
                <Play size={13} className="translate-x-[1px] fill-current" />
                <span>Play all</span>
              </button>
              <button
                type="button"
                disabled={saving || result.recommendations.length === 0}
                onClick={() => void handleSave()}
                className="soundline-transport-btn inline-flex h-10 items-center gap-2 rounded-full border border-white/[0.1] px-4 text-xs font-medium text-[#EDF0F7] whitespace-nowrap disabled:opacity-50"
              >
                {saving ? <Loader2 size={13} className="animate-spin" /> : <ListPlus size={14} />}
                <span>
                  {saving && saveProgress
                    ? `Saving ${saveProgress.done}/${saveProgress.total}...`
                    : 'Save as playlist'}
                </span>
              </button>
              {result.seedProfile && (
                <button
                  type="button"
                  onClick={() => setShowAudioProfile((v) => !v)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    showAudioProfile
                      ? 'border-[#FFD400]/35 bg-[#FFD400]/12 text-[#FFE44D]'
                      : 'border-white/[0.08] text-[#8B95AC] hover:text-[#EDF0F7]'
                  }`}
                >
                  <Activity size={13} />
                  <span>Audio profile</span>
                </button>
              )}
            </div>
          </div>

          {/* Seed Audio Profile (optional collapsible summary so the tracklist stays centerpiece) */}
          {showAudioProfile && result.seedProfile && (
            <div className="soundline-surface-soft rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#FFE44D]">
                  <Activity size={13} />
                  <span>Seed audio profile</span>
                </p>
                <span className="text-[11px] text-[#6E788E]">
                  Estimated from track metadata &amp; detected BPM ({result.seedProfile.bpmDetectedCount}/{seeds.length} seeds measured)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <p className="text-[11px] text-[#7A849A]">Avg tempo</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums text-[#FAFAFA]">
                    {result.seedProfile.avgBpm} <span className="text-xs font-medium text-[#7A849A]">BPM</span>
                  </p>
                </div>
                {[
                  { label: 'Energy', value: result.seedProfile.energy },
                  { label: 'Danceability', value: result.seedProfile.danceability },
                  { label: 'Acousticness', value: result.seedProfile.acousticness },
                ].map((metric) => {
                  const pct = Math.round(metric.value * 100);
                  return (
                    <div key={metric.label}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#7A849A]">{metric.label}</span>
                        <span className="font-medium tabular-nums text-[#EDF0F7]">{pct}%</span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#FFD400]/70 to-[#F3DF84]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Track list */}
          <div className="divide-y divide-white/[0.04]">
            {result.recommendations.map((item, idx) => (
              <div
                key={item.id}
                className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-[#FFD400]/[0.06]"
              >
                <span className="w-5 shrink-0 text-right text-xs text-[#5E687E] tabular-nums">
                  {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => onPlayTrack(item, result.recommendations)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <ArtworkImage
                    src={item.artworkUrl}
                    alt={item.title}
                    className="h-10 w-10 shrink-0 rounded-md"
                    iconSize={15}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#EDF0F7] group-hover:text-[#FFE44D]">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-[#8B95AC]">
                      {item.artist}
                      {item.album ? ` · ${item.album}` : ''}
                    </p>
                  </div>
                </button>
                <div className="hidden min-w-0 max-w-[240px] flex-col items-end text-right md:flex">
                  <span className="w-full truncate text-xs text-[#7A849A]">{item.reason}</span>
                  {(item.moodTag || item.vocalStyle) && (
                    <span className="truncate text-[10px] text-[#5E687E]">
                      {[item.moodTag, item.vocalStyle].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
                <span className="w-10 shrink-0 text-right text-xs font-medium text-[#FFD400] tabular-nums">
                  {item.matchScore}%
                </span>
                <span className="hidden w-11 shrink-0 text-right text-xs text-[#6E788E] tabular-nums sm:inline">
                  {formatDuration(item.durationSeconds)}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onQueueTrack(item)}
                    aria-label={`Add ${item.title} to queue`}
                    title="Add to queue"
                    className="soundline-transport-btn flex h-8 w-8 items-center justify-center rounded-full text-[#8B95AC]"
                  >
                    <Plus size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissTrack(item)}
                    aria-label={`Dismiss ${item.title}`}
                    title="Not for me (won't recommend again)"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[#5E687E] transition-colors hover:bg-white/[0.08] hover:text-[#FAFAFA]"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Similar artists to explore */}
          {result.similarArtists && result.similarArtists.length > 0 && (
            <div className="space-y-3 border-t border-white/[0.06] pt-6">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[#FAFAFA]">
                <Users size={15} className="text-[#FFD400]" />
                <span>Discover similar artists</span>
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {result.similarArtists.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => handleOpenSimilarArtist(artist)}
                    className="group flex flex-col items-center gap-2 rounded-2xl border border-white/[0.05] bg-[#14120D] p-3.5 text-center transition-all hover:border-[#FFD400]/30 hover:bg-[#1C1911]"
                  >
                    <ArtworkImage
                      src={artist.imageUrl}
                      alt={artist.name}
                      className="h-20 w-20 rounded-full shadow-lg transition-transform duration-300 group-hover:scale-105"
                      iconSize={22}
                    />
                    <div className="w-full min-w-0">
                      <p className="truncate text-sm font-semibold text-[#FAFAFA] group-hover:text-[#FFE44D]">
                        {artist.name}
                      </p>
                      {artist.reason && (
                        <p className="mt-0.5 truncate text-[11px] text-[#6E788E]">
                          {artist.reason}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
