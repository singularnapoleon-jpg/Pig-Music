import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Film,
  Loader2,
  Play,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type { ChartDetail, ChartTrackItem } from '../../types';
import { ArtworkImage } from '../ArtworkImage';

interface DiscoveryChartViewProps {
  chartId: string;
  playingKey: string | null;
  onPlayChartTrack: (
    item: ChartTrackItem,
    chart: ChartDetail,
    mode: 'music' | 'video',
  ) => void;
  onSaveChartTrack: (item: ChartTrackItem, chart: ChartDetail) => void;
  onSaveEntireChart: (chart: ChartDetail) => Promise<void>;
}

export function DiscoveryChartView({
  chartId,
  playingKey,
  onPlayChartTrack,
  onSaveChartTrack,
  onSaveEntireChart,
}: DiscoveryChartViewProps) {
  const [chart, setChart] = useState<ChartDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  const loadChart = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/charts/${encodeURIComponent(chartId)}`);
      const payload = (await res.json()) as ChartDetail & { error?: string };
      if (!res.ok) throw new Error(payload.error || 'Could not load chart data.');
      setChart(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chart right now.');
      setChart(null);
    } finally {
      setLoading(false);
    }
  }, [chartId]);

  useEffect(() => {
    void loadChart();
  }, [loadChart]);

  if (loading) {
    return (
      <div className="space-y-4 pt-6">
        <div className="flex items-end gap-5">
          <div className="h-40 w-40 rounded-xl bg-white/[0.06] animate-pulse" />
          <div className="flex-1 space-y-3">
            <div className="h-3 w-28 rounded bg-white/[0.06] animate-pulse" />
            <div className="h-9 w-2/3 rounded bg-white/[0.08] animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-white/[0.05] animate-pulse" />
          </div>
        </div>
        <div className="space-y-2 pt-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-14 rounded-lg bg-white/[0.03] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !chart) {
    return (
      <div className="py-12 text-center">
        <AlertCircle size={28} className="mx-auto mb-3 text-[#FFD400]" />
        <p className="text-base font-semibold text-white">Chart unavailable</p>
        <p className="mt-1 text-sm text-zinc-400">{error || 'Unable to load this chart.'}</p>
        <button
          type="button"
          onClick={() => void loadChart()}
          className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#FFD400] px-4 text-xs font-semibold text-[#080A0F]"
        >
          <RefreshCw size={14} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const coverArt = chart.tracks.find((t) => t.artworkUrl)?.artworkUrl;

  return (
    <div className="animate-view-enter pb-12">
      <header
        className="-mx-4 -mt-4 mb-6 flex flex-col gap-5 px-5 pt-8 pb-6 sm:-mx-6 sm:flex-row sm:items-end sm:px-7"
        style={{
          background: `linear-gradient(180deg, ${chart.accentColor}aa 0%, ${chart.accentColor}26 70%, transparent 100%)`,
        }}
      >
        <ArtworkImage
          src={coverArt}
          alt={chart.title}
          accentColor={chart.accentColor}
          className="h-36 w-36 shrink-0 rounded-xl shadow-2xl sm:h-44 sm:w-44"
          iconSize={48}
        />

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-zinc-300">
            Discovery playlist · {chart.source} · {chart.updatedDate}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            {chart.title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-300/90">
            {chart.subtitle}
          </p>
          <p className="mt-3 text-xs text-zinc-300 tabular-nums">
            {chart.tracks.length} {chart.category === 'albums' ? 'releases' : 'tracks'}
          </p>
        </div>
      </header>

      {/* Actions */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={chart.tracks.length === 0}
          onClick={() => onPlayChartTrack(chart.tracks[0], chart, 'music')}
          className="soundline-play-btn inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
        >
          <Play size={17} className="fill-current" />
          <span>Play #1</span>
        </button>

        <button
          type="button"
          disabled={savingAll || chart.tracks.length === 0}
          onClick={async () => {
            setSavingAll(true);
            await onSaveEntireChart(chart);
            setSavingAll(false);
          }}
          className="soundline-transport-btn inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-[#EDF0F7] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {savingAll ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          <span>{savingAll ? 'Saving playlist...' : 'Save top 12 to library'}</span>
        </button>

        <button
          type="button"
          onClick={() => void loadChart()}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap shrink-0"
        >
          <RefreshCw size={13} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Chart tracklist */}
      <div className="w-full">
        <div className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 border-b border-white/[0.07] px-3 pb-2.5 text-xs font-medium text-zinc-400 md:grid-cols-[44px_minmax(0,2fr)_minmax(110px,1fr)_140px]">
          <span className="text-center tabular-nums">#</span>
          <span>Title</span>
          <span className="hidden md:block">
            {chart.category === 'awards' ? 'Year' : chart.category === 'billboard' ? 'Chart stats' : 'Genre'}
          </span>
          <span className="text-right pr-1">Actions</span>
        </div>

        <div className="divide-y divide-[#FFD400]/[0.05] pt-1">
          {chart.tracks.map((item) => {
            const isLoadingThis = playingKey === item.id;
            const moveDelta =
              typeof item.lastWeek === 'number' && item.lastWeek > 0
                ? item.lastWeek - item.rank
                : null;

            return (
              <div
                key={item.id}
                className="group grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-[#FFD400]/[0.07] md:grid-cols-[44px_minmax(0,2fr)_minmax(110px,1fr)_140px]"
              >
                <div className="text-center font-mono text-sm font-medium text-zinc-400 tabular-nums">
                  {isLoadingThis ? (
                    <Loader2 size={15} className="mx-auto animate-spin text-[#FFD400]" />
                  ) : (
                    item.rank
                  )}
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onPlayChartTrack(item, chart, 'music')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onPlayChartTrack(item, chart, 'music');
                  }}
                  className="flex min-w-0 items-center gap-3"
                >
                  <ArtworkImage
                    src={item.artworkUrl}
                    alt={item.title}
                    accentColor={chart.accentColor}
                    className="h-11 w-11 shrink-0 rounded"
                    iconSize={16}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                      {item.title}
                    </p>
                    <p className="truncate text-xs text-zinc-400">
                      {item.artist}
                      {item.album ? ` · ${item.album}` : ''}
                    </p>
                  </div>
                </div>

                <div className="hidden truncate text-xs text-zinc-400 tabular-nums md:block">
                  {chart.category === 'awards'
                    ? item.year || '—'
                    : item.peakPosition
                      ? `Peak #${item.peakPosition}${item.weeksOnChart ? ` · ${item.weeksOnChart}w` : ''}${
                          moveDelta === null ? '' : moveDelta > 0 ? ` · +${moveDelta}` : moveDelta < 0 ? ` · ${moveDelta}` : ''
                        }`
                      : item.genre || item.releaseDate || '—'}
                </div>

                <div className="flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => onPlayChartTrack(item, chart, 'music')}
                    aria-label={`Play ${item.title}`}
                    title="Play song"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-[#FFD400]"
                  >
                    <Play size={14} className="fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlayChartTrack(item, chart, 'video')}
                    aria-label={`Watch music video for ${item.title}`}
                    title="Watch music video"
                    className="hidden h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white sm:flex"
                  >
                    <Film size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveChartTrack(item, chart)}
                    aria-label={`Save ${item.title} to library`}
                    title="Add to library"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white"
                  >
                    <Plus size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
