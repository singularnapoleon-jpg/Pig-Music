import { useEffect, useState } from 'react';
import { Check, Download, RotateCcw, Upload, X } from 'lucide-react';
import { PLAYLIST_ACCENT_PRESETS } from '../data/seedLibrary';
import type { Playlist, Track } from '../types';
import { ArtworkImage } from './ArtworkImage';

interface PlaylistEditorModalProps {
  open: boolean;
  editingPlaylist?: Playlist | null;
  onClose: () => void;
  onSave: (payload: { name: string; description: string; accentColor: string }) => void;
}

export function PlaylistEditorModal({
  open,
  editingPlaylist,
  onClose,
  onSave,
}: PlaylistEditorModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [accentColor, setAccentColor] = useState(PLAYLIST_ACCENT_PRESETS[0].value);

  useEffect(() => {
    if (!open) return;
    setName(editingPlaylist?.name ?? '');
    setDescription(editingPlaylist?.description ?? '');
    setAccentColor(editingPlaylist?.accentColor ?? PLAYLIST_ACCENT_PRESETS[0].value);
  }, [open, editingPlaylist]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), description: description.trim(), accentColor });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />
      <div className="glass-drawer relative z-10 w-full max-w-md rounded-2xl border p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#F4F6FB]">
            {editingPlaylist ? 'Edit playlist' : 'Create playlist'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#8B95AC] hover:bg-[#F0C946]/12 hover:text-[#F4F6FB]"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="pl-name" className="mb-1.5 block text-xs font-medium text-[#C3CADB]">
              Name
            </label>
            <input
              id="pl-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sunday Morning Coffee"
              className="h-10 w-full rounded-lg border border-[#F0C946]/15 bg-[#0D1018] px-3 text-sm text-[#F4F6FB] placeholder-[#5E687E] focus:border-[#F0C946]/65 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pl-desc" className="mb-1.5 block text-xs font-medium text-[#C3CADB]">
              Description (optional)
            </label>
            <textarea
              id="pl-desc"
              rows={3}
              maxLength={220}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add a short note about this collection"
              className="w-full rounded-lg border border-[#F0C946]/15 bg-[#0D1018] px-3 py-2 text-sm text-[#F4F6FB] placeholder-[#5E687E] focus:border-[#F0C946]/65 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-2 block text-xs font-medium text-[#C3CADB]">Header tint</span>
            <div className="flex flex-wrap items-center gap-2">
              {PLAYLIST_ACCENT_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setAccentColor(preset.value)}
                  title={preset.label}
                  aria-label={preset.label}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border transition-transform ${
                    accentColor === preset.value
                      ? 'scale-110 border-[#F4F6FB]'
                      : 'border-white/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: preset.value }}
                >
                  {accentColor === preset.value && <Check size={14} className="text-white" />}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg px-4 text-sm font-medium text-[#9BA3B8] hover:bg-[#F0C946]/10 hover:text-[#F4F6FB]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="soundline-play-btn h-9 rounded-lg px-5 text-sm font-semibold"
            >
              {editingPlaylist ? 'Save changes' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AddToPlaylistModalProps {
  track: Track | null;
  playlists: Playlist[];
  trackMap: Map<string, Track>;
  onClose: () => void;
  onAddToPlaylist: (playlistId: string, track: Track) => void;
  onCreatePlaylistWithTrack: (name: string, track: Track) => void;
}

export function AddToPlaylistModal({
  track,
  playlists,
  trackMap,
  onClose,
  onAddToPlaylist,
  onCreatePlaylistWithTrack,
}: AddToPlaylistModalProps) {
  const [newName, setNewName] = useState('');

  if (!track) return null;

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreatePlaylistWithTrack(newName.trim(), track);
    setNewName('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />
      <div className="glass-drawer relative z-10 w-full max-w-md rounded-2xl border p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#F4F6FB]">Add to playlist</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#8B95AC] hover:bg-[#F0C946]/12 hover:text-[#F4F6FB]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mb-4 flex items-center gap-3 rounded-lg border border-[#F0C946]/10 bg-[#0D1018]/80 p-2.5">
          <ArtworkImage
            src={track.thumbnailUrl}
            alt={track.title}
            className="h-10 w-10 shrink-0 rounded"
            iconSize={15}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#F4F6FB]">{track.title}</p>
            <p className="truncate text-xs text-[#8B95AC]">{track.artist}</p>
          </div>
        </div>

        <div className="soundline-scroll mb-4 max-h-60 space-y-1 overflow-y-auto pr-1">
          {playlists.map((pl) => {
            const alreadyIn = pl.trackIds.includes(track.id);
            const cover =
              pl.coverImage || pl.trackIds.map((id) => trackMap.get(id)).find(Boolean)?.thumbnailUrl;
            return (
              <button
                key={pl.id}
                type="button"
                onClick={() => {
                  onAddToPlaylist(pl.id, track);
                  onClose();
                }}
                className="flex w-full items-center justify-between gap-3 rounded-lg p-2 text-left transition-colors hover:bg-[#F0C946]/10"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <ArtworkImage
                    src={cover}
                    alt={pl.name}
                    accentColor={pl.accentColor}
                    cropScale={pl.coverCropScale}
                    className="h-10 w-10 shrink-0 rounded"
                    iconSize={14}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#EDF0F7]">{pl.name}</p>
                    <p className="text-xs text-[#7A849A] tabular-nums">
                      {pl.trackIds.length} {pl.trackIds.length === 1 ? 'track' : 'tracks'}
                    </p>
                  </div>
                </div>
                {alreadyIn ? (
                  <span className="text-xs font-medium text-[#E5C74D] whitespace-nowrap shrink-0">
                    Added
                  </span>
                ) : (
                  <span className="text-xs text-[#8B95AC] whitespace-nowrap shrink-0">Add</span>
                )}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleQuickCreate} className="flex gap-2 border-t border-[#F0C946]/12 pt-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={80}
            placeholder="New playlist name..."
            className="h-9 flex-1 rounded-lg border border-[#F0C946]/15 bg-[#0D1018] px-3 text-sm text-[#F4F6FB] placeholder-[#5E687E] focus:border-[#F0C946]/65 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="soundline-play-btn h-9 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Create &amp; add
          </button>
        </form>
      </div>
    </div>
  );
}

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => { ok: boolean; message: string };
  onResetDefaults: () => void;
}

export function BackupModal({
  open,
  onClose,
  onExportJson,
  onImportJson,
  onResetDefaults,
}: BackupModalProps) {
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const handleDownload = () => {
    const json = onExportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soundline-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus({ ok: true, message: 'Library backup downloaded.' });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = onImportJson(String(reader.result ?? ''));
      setStatus(result);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />
      <div className="glass-drawer relative z-10 w-full max-w-md rounded-2xl border p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#F4F6FB]">Library backup</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#8B95AC] hover:bg-[#F0C946]/12 hover:text-[#F4F6FB]"
          >
            <X size={18} />
          </button>
        </div>

        <p className="mb-5 text-sm leading-relaxed text-[#8B95AC]">
          Your imported tracks, playlists, and likes are stored locally in this browser. Export a
          JSON backup anytime or restore from a previous file.
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={handleDownload}
            className="soundline-play-btn flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold"
          >
            <Download size={16} />
            <span>Export library JSON</span>
          </button>

          <label className="soundline-transport-btn flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium text-[#EDF0F7]">
            <Upload size={16} />
            <span>Restore from JSON file</span>
            <input type="file" accept="application/json,.json" onChange={handleFileChange} className="hidden" />
          </label>

          <div className="mt-2 border-t border-[#F0C946]/12 pt-3">
            {confirmReset ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-zinc-300">Reset to starter playlists?</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-md px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDefaults();
                      setConfirmReset(false);
                      setStatus({ ok: true, message: 'Library restored to starter playlists.' });
                    }}
                    className="rounded-md bg-red-500/20 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/30"
                  >
                    Confirm reset
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                <RotateCcw size={13} />
                <span>Restore starter playlists</span>
              </button>
            )}
          </div>
        </div>

        {status && (
          <p
            className={`mt-4 text-xs font-medium ${
              status.ok ? 'text-[#F0C946]' : 'text-red-400'
            }`}
          >
            {status.message}
          </p>
        )}
      </div>
    </div>
  );
}
