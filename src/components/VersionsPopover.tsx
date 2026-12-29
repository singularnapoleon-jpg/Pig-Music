import {
  AlignLeft,
  Check,
  Clapperboard,
  Disc3,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic2,
  Music2,
  Radio,
  Sparkles,
} from 'lucide-react';
import { formatDuration } from '../lib/youtube';
import type { BackdropMode, MediaVersionKind, Track, YouTubeSearchResult } from '../types';
import { ArtworkImage } from './ArtworkImage';

interface FormatsPopoverProps {
  open: boolean;
  onClose: () => void;
  track: Track | null;
  backdropMode: BackdropMode;
  activeVideoId: string | null;
  alternates: YouTubeSearchResult[];
  loadingPair: boolean;
  onSetBackdropMode: (mode: BackdropMode) => void;
  onSelectVersion: (youtubeId: string, isVideo: boolean) => void;
  onOpenLyrics: () => void;
}

export function getVersionIcon(kind?: MediaVersionKind) {
  switch (kind) {
    case 'official-audio':
      return Disc3;
    case 'official-video':
      return Clapperboard;
    case 'lyric-video':
      return AlignLeft;
    case 'live':
      return Mic2;
    case 'remix':
      return Sparkles;
    case 'visualizer':
      return Radio;
    default:
      return Film;
  }
}

export function getVersionLabel(item: YouTubeSearchResult): string {
  if (item.versionLabel) return item.versionLabel;
  if (item.isOfficial && item.mediaType === 'video') return 'Official Music Video';
  if (item.isOfficial) return 'Official Audio';
  return item.mediaType === 'video' ? 'Music Video' : 'Audio';
}

export function FormatsPopover({
  open,
  onClose,
  track,
  backdropMode,
  activeVideoId,
  alternates,
  loadingPair,
  onSetBackdropMode,
  onSelectVersion,
  onOpenLyrics,
}: FormatsPopoverProps) {
  if (!open || !track) return null;

  return (
    <>
      <button
        type="button"
        aria-label="Close audio and video menu"
        onClick={onClose}
        className="fixed inset-0 z-40 cursor-default"
      />
      <div
        role="dialog"
        aria-label="Audio, video, and alternate versions"
        className="glass-drawer fixed right-4 bottom-[96px] z-50 flex w-[336px] max-w-[92vw] max-h-[68vh] flex-col overflow-hidden rounded-2xl border shadow-[0_24px_64px_rgba(0,0,0,0.82)] sm:right-7"
      >
        <div className="border-b border-[#EE8AAE]/12 px-4 py-3">
          <p className="text-xs font-semibold text-[#F4F6FB]">Audio &amp; Video</p>
          <p className="mt-0.5 truncate text-[11px] text-[#C2A6AB]">
            {track.title} · {track.artist}
          </p>
        </div>

        <div className="p-3">
          <div className="flex items-center gap-1 rounded-xl border border-[#EE8AAE]/10 bg-[#281A16] p-1">
            <button
              type="button"
              onClick={() => onSetBackdropMode('video')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                backdropMode === 'video'
                  ? 'bg-[#EE8AAE]/14 text-[#FFE074]'
                  : 'text-[#C2A6AB] hover:text-[#F4F6FB]'
              }`}
            >
              <Clapperboard size={13} />
              <span>Music video</span>
            </button>
            <button
              type="button"
              onClick={() => onSetBackdropMode('artwork')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-all ${
                backdropMode === 'artwork'
                  ? 'bg-[#EE8AAE]/14 text-[#FFE074]'
                  : 'text-[#C2A6AB] hover:text-[#F4F6FB]'
              }`}
            >
              <ImageIcon size={13} />
              <span>Audio + cover</span>
            </button>
          </div>
        </div>

        <div className="soundline-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {loadingPair && alternates.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#C2A6AB]">
              <Loader2 size={14} className="animate-spin text-[#EE8AAE]" />
              <span>Finding audio, video &amp; alternates...</span>
            </div>
          ) : alternates.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-8 text-center">
              <Music2 size={18} className="text-[#7A735E]" />
              <p className="text-xs text-[#C2A6AB]">No alternate formats found yet.</p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {alternates.map((alt) => {
                const selected = activeVideoId === alt.youtubeId;
                const Icon = getVersionIcon(alt.versionKind);
                const label = getVersionLabel(alt);
                return (
                  <button
                    key={alt.youtubeId}
                    type="button"
                    onClick={() => {
                      onSelectVersion(alt.youtubeId, alt.mediaType === 'video');
                      onClose();
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl p-2 text-left transition-colors ${
                      selected ? 'soundline-active-row' : 'hover:bg-[#EE8AAE]/[0.08]'
                    }`}
                  >
                    <ArtworkImage
                      src={alt.thumbnailUrl}
                      alt={alt.title}
                      className="h-10 w-16 shrink-0 rounded-md border border-[#EE8AAE]/12"
                      iconSize={13}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`truncate text-xs font-medium ${
                          selected ? 'text-[#FFE074]' : 'text-[#FBF0F2]'
                        }`}
                      >
                        {alt.originalTitle || alt.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[#C2A6AB]">
                        <Icon size={11} className={selected ? 'text-[#EE8AAE] shrink-0' : 'text-[#9C8085] shrink-0'} />
                        <span className="truncate">
                          {[label, formatDuration(alt.durationSeconds, alt.isLive)]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </p>
                    </div>
                    {selected && <Check size={14} className="shrink-0 text-[#E5C74D]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-[#EE8AAE]/12 p-2">
          <button
            type="button"
            onClick={() => {
              onOpenLyrics();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-medium text-[#F2DFE2] transition-colors hover:bg-[#EE8AAE]/10 hover:text-[#FFE074]"
          >
            <AlignLeft size={13} />
            <span>Open synchronized lyrics</span>
          </button>
        </div>
      </div>
    </>
  );
}
