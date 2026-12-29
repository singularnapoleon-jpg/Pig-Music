import { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Disc3,
  Download,
  Film,
  Headphones,
  Play,
  Search,
  Trash2,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import { formatDuration } from '../../lib/youtube';
import type { ListeningHistoryEntry } from '../../types';
import { ArtworkImage } from '../ArtworkImage';
import { PigButtonEars, PigVinyl } from '../PigDecorations';

type DateRangeFilter = 'today' | 'yesterday' | '7d' | '30d' | 'all';
type ModeFilter = 'all' | 'audio' | 'video';
type HistoryTabMode = 'timeline' | 'top-songs' | 'top-artists';

interface HistoryViewProps {
  entries: ListeningHistoryEntry[];
  currentTrackYoutubeId?: string | null;
  isPlaying: boolean;
  onPlayEntry: (entry: ListeningHistoryEntry, listContext: ListeningHistoryEntry[]) => void;
  onPlayAll: (listContext: ListeningHistoryEntry[]) => void;
  onOpenArtist: (artistName: string) => void;
  onSearchAlbum: (albumTitle: string, artistName: string) => void;
  onRemoveEntry: (entryId: string) => void;
  onClearHistory: () => void;
}

function startOfDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatDayHeading(ts: number): string {
  const now = new Date();
  const todayStart = startOfDayMs(now);
  const yesterdayStart = todayStart - 86_400_000;
  const entryDay = startOfDayMs(new Date(ts));
  if (entryDay === todayStart) return 'Today';
  if (entryDay === yesterdayStart) return 'Yesterday';
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: new Date(ts).getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatPlayTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatListeningTotal(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0m';
  const mins = Math.round(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatHourLabel(hour: number): string {
  const period = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h} ${period}`;
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function HistoryView({
  entries,
  currentTrackYoutubeId,
  isPlaying,
  onPlayEntry,
  onPlayAll,
  onOpenArtist,
  onSearchAlbum,
  onRemoveEntry,
  onClearHistory,
}: HistoryViewProps) {
  const [range, setRange] = useState<DateRangeFilter>('all');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [viewMode, setViewMode] = useState<HistoryTabMode>('timeline');
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [visibleCount, setVisibleCount] = useState(60);

  const filtered = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDayMs(now);
    const yesterdayStart = todayStart - 86_400_000;
    const sevenDaysAgo = todayStart - 6 * 86_400_000;
    const thirtyDaysAgo = todayStart - 29 * 86_400_000;
    const q = query.trim().toLowerCase();

    return entries.filter((e) => {
      if (range === 'today' && e.playedAt < todayStart) return false;
      if (range === 'yesterday' && (e.playedAt < yesterdayStart || e.playedAt >= todayStart)) {
        return false;
      }
      if (range === '7d' && e.playedAt < sevenDaysAgo) return false;
      if (range === '30d' && e.playedAt < thirtyDaysAgo) return false;
      if (modeFilter === 'audio' && e.playbackMode === 'video') return false;
      if (modeFilter === 'video' && e.playbackMode !== 'video') return false;
      if (q) {
        const hay = `${e.title} ${e.artist} ${e.album || ''} ${e.genre || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, range, modeFilter, query]);

  // Rich aggregated stats over the active filtered window
  const analytics = useMemo(() => {
    let totalSeconds = 0;
    let videoPlays = 0;
    let audioPlays = 0;
    const hourCounts = new Array<number>(24).fill(0);
    const songMap = new Map<
      string,
      {
        key: string;
        count: number;
        totalSeconds: number;
        latest: ListeningHistoryEntry;
      }
    >();
    const artistMap = new Map<
      string,
      {
        name: string;
        count: number;
        totalSeconds: number;
        songs: Set<string>;
        artworkUrl?: string;
        latestAt: number;
      }
    >();

    for (const e of filtered) {
      const dur = Number.isFinite(e.durationSeconds) && e.durationSeconds > 0 ? e.durationSeconds : 0;
      totalSeconds += dur;
      if (e.playbackMode === 'video') videoPlays += 1;
      else audioPlays += 1;

      const hr = new Date(e.playedAt).getHours();
      if (hr >= 0 && hr < 24) hourCounts[hr] += 1;

      const songKey = `${e.artist.toLowerCase()}::${e.title.toLowerCase()}`;
      const existingSong = songMap.get(songKey);
      if (existingSong) {
        existingSong.count += 1;
        existingSong.totalSeconds += dur;
        if (e.playedAt > existingSong.latest.playedAt) existingSong.latest = e;
      } else {
        songMap.set(songKey, { key: songKey, count: 1, totalSeconds: dur, latest: e });
      }

      const artistKey = e.artist.toLowerCase();
      const existingArtist = artistMap.get(artistKey);
      if (existingArtist) {
        existingArtist.count += 1;
        existingArtist.totalSeconds += dur;
        existingArtist.songs.add(songKey);
        if (!existingArtist.artworkUrl && (e.artworkUrl || e.thumbnailUrl)) {
          existingArtist.artworkUrl = e.artworkUrl || e.thumbnailUrl;
        }
        if (e.playedAt > existingArtist.latestAt) existingArtist.latestAt = e.playedAt;
      } else {
        artistMap.set(artistKey, {
          name: e.artist,
          count: 1,
          totalSeconds: dur,
          songs: new Set([songKey]),
          artworkUrl: e.artworkUrl || e.thumbnailUrl,
          latestAt: e.playedAt,
        });
      }
    }

    const topSongs = Array.from(songMap.values()).sort(
      (a, b) => b.count - a.count || b.latest.playedAt - a.latest.playedAt,
    );
    const topArtists = Array.from(artistMap.values()).sort(
      (a, b) => b.count - a.count || b.totalSeconds - a.totalSeconds,
    );

    let peakHour = -1;
    let peakHourCount = 0;
    for (let h = 0; h < 24; h++) {
      if (hourCounts[h] > peakHourCount) {
        peakHourCount = hourCounts[h];
        peakHour = h;
      }
    }

    const playCountsByKey = new Map<string, number>();
    for (const [k, v] of songMap.entries()) {
      playCountsByKey.set(k, v.count);
    }

    return {
      totalSeconds,
      videoPlays,
      audioPlays,
      uniqueSongs: songMap.size,
      uniqueArtists: artistMap.size,
      topSongs,
      topArtists,
      peakHour,
      peakHourCount,
      hourCounts,
      playCountsByKey,
    };
  }, [filtered]);

  const visibleEntries = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  const grouped = useMemo(() => {
    const groups: Array<{
      heading: string;
      dayKey: number;
      totalSeconds: number;
      items: ListeningHistoryEntry[];
    }> = [];
    const map = new Map<
      number,
      { heading: string; dayKey: number; totalSeconds: number; items: ListeningHistoryEntry[] }
    >();
    for (const entry of visibleEntries) {
      const dayKey = startOfDayMs(new Date(entry.playedAt));
      let group = map.get(dayKey);
      if (!group) {
        group = { heading: formatDayHeading(entry.playedAt), dayKey, totalSeconds: 0, items: [] };
        map.set(dayKey, group);
        groups.push(group);
      }
      group.totalSeconds += entry.durationSeconds > 0 ? entry.durationSeconds : 0;
      group.items.push(entry);
    }
    return groups;
  }, [visibleEntries]);

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    const header = ['Played At', 'Title', 'Artist', 'Album', 'Genre', 'Duration (s)', 'Mode'];
    const rows = filtered.map((e) => [
      new Date(e.playedAt).toISOString(),
      e.title,
      e.artist,
      e.album || '',
      e.genre || '',
      String(e.durationSeconds || 0),
      e.playbackMode || 'audio',
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `swinesong-listening-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tabs: Array<{ id: DateRangeFilter; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: '7d', label: '7 Days' },
    { id: '30d', label: '30 Days' },
    { id: 'all', label: 'All Time' },
  ];

  const videoPct = filtered.length > 0 ? Math.round((analytics.videoPlays / filtered.length) * 100) : 0;
  const maxHourCount = Math.max(1, ...analytics.hourCounts);

  return (
    <div className="animate-view-enter space-y-6 pb-16 pt-2">
      <header className="flex flex-col gap-4 border-b border-[#F28FB0]/14 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <PigVinyl size={62} className="hidden shrink-0 sm:block" />
          <div>
            <p className="text-[11px] font-bold tracking-[0.18em] text-[#F28FB0] uppercase">
              Listening History &amp; Stats
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-[#FBF0F2] sm:text-4xl">
              Recently Played
            </h1>
            <p className="mt-1.5 text-xs text-[#C2A6AB] tabular-nums sm:text-sm">
              {filtered.length} {filtered.length === 1 ? 'play' : 'plays'} ·{' '}
              {analytics.uniqueSongs} {analytics.uniqueSongs === 1 ? 'song' : 'songs'} ·{' '}
              {analytics.uniqueArtists} {analytics.uniqueArtists === 1 ? 'artist' : 'artists'} ·{' '}
              {formatListeningTotal(analytics.totalSeconds)} listened
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => onPlayAll(filtered)}
            className="group/pig soundline-play-btn relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-bold whitespace-nowrap"
          >
            <PigButtonEars className="-top-[5px] w-[32px]" />
            <Play size={14} className="fill-current" />
            <span>Play session</span>
          </button>

          {filtered.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-white/[0.14] bg-black/50 px-3 text-xs font-semibold text-[#DEC7CA] transition-colors hover:border-[#F28FB0]/45 hover:text-white whitespace-nowrap"
              title="Export filtered listening history as CSV"
            >
              <Download size={13} />
              <span className="hidden sm:inline">Export CSV</span>
            </button>
          )}

          {entries.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-white/[0.14] bg-black/50 px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-[#F28FB0]/50 hover:text-white whitespace-nowrap"
            >
              <Trash2 size={13} />
              <span className="hidden sm:inline">Clear</span>
            </button>
          )}
        </div>
      </header>

      {confirmClear && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F28FB0]/35 bg-[#F28FB0]/10 px-4 py-3 text-xs text-[#FBF0F2]">
          <span>Clear all {entries.length} listening history entries? This cannot be undone.</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="rounded-lg border border-white/[0.16] px-3 py-1.5 font-medium text-zinc-200 hover:bg-white/[0.08]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                setConfirmClear(false);
              }}
              className="rounded-lg bg-[#F596B7] px-3 py-1.5 font-bold text-[#231316] hover:bg-[#FFADC9]"
            >
              Clear all
            </button>
          </div>
        </div>
      )}

      {/* Rich Listening Insights Summary Strip */}
      {filtered.length > 0 && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="soundline-surface-soft rounded-xl border border-[#F28FB0]/14 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#B09499] uppercase">
              <Clock size={12} className="text-[#F596B7]" />
              Listening Time
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#FBF0F2] tabular-nums">
              {formatListeningTotal(analytics.totalSeconds)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#B09499]">
              {filtered.length} recorded {filtered.length === 1 ? 'session' : 'sessions'}
            </p>
          </div>

          <div className="soundline-surface-soft rounded-xl border border-[#F28FB0]/14 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#B09499] uppercase">
              <User size={12} className="text-[#F596B7]" />
              Top Artist
            </p>
            <p className="mt-1.5 truncate font-display text-lg font-bold text-[#FBF0F2]">
              {analytics.topArtists[0]?.name || '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#B09499] tabular-nums">
              {analytics.topArtists[0]
                ? `${analytics.topArtists[0].count} ${analytics.topArtists[0].count === 1 ? 'play' : 'plays'} · ${analytics.topArtists[0].songs.size} tracks`
                : 'No plays yet'}
            </p>
          </div>

          <div className="soundline-surface-soft rounded-xl border border-[#F28FB0]/14 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#B09499] uppercase">
              <TrendingUp size={12} className="text-[#F596B7]" />
              Peak Hour
            </p>
            <p className="mt-1.5 font-display text-2xl font-bold text-[#FBF0F2] tabular-nums">
              {analytics.peakHour >= 0 ? formatHourLabel(analytics.peakHour) : '—'}
            </p>
            <p className="mt-0.5 text-[11px] text-[#B09499] tabular-nums">
              {analytics.peakHourCount > 0 ? `${analytics.peakHourCount} plays at this hour` : 'Keep listening'}
            </p>
          </div>

          <div className="soundline-surface-soft rounded-xl border border-[#F28FB0]/14 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.14em] text-[#B09499] uppercase">
              <Film size={12} className="text-[#F596B7]" />
              Audio vs Stage
            </p>
            <p className="mt-1.5 font-display text-lg font-bold text-[#FBF0F2] tabular-nums">
              {100 - videoPct}% Audio · {videoPct}% Video
            </p>
            <div className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
              <div
                className="h-full bg-[#F596B7] transition-all"
                style={{ width: `${100 - videoPct}%` }}
              />
              <div
                className="h-full bg-[#8C5944] transition-all"
                style={{ width: `${videoPct}%` }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Subtle 24-hour activity rhythm bar */}
      {filtered.length >= 2 && (
        <section className="soundline-surface-soft rounded-xl border border-[#F28FB0]/12 px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-[#F5D6E0]">
              <BarChart3 size={13} className="text-[#F596B7]" />
              Listening Rhythm by Hour
            </span>
            <span className="text-[#9C8085]">12 AM — 11 PM</span>
          </div>
          <div className="flex h-10 items-end gap-[3px]">
            {analytics.hourCounts.map((count, h) => {
              const pct = count > 0 ? Math.max(12, Math.round((count / maxHourCount) * 100)) : 6;
              return (
                <div
                  key={h}
                  title={`${formatHourLabel(h)}: ${count} ${count === 1 ? 'play' : 'plays'}`}
                  className={`flex-1 rounded-t-sm transition-all ${
                    count > 0 ? 'bg-[#F596B7]/85 hover:bg-[#FFADC9]' : 'bg-white/[0.06]'
                  }`}
                  style={{ height: `${pct}%` }}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Controls: View mode (Timeline / Top Songs / Top Artists) + Date pills + Audio/Video filter + Search */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="soundline-surface-soft flex items-center gap-1 rounded-xl p-1">
              {(
                [
                  { id: 'timeline', label: 'Timeline', icon: Clock },
                  { id: 'top-songs', label: 'Top Songs', icon: Disc3 },
                  { id: 'top-artists', label: 'Top Artists', icon: User },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewMode(id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    viewMode === id
                      ? 'bg-[#F596B7] text-[#231316]'
                      : 'text-[#C2A6AB] hover:text-[#FBF0F2]'
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="soundline-surface-soft flex items-center gap-1 rounded-xl p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'audio', label: 'Audio', icon: Headphones },
                  { id: 'video', label: 'Video', icon: Film },
                ] as Array<{ id: ModeFilter; label: string; icon?: typeof Film }>
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setModeFilter(id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    modeFilter === id
                      ? 'bg-[#F28FB0]/18 text-[#FFA6C4]'
                      : 'text-[#B09499] hover:text-[#FBF0F2]'
                  }`}
                >
                  {Icon && <Icon size={12} />}
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full lg:max-w-xs">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#AB8E93]"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by song, artist, album, or genre..."
              className="h-9 w-full rounded-lg border border-white/[0.12] bg-black/50 pr-8 pl-9 text-xs text-white placeholder-zinc-500 focus:border-[#F28FB0] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="soundline-surface-soft flex w-fit flex-wrap items-center gap-1 rounded-xl p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setRange(t.id);
                setVisibleCount(60);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                range === t.id
                  ? 'bg-[#F28FB0]/16 text-[#FFA6C4]'
                  : 'text-[#C2A6AB] hover:text-[#FBF0F2]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="soundline-surface-soft flex flex-col items-center justify-center rounded-2xl p-12 text-center">
          <PigVinyl size={74} className="mb-3" />
          <p className="text-sm font-semibold text-[#FBF0F2]">
            {entries.length === 0 ? 'No listening history yet' : 'No matching plays in this view'}
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#C2A6AB]">
            {entries.length === 0
              ? 'Songs are added automatically as soon as playback begins, in both audio and Stage video modes.'
              : 'Try switching date/mode filters or clearing your search query.'}
          </p>
        </div>
      ) : viewMode === 'top-songs' ? (
        <section className="space-y-2">
          {analytics.topSongs.slice(0, 40).map((item, idx) => {
            const maxCount = analytics.topSongs[0]?.count || 1;
            const barPct = Math.max(8, Math.round((item.count / maxCount) * 100));
            const e = item.latest;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() =>
                  onPlayEntry(
                    e,
                    analytics.topSongs.map((s) => s.latest),
                  )
                }
                className="group flex w-full items-center gap-3 rounded-xl border border-white/[0.06] bg-[#241612]/55 px-3 py-2.5 text-left transition-colors hover:border-[#F28FB0]/35 hover:bg-[#2F1E18]"
              >
                <span className="w-6 shrink-0 text-center font-mono text-xs font-bold text-[#F596B7] tabular-nums">
                  {idx + 1}
                </span>
                <ArtworkImage
                  src={e.artworkUrl || e.thumbnailUrl}
                  alt={e.title}
                  className="h-11 w-11 shrink-0 rounded-md border border-white/[0.08]"
                  iconSize={16}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                      {e.title}
                    </p>
                    <span className="shrink-0 font-mono text-xs font-bold text-[#F596B7] tabular-nums">
                      {item.count}×
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#C2A6AB]">
                    {e.artist}
                    {e.album ? ` · ${e.album}` : ''} · {formatListeningTotal(item.totalSeconds)}
                  </p>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#F596B7]/85"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      ) : viewMode === 'top-artists' ? (
        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {analytics.topArtists.slice(0, 30).map((artist, idx) => {
            const maxCount = analytics.topArtists[0]?.count || 1;
            const barPct = Math.max(10, Math.round((artist.count / maxCount) * 100));
            return (
              <button
                key={artist.name.toLowerCase()}
                type="button"
                onClick={() => onOpenArtist(artist.name)}
                className="group flex items-center gap-3.5 rounded-xl border border-white/[0.06] bg-[#241612]/55 p-3 text-left transition-colors hover:border-[#F28FB0]/35 hover:bg-[#2F1E18]"
              >
                <span className="w-5 shrink-0 text-center font-mono text-xs font-bold text-[#F596B7] tabular-nums">
                  {idx + 1}
                </span>
                <ArtworkImage
                  src={artist.artworkUrl}
                  alt={artist.name}
                  className="h-12 w-12 shrink-0 rounded-full border border-[#F28FB0]/25"
                  iconSize={18}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                      {artist.name}
                    </p>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#F5D6E0] tabular-nums">
                      {artist.count} {artist.count === 1 ? 'play' : 'plays'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B09499] tabular-nums">
                    {artist.songs.size} unique {artist.songs.size === 1 ? 'track' : 'tracks'} ·{' '}
                    {formatListeningTotal(artist.totalSeconds)}
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-[#F596B7]"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      ) : (
        <div className="space-y-8">
          {grouped.map((group) => (
            <section key={group.dayKey}>
              <div className="mb-2.5 flex items-center justify-between border-b border-white/[0.08] pb-2">
                <h2 className="text-sm font-bold tracking-wide text-[#FBF0F2]">{group.heading}</h2>
                <span className="text-xs text-[#AB8E93] tabular-nums">
                  {group.items.length} {group.items.length === 1 ? 'play' : 'plays'} ·{' '}
                  {formatListeningTotal(group.totalSeconds)}
                </span>
              </div>

              <div className="divide-y divide-white/[0.05]">
                {group.items.map((entry) => {
                  const isCurrent = Boolean(
                    currentTrackYoutubeId &&
                      (currentTrackYoutubeId === entry.youtubeId ||
                        currentTrackYoutubeId === entry.audioYoutubeId ||
                        currentTrackYoutubeId === entry.musicVideoYoutubeId),
                  );
                  const repeatCount =
                    analytics.playCountsByKey.get(
                      `${entry.artist.toLowerCase()}::${entry.title.toLowerCase()}`,
                    ) || 1;
                  return (
                    <div
                      key={entry.id}
                      onClick={() => onPlayEntry(entry, filtered)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onPlayEntry(entry, filtered);
                        }
                      }}
                      className={`group flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2.5 transition-colors sm:gap-4 ${
                        isCurrent ? 'soundline-active-row' : 'hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-md border border-white/[0.08] bg-[#2C1D18]">
                        <ArtworkImage
                          src={entry.artworkUrl || entry.thumbnailUrl}
                          alt={entry.title}
                          className="h-full w-full"
                          iconSize={16}
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
                          <Play
                            size={15}
                            className={`translate-x-[1px] fill-[#FBF0F2] text-[#FBF0F2] ${
                              isCurrent && isPlaying ? 'text-[#F596B7] fill-[#F596B7]' : ''
                            }`}
                          />
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p
                            className={`truncate text-sm font-medium ${
                              isCurrent ? 'text-[#FFA6C4]' : 'text-[#FBF0F2] group-hover:text-white'
                            }`}
                          >
                            {entry.title}
                          </p>
                          {repeatCount > 1 && (
                            <span
                              title={`Played ${repeatCount} times in this view`}
                              className="shrink-0 font-mono text-[10px] font-bold text-[#F596B7] tabular-nums"
                            >
                              {repeatCount}×
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#C2A6AB]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenArtist(entry.artist);
                            }}
                            className="truncate hover:text-[#FFA6C4] hover:underline"
                          >
                            {entry.artist}
                          </button>
                          {entry.album && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSearchAlbum(entry.album!, entry.artist);
                                }}
                                className="truncate hover:text-white hover:underline"
                              >
                                {entry.album}
                              </button>
                            </>
                          )}
                          {entry.playbackMode === 'video' ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[11px] text-[#F0A6BF]">Stage Video</span>
                            </>
                          ) : (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[11px] text-[#9C8085]">Audio</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="hidden shrink-0 text-right sm:block">
                        <p className="text-xs text-[#D1B8BC] tabular-nums">
                          {formatPlayTime(entry.playedAt)}
                        </p>
                        {entry.durationSeconds > 0 && (
                          <p className="font-mono text-[11px] text-[#9C8085] tabular-nums">
                            {formatDuration(entry.durationSeconds)}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveEntry(entry.id);
                        }}
                        aria-label={`Remove ${entry.title} from history`}
                        title="Remove from history"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#9C8085] opacity-70 transition-colors hover:bg-white/[0.08] hover:text-white sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          {filtered.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 60)}
                className="rounded-lg border border-white/[0.14] bg-white/[0.04] px-5 py-2 text-xs font-semibold text-[#F7E9EC] transition-colors hover:border-[#F28FB0]/45 hover:text-[#FFA6C4]"
              >
                Show more ({filtered.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
