import { useEffect, useState } from 'react';
import { Disc3, Loader2, Play, Plus, Upload } from 'lucide-react';
import { extractVideoId } from '../../lib/youtube';
import type { ChartDefinition, ChartDetail, ChartTrackItem, ViewRoute } from '../../types';
import { ArtworkImage } from '../ArtworkImage';

interface HomeViewProps {
  charts: ChartDefinition[];
  chartsLoading: boolean;
  onNavigate: (route: ViewRoute) => void;
  onPlayChartTrack: (
    item: ChartTrackItem,
    chart: ChartDetail | null,
    mode: 'music' | 'video',
  ) => void;
  onQuickImportPlay: (url: string) => Promise<string | null>;
}

const SECTION_ORDER: Array<{ key: ChartDefinition['category']; title: string; subtitle: string }> = [
  {
    key: 'billboard',
    title: 'Billboard Charts',
    subtitle: 'Official weekly rankings and genre charts updated from Billboard.',
  },
  {
    key: 'trending',
    title: 'Trending Right Now',
    subtitle: 'Most played songs and trending music videos across streaming.',
  },
  {
    key: 'genre',
    title: 'Top 50 by Genre',
    subtitle: 'Live genre charts powered by Apple iTunes Top Songs.',
  },
  {
    key: 'albums',
    title: 'New Releases & Top Albums',
    subtitle: 'Popular recent releases and trending albums.',
  },
  {
    key: 'awards',
    title: 'MTV Video Music Awards',
    subtitle: 'Historical Video of the Year winners from 1984 to present.',
  },
  {
    key: 'decades',
    title: 'Popular Music by Decade',
    subtitle: 'Historical Billboard Hot 100 snapshots from the 1980s through 2010s.',
  },
];

export function HomeView({
  charts,
  chartsLoading,
  onNavigate,
  onPlayChartTrack,
  onQuickImportPlay,
}: HomeViewProps) {
  const [quickUrl, setQuickUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Load live preview snapshots for top featured charts
  const [hot100, setHot100] = useState<ChartDetail | null>(null);
  const [applePopular, setApplePopular] = useState<ChartDetail | null>(null);
  const [ytTrending, setYtTrending] = useState<ChartDetail | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadPreview = async (id: string, setter: (d: ChartDetail) => void) => {
      try {
        const res = await fetch(`/api/charts/${id}`);
        if (!res.ok) return;
        const data = (await res.json()) as ChartDetail;
        if (!cancelled) setter(data);
      } catch {
        // leave card accessible even if preview fails
      }
    };

    void loadPreview('billboard-hot-100', setHot100);
    void loadPreview('apple-most-played', setApplePopular);
    void loadPreview('youtube-trending', setYtTrending);

    return () => {
      cancelled = true;
    };
  }, []);

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setQuickError(null);
    const trimmed = quickUrl.trim();
    if (!trimmed) return;
    if (!extractVideoId(trimmed)) {
      setQuickError('Paste a valid YouTube video URL or 11-character ID.');
      return;
    }
    setImporting(true);
    const err = await onQuickImportPlay(trimmed);
    setImporting(false);
    if (err) setQuickError(err);
    else setQuickUrl('');
  };

  const chartPreviews = new Map<string, ChartDetail>();
  if (hot100) chartPreviews.set(hot100.id, hot100);
  if (applePopular) chartPreviews.set(applePopular.id, applePopular);
  if (ytTrending) chartPreviews.set(ytTrending.id, ytTrending);

  const featuredHighlights = [hot100, applePopular, ytTrending].filter(
    (c): c is ChartDetail => Boolean(c && c.tracks.length > 0),
  );

  return (
    <div className="animate-view-enter space-y-10 pb-12 pt-2">
      {/* Quick URL import */}
      <section className="flex flex-col gap-4 border-b border-[#FFD400]/12 pb-5 xl:flex-row xl:items-center xl:justify-between">
        <p className="text-sm text-[#8B95AC]">
          Explore live Billboard charts, genre Top 50s, trending music, and historical collections.
        </p>

        <form onSubmit={handleQuickSubmit} className="w-full max-w-lg shrink-0">
          <div className="flex items-center gap-2 rounded-xl border border-[#FFD400]/14 bg-[#181610] p-1.5 transition-colors focus-within:border-[#FFD400]/60">
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => {
                setQuickUrl(e.target.value);
                if (quickError) setQuickError(null);
              }}
              placeholder="Paste a YouTube track URL or ID..."
              aria-label="Paste a YouTube track URL or ID"
              className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm text-[#FAFAFA] placeholder-[#5E687E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={importing || !quickUrl.trim()}
              className="soundline-play-btn inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {importing ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Plus size={14} strokeWidth={2.5} />
              )}
              <span>{importing ? 'Loading' : 'Import & play'}</span>
            </button>
          </div>
          {quickError && (
            <p className="mt-1.5 px-1 text-xs font-medium text-[#FFE44D]">{quickError}</p>
          )}
        </form>
      </section>

      {/* Featured live chart spotlights */}
      {featuredHighlights.length > 0 && (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {featuredHighlights.map((chart) => {
            const topTracks = chart.tracks.slice(0, 4);
            return (
              <div
                key={chart.id}
                className="soundline-surface-soft flex flex-col rounded-2xl p-4"
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'chart', chartId: chart.id })}
                    className="min-w-0 text-left"
                  >
                    <p className="text-[11px] font-medium text-zinc-400">
                      {chart.source} · {chart.updatedDate}
                    </p>
                    <h2 className="mt-0.5 truncate text-lg font-bold text-white hover:underline">
                      {chart.title}
                    </h2>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate({ type: 'chart', chartId: chart.id })}
                    className="text-xs font-medium text-[#FFD400] hover:underline whitespace-nowrap shrink-0"
                  >
                    See all
                  </button>
                </div>

                <div className="divide-y divide-white/[0.04]">
                  {topTracks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        onPlayChartTrack(
                          t,
                          chart,
                          chart.id === 'youtube-trending' ? 'video' : 'music',
                        )
                      }
                      className="group flex w-full items-center gap-3 rounded-lg py-2 px-1 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span className="w-5 text-center font-mono text-xs text-zinc-500 tabular-nums">
                        {t.rank}
                      </span>
                      <ArtworkImage
                        src={t.artworkUrl}
                        alt={t.title}
                        accentColor={chart.accentColor}
                        className="h-10 w-10 shrink-0 rounded"
                        iconSize={15}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-100 group-hover:text-white">
                          {t.title}
                        </p>
                        <p className="truncate text-xs text-zinc-400">{t.artist}</p>
                      </div>
                      <Play
                        size={14}
                        className="shrink-0 fill-current text-[#FFD400] opacity-0 transition-opacity group-hover:opacity-100"
                      />
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {chartsLoading && charts.length === 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {Array.from({ length: 10 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-white/[0.04] p-4 animate-pulse">
              <div className="mb-3 aspect-square rounded-lg bg-white/[0.06]" />
              <div className="h-3.5 w-3/4 rounded bg-white/[0.07]" />
              <div className="mt-2 h-2.5 w-1/2 rounded bg-white/[0.05]" />
            </div>
          ))}
        </div>
      ) : (
        SECTION_ORDER.map((section) => {
          const sectionCharts = charts.filter((c) => c.category === section.key);
          if (sectionCharts.length === 0) return null;

          return (
            <section key={section.key}>
              <div className="mb-4 flex items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-white">{section.title}</h2>
                  <p className="mt-0.5 text-xs text-zinc-400">{section.subtitle}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                {sectionCharts.map((chart) => {
                  const preview = chartPreviews.get(chart.id);
                  const coverArt = preview?.tracks.find((t) => t.artworkUrl)?.artworkUrl;

                  return (
                    <button
                      key={chart.id}
                      type="button"
                      onClick={() => onNavigate({ type: 'chart', chartId: chart.id })}
                      className="soundline-card group flex flex-col rounded-xl p-3.5 text-left"
                    >
                      <div className="relative mb-3.5 w-full overflow-hidden rounded-lg">
                        {coverArt ? (
                          <ArtworkImage
                            src={coverArt}
                            alt={chart.title}
                            accentColor={chart.accentColor}
                            className="aspect-square w-full rounded-lg"
                            iconSize={32}
                          />
                        ) : (
                          <div
                            className="flex aspect-square w-full flex-col justify-between p-4"
                            style={{
                              background: `linear-gradient(145deg, ${chart.accentColor} 0%, #0F131E 100%)`,
                            }}
                          >
                            <Disc3 size={22} className="text-white/55" aria-hidden="true" />
                            <p className="font-display text-base font-bold leading-tight text-[#FAFAFA]">
                              {chart.title}
                            </p>
                          </div>
                        )}

                        <span className="soundline-play-btn absolute right-2.5 bottom-2.5 flex h-10 w-10 translate-y-1.5 items-center justify-center rounded-full opacity-0 shadow-[0_6px_16px_rgba(0,0,0,0.45)] transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100">
                          <Play size={17} className="translate-x-[1px] fill-current" />
                        </span>
                      </div>

                      <p className="truncate text-sm font-semibold text-[#EDF0F7] group-hover:text-[#FFE44D]">{chart.title}</p>
                      <p className="mt-1 truncate text-xs text-[#8B95AC]">
                        {chart.source} · Discovery
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })
      )}

      {/* Subtle shortcut to import custom tracks */}
      <section className="soundline-surface-soft flex flex-col items-start justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-semibold text-[#FAFAFA]">Have a track or playlist on YouTube?</h3>
          <p className="mt-0.5 text-xs text-[#8B95AC]">
            Import single URLs, full public playlists, or bulk links into your personal library.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ type: 'import' })}
          className="soundline-transport-btn inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-medium text-[#EDF0F7] whitespace-nowrap shrink-0"
        >
          <Upload size={14} />
          <span>Open importer</span>
        </button>
      </section>
    </div>
  );
}
