import { BookmarkCheck, Disc3 } from 'lucide-react';
import { formatReleaseLabelShort } from '../../lib/release';
import type { SavedAlbum, SearchAlbumResult } from '../../types';
import { ArtworkImage } from '../ArtworkImage';

interface SavedAlbumsViewProps {
  albums: SavedAlbum[];
  onOpenAlbum: (album: SearchAlbumResult) => void;
  onUnsaveAlbum: (album: SavedAlbum) => void;
  onGoHome: () => void;
}

export function SavedAlbumsView({
  albums,
  onOpenAlbum,
  onUnsaveAlbum,
  onGoHome,
}: SavedAlbumsViewProps) {
  return (
    <div className="animate-view-enter pb-14 pt-2">
      <header className="mb-8 border-b border-[#F28FB0]/12 pb-6">
        <p className="text-xs font-medium text-[#C2A6AB]">Your collection</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#FBF0F2] sm:text-4xl">
          Saved Albums
        </h1>
        <p className="mt-1.5 text-sm text-[#C2A6AB] tabular-nums">
          {albums.length} {albums.length === 1 ? 'release' : 'releases'} saved
        </p>
      </header>

      {albums.length === 0 ? (
        <div className="soundline-surface-soft rounded-xl p-12 text-center">
          <Disc3 size={30} className="mx-auto mb-3 text-[#7A735E]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#FBF0F2]">No saved albums yet</p>
          <p className="mt-1 text-xs text-[#AB8E93]">
            Open any album, EP, or single from Home or Search and click Save album.
          </p>
          <button
            type="button"
            onClick={onGoHome}
            className="soundline-play-btn mt-5 rounded-xl px-5 py-2.5 text-xs font-semibold"
          >
            Browse Home
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {albums.map((alb) => (
            <div
              key={alb.collectionId}
              className="soundline-card group flex flex-col rounded-xl p-3"
            >
              <button
                type="button"
                onClick={() => onOpenAlbum(alb)}
                className="flex flex-1 flex-col text-left"
              >
                <ArtworkImage
                  src={alb.artworkUrl}
                  alt={alb.title}
                  className="mb-3 aspect-square w-full rounded-lg border border-[#F28FB0]/10 shadow-md"
                  iconSize={26}
                />
                <p className="truncate text-sm font-semibold text-[#FBF0F2] group-hover:text-[#FFA6C4]">
                  {alb.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-[#CDB3B8]">{alb.artist}</p>
                <p className="mt-0.5 truncate text-[11px] text-[#9C8085] tabular-nums">
                  {[formatReleaseLabelShort(alb.releaseType), alb.year]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onUnsaveAlbum(alb)}
                className="soundline-transport-btn mt-2.5 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-medium text-[#C2A6AB] hover:text-[#FFA6C4]"
              >
                <BookmarkCheck size={12} />
                <span>Remove</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
