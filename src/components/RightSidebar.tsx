import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  ListMusic,
  Loader2,
  PanelRightClose,
  Trash2,
} from 'lucide-react';
import type { BackdropMode, RightSidebarTab, Track, YouTubeSearchResult } from '../types';
import { ArtworkImage } from './ArtworkImage';
import { LyricsView } from './LyricsView';
import type { QueueDisplayItem } from './Overlays';

interface RightSidebarProps {
  open: boolean;
  tab: RightSidebarTab;
  onChangeTab: (tab: RightSidebarTab) => void;
  onClose: () => void;
  currentTrack: Track | null;
  currentTime: number;
  onSeek: (seconds: number) => void;
  inPlaylistContext: boolean;
  playlistName?: string;
  autoSimilar: boolean;
  loadingSimilar: boolean;
  queueItems: QueueDisplayItem[];
  onToggleAutoSimilar: () => void;
  onPlayQueueItem: (index: number) => void;
  onMoveQueueItem: (index: number, dir: 'up' | 'down') => void;
  onRemoveQueueItem: (index: number) => void;
  onClearQueue: () => void;
  onRefillSimilar: () => void;
  backdropMode?: BackdropMode;
  hasMatchedVideo?: boolean;
  matchReason?: string | null;
  activeVideoId: string | null;
  playbackDuration?: number;
  mediaType?: 'audio' | 'video';
  alternates?: YouTubeSearchResult[];
  loadingPair?: boolean;
  onSetBackdropMode?: (mode: BackdropMode) => void;
  onSelectVersion?: (youtubeId: string, isVideo: boolean) => void;
  onSwitchToAudio?: () => void;
}

export function RightSidebar({
  open,
  tab,
  onChangeTab,
  onClose,
  currentTrack,
  currentTime,
  onSeek,
  inPlaylistContext,
  playlistName,
  autoSimilar,
  loadingSimilar,
  queueItems,
  onToggleAutoSimilar,
  onPlayQueueItem,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onRefillSimilar,
  activeVideoId,
  playbackDuration = 0,
  mediaType = 'audio',
  onSwitchToAudio,
}: RightSidebarProps) {
  if (!open) return null;

  // Strictly separated Queue and Lyrics tabs (Format selector lives in Fullscreen / Stage)
  const tabs: Array<{ id: RightSidebarTab; label: string; icon: typeof ListMusic }> = [
    { id: 'queue', label: 'Queue', icon: ListMusic },
    { id: 'lyrics', label: 'Lyrics', icon: AlignLeft },
  ];

  return (
    <>
      <button
        type="button"
        aria-label="Close playback panel"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] md:hidden"
      />
      <aside
        aria-label="Playback panel"
        className="glass-sidebar-right fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-[360px] shrink-0 flex-col border-l text-[#FBF0F2] shadow-2xl md:static md:z-auto md:w-[344px] md:max-w-[92vw] md:shadow-none"
      >
      {/* Header tabs + collapse control */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <div className="flex items-center gap-0.5 rounded-lg bg-[#0E121C] p-0.5">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#F28FB0]/14 text-[#FFA6C4]'
                    : 'text-[#7E889F] hover:text-[#FBF0F2]'
                }`}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse right sidebar"
          title="Collapse panel"
          className="soundline-transport-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#9D9683]"
        >
          <PanelRightClose size={15} />
        </button>
      </div>

      {/* Body */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        {tab === 'lyrics' && (
          <LyricsView
            track={currentTrack}
            currentTime={currentTime}
            onSeek={onSeek}
            compact
            activeVideoId={activeVideoId}
            playbackDuration={playbackDuration}
            mediaType={mediaType}
            onSwitchToAudio={onSwitchToAudio}
          />
        )}

        {tab === 'queue' && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3 text-xs">
              <div className="min-w-0">
                <p className="truncate font-medium text-zinc-200">
                  {inPlaylistContext
                    ? playlistName || 'Playing in order'
                    : 'Smart similar queue'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                  {inPlaylistContext
                    ? autoSimilar
                      ? 'Plays collection in order'
                      : 'Stops or repeats after list'
                    : 'Auto-picks musically related tracks'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAutoSimilar}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  autoSimilar
                    ? 'border-[#F28FB0]/40 bg-[#F28FB0]/14 text-[#F28FB0]'
                    : 'border-white/10 bg-[#141418] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {autoSimilar ? 'Auto on' : 'Auto off'}
              </button>
            </div>

            {currentTrack && (
              <div className="mb-4">
                <p className="mb-1.5 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
                  Now playing
                </p>
                <div className="soundline-active-row flex items-center gap-3 rounded-xl p-2">
                  <ArtworkImage
                    src={currentTrack.artworkUrl || currentTrack.thumbnailUrl}
                    alt={currentTrack.title}
                    cropScale={currentTrack.coverCropScale}
                    className="h-10 w-10 shrink-0 rounded"
                    iconSize={14}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#F28FB0]">
                      {currentTrack.title}
                    </p>
                    <p className="truncate text-[11px] text-zinc-400">{currentTrack.artist}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
                Up next{queueItems.length > 0 ? ` (${queueItems.length})` : ''}
              </span>
              <div className="flex items-center gap-2.5">
                {queueItems.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="text-[11px] text-zinc-500 hover:text-zinc-200"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRefillSimilar}
                  disabled={!currentTrack || loadingSimilar}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F28FB0] hover:text-[#F28FB0] disabled:opacity-40"
                >
                  {loadingSimilar && <Loader2 size={10} className="animate-spin" />}
                  <span>Suggest</span>
                </button>
              </div>
            </div>

            <div className="soundline-scroll -mx-1 flex-1 space-y-0.5 overflow-y-auto px-1">
              {queueItems.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-xs font-medium text-zinc-300">Queue is empty</p>
                  <p className="mt-1 text-[11px] text-zinc-500">
                    Hit Suggest or skip to line up similar music.
                  </p>
                </div>
              ) : (
                queueItems.map((item, idx) => (
                  <div
                    key={item.key}
                    className="group flex items-center gap-2 rounded-lg p-1.5 transition-colors hover:bg-white/[0.05]"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayQueueItem(idx)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <ArtworkImage
                        src={item.track.artworkUrl || item.track.thumbnailUrl}
                        alt={item.track.title}
                        cropScale={item.track.coverCropScale}
                        className="h-9 w-9 shrink-0 rounded"
                        iconSize={13}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-zinc-100 group-hover:text-white">
                          {item.track.title}
                        </p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {item.track.artist} · {item.reason}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveQueueItem(idx, 'up')}
                        aria-label={`Move ${item.track.title} up`}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === queueItems.length - 1}
                        onClick={() => onMoveQueueItem(idx, 'down')}
                        aria-label={`Move ${item.track.title} down`}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-white/[0.08] hover:text-white disabled:opacity-25"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveQueueItem(idx)}
                        aria-label={`Remove ${item.track.title}`}
                        className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
      </aside>
    </>
  );
}
