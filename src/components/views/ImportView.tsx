import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  ListMusic,
  Loader2,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Youtube,
} from 'lucide-react';
import { clearUserScopedCaches } from '../../lib/apiClient';
import { isTrustedOAuthOrigin } from '../../lib/oauthOrigin';
import { normalizeTrackKey } from '../../lib/smartQueue';
import {
  buildYouTubeWatchUrl,
  extractPlaylistId,
  extractVideoId,
  formatDuration,
} from '../../lib/youtube';
import type {
  PairedYouTubeResult,
  Playlist,
  ResolvedYouTubeTrack,
  SpotifyAuthStatus,
  SpotifyLibraryPlaylist,
  SpotifyPlaylistImport,
  Track,
} from '../../types';
import { ArtworkImage } from '../ArtworkImage';

type ImportTab = 'single' | 'spotify' | 'playlist' | 'bulk';

interface PlaylistPreview {
  playlistId: string;
  title: string;
  description: string;
  tracks: Array<{
    youtubeId: string;
    title: string;
    artist: string;
    channelName: string;
    durationSeconds: number;
    thumbnailUrl: string;
  }>;
}

interface ImportViewProps {
  playlists: Playlist[];
  existingTracks: Track[];
  onImportSingle: (
    track: Omit<Track, 'id' | 'addedAt'>,
    targetPlaylistId: string | undefined,
    playImmediately: boolean,
  ) => void;
  onImportBatch: (
    tracks: Array<Omit<Track, 'id' | 'addedAt'>>,
    options: { targetPlaylistId?: string; createPlaylistName?: string; description?: string },
  ) => void;
}

export function ImportView({
  playlists,
  existingTracks,
  onImportSingle,
  onImportBatch,
}: ImportViewProps) {
  const [tab, setTab] = useState<ImportTab>('single');

  // Official Spotify OAuth + Web API state
  const [spAuth, setSpAuth] = useState<SpotifyAuthStatus | null>(null);
  const [spAuthLoading, setSpAuthLoading] = useState(false);
  const [spConnecting, setSpConnecting] = useState(false);
  const [spCopiedCallback, setSpCopiedCallback] = useState(false);
  const [spLibrary, setSpLibrary] = useState<SpotifyLibraryPlaylist[]>([]);
  const [spLibraryLoading, setSpLibraryLoading] = useState(false);
  const [spUrl, setSpUrl] = useState('');
  const [spLoading, setSpLoading] = useState(false);
  const [spError, setSpError] = useState<string | null>(null);
  const [spPreview, setSpPreview] = useState<SpotifyPlaylistImport | null>(null);
  const [spSelected, setSpSelected] = useState<Set<string>>(new Set());
  const [spPlaylistName, setSpPlaylistName] = useState('');
  const [spImporting, setSpImporting] = useState(false);
  const [spProgress, setSpProgress] = useState<{ done: number; total: number; matched: number } | null>(null);
  const [spUnmatched, setSpUnmatched] = useState<Array<{ title: string; artist: string }>>([]);
  const popupPollRef = useRef<number | null>(null);

  const existingKeySet = useMemo(
    () => new Set(existingTracks.map((t) => normalizeTrackKey(t.artist, t.title))),
    [existingTracks],
  );

  const devRedirectUri =
    spAuth?.devRedirectUri ||
    'https://ais-dev-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';
  const sharedRedirectUri =
    spAuth?.sharedRedirectUri ||
    'https://ais-pre-l3zncrrl2xptorz4kkazor-895055117878.us-east1.run.app/auth/callback';
  const [spCopiedShared, setSpCopiedShared] = useState(false);
  const [spShowUris, setSpShowUris] = useState(false);

  // Single track state
  const [singleUrl, setSingleUrl] = useState('');
  const [resolvingSingle, setResolvingSingle] = useState(false);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<ResolvedYouTubeTrack | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [singleTargetPlaylist, setSingleTargetPlaylist] = useState('');

  // Playlist import state
  const [playlistUrl, setPlaylistUrl] = useState('');
  const [loadingPlaylist, setLoadingPlaylist] = useState(false);
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const [playlistPreview, setPlaylistPreview] = useState<PlaylistPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [playlistDestination, setPlaylistDestination] = useState<'new' | string>('new');
  const [newPlaylistName, setNewPlaylistName] = useState('');

  // Bulk URL import state
  const [bulkText, setBulkText] = useState('');
  const [bulkTargetPlaylist, setBulkTargetPlaylist] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(null);
  const [bulkSummary, setBulkSummary] = useState<string | null>(null);
  const [bulkErrors, setBulkErrors] = useState<string[]>([]);

  const handleResolveSingle = async (inputOverride?: string) => {
    const raw = (inputOverride ?? singleUrl).trim();
    if (!raw) return;

    // If user pasted a Spotify playlist link in the single tab, route them seamlessly
    if (/open\.spotify\.com\/(?:intl-[a-z]+\/)?playlist\/|spotify:playlist:/i.test(raw)) {
      setTab('spotify');
      setSpUrl(raw);
      void handleFetchSpotify(raw);
      return;
    }

    // If user pasted a playlist link in the single tab, guide them seamlessly
    if (!extractVideoId(raw) && extractPlaylistId(raw)) {
      setTab('playlist');
      setPlaylistUrl(raw);
      void handleLoadPlaylist(raw);
      return;
    }

    setResolvingSingle(true);
    setSingleError(null);
    setResolved(null);

    try {
      const res = await fetch('/api/youtube/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const payload = (await res.json()) as ResolvedYouTubeTrack & { error?: string };
      if (!res.ok) {
        setSingleError(payload.error || 'Could not resolve that YouTube URL.');
      } else {
        setResolved(payload);
        setEditTitle(payload.title);
        setEditArtist(payload.artist);
      }
    } catch {
      setSingleError('Network error while contacting the server. Try again.');
    } finally {
      setResolvingSingle(false);
    }
  };

  const handleConfirmSingle = (playNow: boolean) => {
    if (!resolved) return;
    onImportSingle(
      {
        youtubeId: resolved.youtubeId,
        title: editTitle.trim() || resolved.title,
        artist: editArtist.trim() || resolved.artist,
        channelName: resolved.channelName,
        durationSeconds: resolved.durationSeconds,
        thumbnailUrl: resolved.thumbnailUrl,
        isLive: resolved.isLive,
      },
      singleTargetPlaylist || undefined,
      playNow,
    );
    setSingleUrl('');
    setResolved(null);
    setEditTitle('');
    setEditArtist('');
  };

  const handleLoadPlaylist = async (overrideUrl?: string) => {
    const raw = (overrideUrl ?? playlistUrl).trim();
    if (!raw) return;

    setLoadingPlaylist(true);
    setPlaylistError(null);
    setPlaylistPreview(null);

    try {
      const res = await fetch('/api/youtube/playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw }),
      });
      const payload = (await res.json()) as PlaylistPreview & { error?: string };
      if (!res.ok) {
        setPlaylistError(payload.error || 'Unable to load playlist from YouTube.');
      } else {
        setPlaylistPreview(payload);
        setNewPlaylistName(payload.title);
        setSelectedIds(new Set(payload.tracks.map((t) => t.youtubeId)));
      }
    } catch {
      setPlaylistError('Network error while fetching playlist.');
    } finally {
      setLoadingPlaylist(false);
    }
  };

  const togglePlaylistSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmPlaylistImport = () => {
    if (!playlistPreview) return;
    const chosen = playlistPreview.tracks.filter((t) => selectedIds.has(t.youtubeId));
    if (chosen.length === 0) return;

    if (playlistDestination === 'new') {
      onImportBatch(chosen, {
        createPlaylistName: newPlaylistName.trim() || playlistPreview.title,
        description: playlistPreview.description || 'Imported from YouTube playlist.',
      });
    } else {
      onImportBatch(chosen, {
        targetPlaylistId: playlistDestination,
      });
    }

    setPlaylistPreview(null);
    setPlaylistUrl('');
    setSelectedIds(new Set());
  };

  const handleRunBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 20);

    if (lines.length === 0) return;

    setBulkRunning(true);
    setBulkProgress({ done: 0, total: lines.length });
    setBulkSummary(null);
    setBulkErrors([]);

    const resolvedTracks: Array<Omit<Track, 'id' | 'addedAt'>> = [];
    const errors: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      try {
        const res = await fetch('/api/youtube/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: line }),
        });
        const payload = (await res.json()) as ResolvedYouTubeTrack & { error?: string };
        if (res.ok && payload.youtubeId) {
          resolvedTracks.push({
            youtubeId: payload.youtubeId,
            title: payload.title,
            artist: payload.artist,
            channelName: payload.channelName,
            durationSeconds: payload.durationSeconds,
            thumbnailUrl: payload.thumbnailUrl,
            isLive: payload.isLive,
          });
        } else {
          errors.push(`Line ${i + 1}: ${payload.error || 'Could not resolve link.'}`);
        }
      } catch {
        errors.push(`Line ${i + 1}: Network error.`);
      }
      setBulkProgress({ done: i + 1, total: lines.length });
    }

    if (resolvedTracks.length > 0) {
      onImportBatch(resolvedTracks, {
        targetPlaylistId: bulkTargetPlaylist || undefined,
      });
      setBulkSummary(
        `Imported ${resolvedTracks.length} ${resolvedTracks.length === 1 ? 'track' : 'tracks'}.`,
      );
      setBulkText('');
    }
      setBulkErrors(errors);
      setBulkRunning(false);
  };

  // Official Spotify OAuth + library handlers
  const loadSpotifyLibrary = useCallback(async () => {
    setSpLibraryLoading(true);
    try {
      const r = await fetch('/api/spotify/me/playlists', { credentials: 'include' });
      if (!r.ok) return;
      const data = (await r.json()) as { playlists?: SpotifyLibraryPlaylist[] };
      setSpLibrary(Array.isArray(data.playlists) ? data.playlists : []);
    } catch {
      // ignore transient errors
    } finally {
      setSpLibraryLoading(false);
    }
  }, []);

  const refreshSpotifyStatus = useCallback(async () => {
    setSpAuthLoading(true);
    try {
      const r = await fetch('/api/auth/status', { credentials: 'include' });
      if (!r.ok) {
        setSpAuth({ configured: false, connected: false });
        return;
      }
      const data = (await r.json()) as SpotifyAuthStatus;
      setSpAuth(data);
      if (data.connected) {
        void loadSpotifyLibrary();
      } else {
        setSpLibrary([]);
      }
    } catch {
      setSpAuth({ configured: false, connected: false });
    } finally {
      setSpAuthLoading(false);
    }
  }, [loadSpotifyLibrary]);

  useEffect(() => {
    if (tab === 'spotify' && spAuth === null) {
      void refreshSpotifyStatus();
    }
  }, [tab, spAuth, refreshSpotifyStatus]);

  const popupRef = useRef<Window | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload || typeof payload !== 'object') return;
      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        popupRef.current = null;
        if (popupPollRef.current) {
          window.clearInterval(popupPollRef.current);
          popupPollRef.current = null;
        }
        setSpConnecting(false);
        setSpError(null);
        void refreshSpotifyStatus();
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        popupRef.current = null;
        if (popupPollRef.current) {
          window.clearInterval(popupPollRef.current);
          popupPollRef.current = null;
        }
        setSpConnecting(false);
        setSpError(payload.error || 'Spotify authorization was not completed.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (popupPollRef.current) {
        window.clearInterval(popupPollRef.current);
        popupPollRef.current = null;
      }
    };
  }, [refreshSpotifyStatus]);

  const handleConnectSpotify = async () => {
    setSpError(null);
    setSpConnecting(true);
    try {
      const r = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await r.json()) as { url?: string; error?: string };
      if (!r.ok || !data.url) {
        setSpConnecting(false);
        setSpError(data.error || 'Could not start Spotify authorization.');
        return;
      }
      const popup = window.open(
        data.url,
        'spotify_oauth',
        'width=520,height=680,menubar=no,toolbar=no,location=yes',
      );
      if (!popup) {
        setSpConnecting(false);
        setSpError('Popup was blocked. Please allow popups for this site and try again.');
        return;
      }
      popupRef.current = popup;
      if (popupPollRef.current) window.clearInterval(popupPollRef.current);
      popupPollRef.current = window.setInterval(() => {
        if (popup.closed) {
          popupRef.current = null;
          if (popupPollRef.current) {
            window.clearInterval(popupPollRef.current);
            popupPollRef.current = null;
          }
          setSpConnecting(false);
          void refreshSpotifyStatus();
        }
      }, 500);
    } catch {
      setSpConnecting(false);
      setSpError('Unable to reach the server to start Spotify sign-in.');
    }
  };

  const handleDisconnectSpotify = async () => {
    setSpError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'CANTO-App' },
      });
      clearUserScopedCaches();
      setSpAuth((prev) => (prev ? { ...prev, connected: false, user: undefined } : prev));
      setSpLibrary([]);
      setSpPreview(null);
      setSpSelected(new Set());
      setSpUnmatched([]);
    } catch {
      setSpError('Failed to disconnect Spotify session.');
    }
  };

  const handleFetchSpotify = async (raw?: string) => {
    const target = (raw ?? spUrl).trim();
    if (!target) return;
    setSpLoading(true);
    setSpError(null);
    setSpPreview(null);
    setSpUnmatched([]);
    try {
      const res = await fetch('/api/spotify/playlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ url: target }),
      });
      const data = (await res.json()) as SpotifyPlaylistImport & { error?: string; code?: string };
      if (!res.ok) {
        if (res.status === 401) {
          setSpAuth((prev) => (prev ? { ...prev, connected: false, user: undefined } : prev));
        }
        setSpError(data.error || 'Could not load that Spotify playlist.');
        return;
      }
      setSpPreview(data);
      setSpPlaylistName(data.title);
      // Pre-select available, non-duplicate tracks preserving exact original order
      const initialSelected = data.tracks
        .filter((t) => !t.unavailable && !existingKeySet.has(normalizeTrackKey(t.artist, t.title)))
        .map((t) => t.id);
      setSpSelected(new Set(initialSelected));
    } catch {
      setSpError('Unable to reach the Spotify API right now. Try again in a moment.');
    } finally {
      setSpLoading(false);
    }
  };

  const handleImportSpotify = async () => {
    if (!spPreview || spSelected.size === 0 || spImporting) return;
    // Preserve exact original playlist ordering via sort by orderIndex
    const chosen = [...spPreview.tracks]
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
      .filter((t) => !t.unavailable && spSelected.has(t.id));

    if (chosen.length === 0) return;
    setSpImporting(true);
    setSpError(null);
    setSpUnmatched([]);
    setSpProgress({ done: 0, total: chosen.length, matched: 0 });

    const matchedByIdx = new Array<Omit<Track, 'id' | 'addedAt'> | null>(chosen.length).fill(null);
    const unmatched: Array<{ title: string; artist: string }> = [];
    const batchSize = 3;
    let matchedCount = 0;

    for (let i = 0; i < chosen.length; i += batchSize) {
      const batch = chosen.slice(i, i + batchSize);
      const settled = await Promise.allSettled(
        batch.map(async (item, offset) => {
          const r = await fetch(
            `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}`,
          );
          if (!r.ok) return { idx: i + offset, track: null, item };
          const pair = (await r.json()) as PairedYouTubeResult;
          const audioId = pair.audio?.youtubeId;
          const videoId = pair.video?.youtubeId;
          const primaryId = audioId || videoId;
          if (!primaryId) return { idx: i + offset, track: null, item };
          return {
            idx: i + offset,
            item,
            track: {
              youtubeId: primaryId,
              audioYoutubeId: audioId || primaryId,
              musicVideoYoutubeId: videoId || undefined,
              title: item.title,
              artist: item.artist,
              album: item.album,
              channelName: pair.audio?.channelName || pair.video?.channelName || item.artist,
              durationSeconds:
                item.durationSeconds ||
                pair.audio?.durationSeconds ||
                pair.video?.durationSeconds ||
                0,
              thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
              artworkUrl:
                item.artworkUrl ||
                spPreview.artworkUrl ||
                `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
              mediaType: videoId ? ('video' as const) : ('audio' as const),
              source: 'spotify',
            } satisfies Omit<Track, 'id' | 'addedAt'>,
          };
        }),
      );

      for (const s of settled) {
        if (s.status === 'fulfilled') {
          if (s.value.track) {
            matchedByIdx[s.value.idx] = s.value.track;
            matchedCount += 1;
          } else {
            unmatched.push({ title: s.value.item.title, artist: s.value.item.artist });
          }
        }
      }

      setSpProgress({
        done: Math.min(chosen.length, i + batch.length),
        total: chosen.length,
        matched: matchedCount,
      });
    }

    const orderedTracks = matchedByIdx.filter(
      (t): t is Omit<Track, 'id' | 'addedAt'> => t !== null,
    );

    setSpImporting(false);
    setSpProgress(null);
    setSpUnmatched(unmatched);

    if (orderedTracks.length === 0) {
      setSpError('Could not match playable streams for the selected tracks.');
      return;
    }

    onImportBatch(orderedTracks, {
      createPlaylistName: spPlaylistName.trim() || spPreview.title,
      description:
        spPreview.description || `Imported from Spotify · curated by ${spPreview.owner}`,
    });
  };

  const spStats = useMemo(() => {
    if (!spPreview) return { available: 0, duplicate: 0, unavailable: 0 };
    let available = 0;
    let duplicate = 0;
    let unavailable = 0;
    for (const t of spPreview.tracks) {
      if (t.unavailable) unavailable += 1;
      else if (existingKeySet.has(normalizeTrackKey(t.artist, t.title))) duplicate += 1;
      else available += 1;
    }
    return { available, duplicate, unavailable };
  }, [existingKeySet, spPreview]);

  return (
    <div className="animate-view-enter mx-auto max-w-3xl space-y-6 pb-12 pt-2">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[#FBF0F2]">Import music</h1>
        <p className="mt-1.5 text-sm text-[#C2A6AB]">
          Bring public Spotify playlists, YouTube tracks, YouTube playlists, or batches of URLs straight into your SWINESONG library.
        </p>
      </div>

      {/* Mode segmented control */}
      <div className="soundline-surface-soft inline-flex flex-wrap items-center gap-1 rounded-xl p-1">
        {[
          { id: 'single' as const, label: 'Single track' },
          { id: 'spotify' as const, label: 'Spotify playlist' },
          { id: 'playlist' as const, label: 'YouTube playlist' },
          { id: 'bulk' as const, label: 'Bulk URLs' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === item.id
                ? 'bg-[#F28FB0]/18 text-[#FFA6C4]'
                : 'text-[#C2A6AB] hover:text-[#FBF0F2]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Official Spotify OAuth + Library & URL Import */}
      {tab === 'spotify' && (
        <section className="soundline-surface-soft space-y-5 rounded-2xl p-5 sm:p-6">
          {/* Connection status card */}
          <div className="flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-[#231714] p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              {spAuth?.connected && spAuth.user?.avatarUrl ? (
                <img
                  src={spAuth.user.avatarUrl}
                  alt={spAuth.user.displayName}
                  className="h-10 w-10 shrink-0 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F28FB0]/14 text-[#F28FB0]">
                  <ShieldCheck size={18} />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#FBF0F2]">
                  {spAuthLoading
                    ? 'Checking Spotify connection...'
                    : spAuth?.connected
                      ? `Connected as ${spAuth.user?.displayName || 'Spotify Account'}`
                      : spAuth?.configured === false
                        ? 'Spotify API credentials needed'
                        : 'Connect your Spotify account'}
                </p>
                <p className="text-xs text-[#AB8E93]">
                  {spAuth?.connected
                    ? 'Browse your saved playlists or paste any accessible playlist URL below.'
                    : spAuth?.configured === false
                      ? 'Official OAuth 2.0 + Web API integration (no scraping).'
                      : 'Authorize securely with Spotify OAuth 2.0 to browse and import playlists.'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {spAuth?.connected ? (
                <>
                  <button
                    type="button"
                    onClick={() => void loadSpotifyLibrary()}
                    disabled={spLibraryLoading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 text-xs font-medium text-[#C3CADB] hover:border-[#F28FB0]/35 hover:text-[#FBF0F2] disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={spLibraryLoading ? 'animate-spin' : ''} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDisconnectSpotify()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 text-xs font-medium text-[#C3CADB] hover:border-white/25 hover:text-white"
                  >
                    <LogOut size={13} />
                    <span>Disconnect</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={spConnecting || spAuthLoading || spAuth?.configured === false}
                  onClick={() => void handleConnectSpotify()}
                  className="soundline-play-btn inline-flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-45"
                >
                  {spConnecting ? <Loader2 size={13} className="animate-spin" /> : <ExternalLink size={13} />}
                  <span>{spConnecting ? 'Waiting for sign-in...' : 'Connect Spotify'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Transparent setup & Redirect URI helper (always accessible to resolve redirect_uri mismatch) */}
          {spAuth?.configured === false ? (
            <div className="space-y-3 rounded-xl border border-[#F28FB0]/22 bg-[#F28FB0]/[0.06] p-4 text-xs leading-relaxed text-[#DDD5BF]">
              <p className="font-semibold text-[#FFE589]">How to enable official Spotify OAuth</p>
              <ol className="list-decimal space-y-2 pl-4 text-[#B3BCCF]">
                <li>
                  Create an app at{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#FFA6C4] underline hover:text-white"
                  >
                    developer.spotify.com/dashboard
                  </a>
                  .
                </li>
                <li className="space-y-1.5">
                  <span>Add BOTH exact Redirect URIs under your Spotify app settings:</span>
                  <div className="space-y-1.5">
                    <div>
                      <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#CDB3B8]">
                        Development URL
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-[#0A0D14] px-2.5 py-1.5 font-mono text-[11px] text-[#FBF0F2]">
                          {devRedirectUri}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(devRedirectUri);
                            setSpCopiedCallback(true);
                            window.setTimeout(() => setSpCopiedCallback(false), 1800);
                          }}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] font-medium text-[#F2DFE2] hover:border-[#F28FB0]/40 hover:text-[#FFA6C4]"
                        >
                          {spCopiedCallback ? <Check size={12} /> : <Copy size={12} />}
                          <span>{spCopiedCallback ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                    <div>
                      <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#CDB3B8]">
                        Published / Shared URL
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-[#0A0D14] px-2.5 py-1.5 font-mono text-[11px] text-[#FBF0F2]">
                          {sharedRedirectUri}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(sharedRedirectUri);
                            setSpCopiedShared(true);
                            window.setTimeout(() => setSpCopiedShared(false), 1800);
                          }}
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] font-medium text-[#F2DFE2] hover:border-[#F28FB0]/40 hover:text-[#FFA6C4]"
                        >
                          {spCopiedShared ? <Check size={12} /> : <Copy size={12} />}
                          <span>{spCopiedShared ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
                <li>
                  Add <code className="font-mono text-[#FBF0F2]">SPOTIFY_CLIENT_ID</code> and{' '}
                  <code className="font-mono text-[#FBF0F2]">SPOTIFY_CLIENT_SECRET</code> in{' '}
                  <span className="text-[#FBF0F2]">Settings &gt; Secrets</span>, then reload this tab.
                </li>
              </ol>
              <p className="border-t border-white/[0.06] pt-2.5 text-[11px] text-[#AB8E93]">
                Spotify API notes: New developer apps start in Development Mode (up to 25 allowlisted test users), algorithmic/editorial Spotify playlists may be restricted, and Spotify deprecated <code className="font-mono">/audio-features</code> &amp; <code className="font-mono">/recommendations</code> for new apps.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.07] bg-[#231714]/80 px-3.5 py-2.5 text-xs">
              <button
                type="button"
                onClick={() => setSpShowUris((v) => !v)}
                className="flex w-full items-center justify-between text-left text-[11.5px] font-medium text-[#CDB3B8] hover:text-[#FFA6C4] transition-colors"
              >
                <span>Spotify Redirect URIs (fix &ldquo;redirect_uri not matching&rdquo;)</span>
                <span className="text-[#F28FB0]">{spShowUris ? 'Hide' : 'Show URLs'}</span>
              </button>
              {spShowUris && (
                <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
                  <p className="text-[11px] text-[#AB8E93]">
                    Make sure BOTH exact URLs below are added under your app&rsquo;s Redirect URIs in{' '}
                    <a
                      href="https://developer.spotify.com/dashboard"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#FFA6C4] underline"
                    >
                      Spotify Developer Dashboard
                    </a>
                    :
                  </p>
                  <div>
                    <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#9C8085]">
                      Development URL
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-[#1A110E] px-2.5 py-1.5 font-mono text-[11px] text-[#FBF0F2]">
                        {devRedirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(devRedirectUri);
                          setSpCopiedCallback(true);
                          window.setTimeout(() => setSpCopiedCallback(false), 1800);
                        }}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] font-medium text-[#F2DFE2] hover:border-[#F28FB0]/40 hover:text-[#FFA6C4]"
                      >
                        {spCopiedCallback ? <Check size={12} /> : <Copy size={12} />}
                        <span>{spCopiedCallback ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <span className="mb-0.5 block text-[10px] uppercase tracking-wider text-[#9C8085]">
                      Published / Shared URL
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-lg border border-white/[0.08] bg-[#1A110E] px-2.5 py-1.5 font-mono text-[11px] text-[#FBF0F2]">
                        {sharedRedirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(sharedRedirectUri);
                          setSpCopiedShared(true);
                          window.setTimeout(() => setSpCopiedShared(false), 1800);
                        }}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 text-[11px] font-medium text-[#F2DFE2] hover:border-[#F28FB0]/40 hover:text-[#FFA6C4]"
                      >
                        {spCopiedShared ? <Check size={12} /> : <Copy size={12} />}
                        <span>{spCopiedShared ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* User's Spotify library picker */}
          {spAuth?.connected && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#B3BCCF]">Your Spotify playlists</p>
                {spLibraryLoading && <Loader2 size={13} className="animate-spin text-[#F28FB0]" />}
              </div>
              {spLibrary.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {spLibrary.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      disabled={spLoading}
                      onClick={() => {
                        const url = `https://open.spotify.com/playlist/${pl.id}`;
                        setSpUrl(url);
                        void handleFetchSpotify(url);
                      }}
                      className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-[#231714] p-2.5 text-left transition-colors hover:border-[#F28FB0]/32 hover:bg-[#F28FB0]/[0.06] disabled:opacity-60"
                    >
                      <ArtworkImage
                        src={pl.artworkUrl}
                        alt={pl.title}
                        className="h-11 w-11 shrink-0 rounded-lg"
                        iconSize={16}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#FBF0F2]">{pl.title}</p>
                        <p className="truncate text-xs text-[#AB8E93]">
                          {pl.owner} · {pl.totalTracks} tracks
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                !spLibraryLoading && (
                  <p className="rounded-xl border border-white/[0.06] bg-[#231714] px-3.5 py-3 text-xs text-[#AB8E93]">
                    No playlists returned from your Spotify library yet. Paste any playlist link below.
                  </p>
                )
              )}
            </div>
          )}

          {/* URL import form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleFetchSpotify();
            }}
            className="space-y-3 border-t border-white/[0.06] pt-4"
          >
            <div>
              <label htmlFor="sp-playlist-url" className="mb-2 block text-xs font-medium text-[#B3BCCF]">
                Spotify playlist URL or ID
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="sp-playlist-url"
                  type="text"
                  value={spUrl}
                  onChange={(e) => {
                    setSpUrl(e.target.value);
                    if (spError) setSpError(null);
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text').trim();
                    if (
                      spAuth?.connected &&
                      (/open\.spotify\.com\/.*playlist\//i.test(pasted) || /^spotify:playlist:/i.test(pasted))
                    ) {
                      setTimeout(() => void handleFetchSpotify(pasted), 60);
                    }
                  }}
                  placeholder="https://open.spotify.com/playlist/..."
                  className="h-11 min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#0A0D14] px-3.5 text-sm text-[#FBF0F2] placeholder-[#5E687E] focus:border-[#F28FB0]/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={spLoading || !spUrl.trim() || !spAuth?.connected}
                  className="soundline-play-btn inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-45"
                >
                  {spLoading ? <Loader2 size={15} className="animate-spin" /> : <ListMusic size={15} />}
                  <span>{spLoading ? 'Loading...' : 'Load playlist'}</span>
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[#9C8085]">
                Reads up to 300 tracks via the official Spotify Web API, preserving original playlist order and flagging duplicates before you import.
              </p>
            </div>
          </form>

          {spError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#F28FB0]/28 bg-[#F28FB0]/10 p-3.5 text-xs text-[#FBF0F2]">
              <AlertCircle size={15} className="mt-0.5 shrink-0 text-[#F28FB0]" />
              <span>{spError}</span>
            </div>
          )}

          {/* Review stage before adding to library */}
          {spPreview && (
            <div className="space-y-4 border-t border-white/[0.06] pt-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <ArtworkImage
                  src={spPreview.artworkUrl}
                  alt={spPreview.title}
                  className="h-20 w-20 shrink-0 rounded-xl shadow-lg"
                  iconSize={24}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <input
                    type="text"
                    value={spPlaylistName}
                    onChange={(e) => setSpPlaylistName(e.target.value)}
                    aria-label="Playlist name"
                    className="w-full bg-transparent font-display text-xl font-bold text-[#FBF0F2] focus:border-b focus:border-[#F28FB0] focus:outline-none"
                  />
                  {spPreview.description && (
                    <p className="line-clamp-2 text-xs text-[#CDB3B8]">{spPreview.description}</p>
                  )}
                  <p className="text-xs text-[#AB8E93]">
                    By {spPreview.owner} · {spPreview.tracks.length} loaded · {spStats.available} new ·{' '}
                    {spStats.duplicate} already in library
                    {spStats.unavailable > 0 ? ` · ${spStats.unavailable} unavailable` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSpSelected(
                        new Set(
                          spPreview.tracks
                            .filter((t) => !t.unavailable && !existingKeySet.has(normalizeTrackKey(t.artist, t.title)))
                            .map((t) => t.id),
                        ),
                      )
                    }
                    className="text-[#B3BCCF] hover:text-[#FFA6C4]"
                  >
                    Select new ({spStats.available})
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSpSelected(
                        new Set(spPreview.tracks.filter((t) => !t.unavailable).map((t) => t.id)),
                      )
                    }
                    className="text-[#B3BCCF] hover:text-[#FFA6C4]"
                  >
                    Select all available
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpSelected(new Set())}
                    className="text-[#9C8085] hover:text-[#FBF0F2]"
                  >
                    Clear
                  </button>
                </div>

                <button
                  type="button"
                  disabled={spImporting || spSelected.size === 0}
                  onClick={() => void handleImportSpotify()}
                  className="soundline-play-btn inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold whitespace-nowrap disabled:opacity-45"
                >
                  {spImporting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>
                    {spImporting && spProgress
                      ? `Matching ${spProgress.done}/${spProgress.total} (${spProgress.matched} found)`
                      : `Review & import ${spSelected.size} tracks`}
                  </span>
                </button>
              </div>

              {spImporting && spProgress && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-[#F28FB0] transition-all duration-300"
                    style={{ width: `${Math.round((spProgress.done / Math.max(1, spProgress.total)) * 100)}%` }}
                  />
                </div>
              )}

              <div className="soundline-scroll max-h-80 divide-y divide-white/[0.04] overflow-y-auto pr-1">
                {spPreview.tracks.map((t, idx) => {
                  const isDup = !t.unavailable && existingKeySet.has(normalizeTrackKey(t.artist, t.title));
                  const checked = !t.unavailable && spSelected.has(t.id);
                  return (
                    <button
                      key={`${t.id}_${idx}`}
                      type="button"
                      disabled={spImporting || Boolean(t.unavailable)}
                      onClick={() => {
                        setSpSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(t.id)) next.delete(t.id);
                          else next.add(t.id);
                          return next;
                        });
                      }}
                      className={`flex w-full items-center gap-3 px-2 py-2 text-left transition-colors hover:bg-[#F28FB0]/[0.06] disabled:cursor-not-allowed ${
                        t.unavailable ? 'opacity-45' : 'disabled:opacity-60'
                      }`}
                    >
                      <span className="w-6 shrink-0 text-right text-[11px] text-[#5E687E] tabular-nums">
                        {(t.orderIndex ?? idx) + 1}
                      </span>
                      {t.unavailable ? (
                        <AlertCircle size={15} className="shrink-0 text-[#9C8085]" />
                      ) : checked ? (
                        <CheckSquare size={15} className="shrink-0 text-[#F28FB0]" />
                      ) : (
                        <Square size={15} className="shrink-0 text-[#525C72]" />
                      )}
                      <ArtworkImage
                        src={t.artworkUrl}
                        alt={t.title}
                        className="h-9 w-9 shrink-0 rounded-md"
                        iconSize={13}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#FBF0F2]">
                          {t.title}
                          {t.isExplicit ? (
                            <span className="ml-1.5 inline-block rounded bg-white/10 px-1 py-0.2 align-middle text-[9px] font-semibold text-[#B3BCCF]">
                              E
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-[#AB8E93]">
                          {t.artist}
                          {t.album ? ` · ${t.album}` : ''}
                        </p>
                      </div>
                      {t.unavailable ? (
                        <span className="shrink-0 text-[11px] font-medium text-[#9C8085]">
                          Unavailable
                        </span>
                      ) : isDup ? (
                        <span className="shrink-0 text-[11px] font-medium text-[#E6C75A]">
                          In library
                        </span>
                      ) : null}
                      <span className="w-11 shrink-0 text-right text-xs text-[#9C8085] tabular-nums">
                        {formatDuration(t.durationSeconds)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {spUnmatched.length > 0 && (
                <div className="rounded-xl border border-[#F28FB0]/25 bg-[#F28FB0]/[0.07] p-3.5 text-xs text-[#F2DFE2]">
                  <p className="font-semibold text-[#FFA6C4]">
                    {spUnmatched.length} {spUnmatched.length === 1 ? 'track' : 'tracks'} could not be matched to a playable stream:
                  </p>
                  <ul className="mt-1.5 max-h-28 space-y-0.5 overflow-y-auto text-[#B3BCCF]">
                    {spUnmatched.map((u, idx) => (
                      <li key={idx} className="truncate">
                        {u.title} — {u.artist}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Single Track Import */}
      {tab === 'single' && (
        <section className="soundline-surface-soft rounded-2xl p-5 sm:p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleResolveSingle();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="yt-single-url" className="mb-2 block text-xs font-medium text-zinc-300">
                YouTube URL or video ID
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="yt-single-url"
                  type="text"
                  value={singleUrl}
                  onChange={(e) => {
                    setSingleUrl(e.target.value);
                    if (singleError) setSingleError(null);
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text').trim();
                    if (extractVideoId(pasted)) {
                      setTimeout(() => void handleResolveSingle(pasted), 60);
                    }
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                  className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0B0E17] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#F28FB0] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={resolvingSingle || !singleUrl.trim()}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#09090b] transition-colors hover:bg-zinc-200 disabled:bg-zinc-700 disabled:text-zinc-400 whitespace-nowrap shrink-0"
                >
                  {resolvingSingle && <Loader2 size={15} className="animate-spin" />}
                  <span>{resolvingSingle ? 'Fetching' : 'Fetch track'}</span>
                </button>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Supports youtube.com, music.youtube.com, youtu.be, Shorts links, and 11-character video IDs.
              </p>
            </div>
          </form>

          {singleError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F28FB0]/30 bg-[#F28FB0]/10 p-3.5 text-sm text-zinc-100">
              <AlertCircle size={17} className="mt-0.5 shrink-0 text-[#F28FB0]" />
              <p>{singleError}</p>
            </div>
          )}

          {resolved && (
            <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-5">
              <div className="flex flex-col gap-4 sm:flex-row">
                <ArtworkImage
                  src={resolved.thumbnailUrl}
                  alt={resolved.title}
                  className="aspect-video w-full shrink-0 rounded-xl sm:w-48"
                  iconSize={26}
                />
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div className="grid gap-3">
                    <div>
                      <label htmlFor="edit-title" className="mb-1 block text-xs font-medium text-zinc-400">
                        Track title
                      </label>
                      <input
                        id="edit-title"
                        type="text"
                        maxLength={140}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-artist" className="mb-1 block text-xs font-medium text-zinc-400">
                        Artist
                      </label>
                      <input
                        id="edit-artist"
                        type="text"
                        maxLength={100}
                        value={editArtist}
                        onChange={(e) => setEditArtist(e.target.value)}
                        className="h-9 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                    <span>{resolved.channelName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatDuration(resolved.durationSeconds, resolved.isLive)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <a
                      href={buildYouTubeWatchUrl(resolved.youtubeId)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-zinc-300 hover:text-white hover:underline"
                    >
                      <span>Source</span>
                      <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="w-full sm:max-w-xs">
                  <label htmlFor="single-dest" className="mb-1 block text-xs font-medium text-zinc-400">
                    Save to playlist (optional)
                  </label>
                  <select
                    id="single-dest"
                    value={singleTargetPlaylist}
                    onChange={(e) => setSingleTargetPlaylist(e.target.value)}
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                  >
                    <option value="">Library only (All Tracks)</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleConfirmSingle(false)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 text-sm font-medium text-white transition-colors hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                  >
                    <Plus size={15} />
                    <span>Add to library</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleConfirmSingle(true)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#F28FB0] px-5 text-sm font-semibold text-[#231316] transition-colors hover:bg-[#F28FB0] whitespace-nowrap shrink-0"
                  >
                    <Play size={15} className="fill-current" />
                    <span>Import &amp; play</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {!resolved && !singleError && (
            <div className="mt-6 flex items-center gap-3 border-t border-white/[0.06] pt-5 text-xs text-zinc-400">
              <Youtube size={16} className="shrink-0 text-zinc-500" aria-hidden="true" />
              <span>
                Track titles and artists are automatically cleaned up before saving, and you can edit
                them directly above.
              </span>
            </div>
          )}
        </section>
      )}

      {/* Playlist Import */}
      {tab === 'playlist' && (
        <section className="soundline-surface-soft rounded-2xl p-5 sm:p-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLoadPlaylist();
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="yt-pl-url" className="mb-2 block text-xs font-medium text-zinc-300">
                Public YouTube playlist URL
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="yt-pl-url"
                  type="text"
                  value={playlistUrl}
                  onChange={(e) => {
                    setPlaylistUrl(e.target.value);
                    if (playlistError) setPlaylistError(null);
                  }}
                  placeholder="https://www.youtube.com/playlist?list=PL..."
                  className="h-11 flex-1 rounded-xl border border-white/10 bg-[#0B0E17] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-[#F28FB0] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loadingPlaylist || !playlistUrl.trim()}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#09090b] transition-colors hover:bg-zinc-200 disabled:bg-zinc-700 disabled:text-zinc-400 whitespace-nowrap shrink-0"
                >
                  {loadingPlaylist && <Loader2 size={15} className="animate-spin" />}
                  <span>{loadingPlaylist ? 'Loading' : 'Load playlist'}</span>
                </button>
              </div>
              <p className="mt-2 text-xs text-zinc-500">
                Imports up to 60 tracks from any public or unlisted YouTube playlist.
              </p>
            </div>
          </form>

          {playlistError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F28FB0]/30 bg-[#F28FB0]/10 p-3.5 text-sm text-zinc-100">
              <AlertCircle size={17} className="mt-0.5 shrink-0 text-[#F28FB0]" />
              <p>{playlistError}</p>
            </div>
          )}

          {playlistPreview && (
            <div className="mt-6 space-y-5 border-t border-white/[0.08] pt-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-white">{playlistPreview.title}</h2>
                  <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                    {selectedIds.size} of {playlistPreview.tracks.length} tracks selected
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedIds(new Set(playlistPreview.tracks.map((t) => t.youtubeId)))
                    }
                    className="font-medium text-zinc-300 hover:text-white"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="font-medium text-zinc-400 hover:text-white"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="soundline-scroll max-h-72 space-y-1 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#0B0E17] p-2">
                {playlistPreview.tracks.map((t) => {
                  const checked = selectedIds.has(t.youtubeId);
                  return (
                    <button
                      key={t.youtubeId}
                      type="button"
                      onClick={() => togglePlaylistSelection(t.youtubeId)}
                      className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors ${
                        checked ? 'bg-white/[0.06]' : 'opacity-60 hover:bg-white/[0.04]'
                      }`}
                    >
                      {checked ? (
                        <CheckSquare size={17} className="shrink-0 text-[#F28FB0]" />
                      ) : (
                        <Square size={17} className="shrink-0 text-zinc-500" />
                      )}
                      <ArtworkImage
                        src={t.thumbnailUrl}
                        alt={t.title}
                        className="h-9 w-9 shrink-0 rounded"
                        iconSize={14}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-zinc-100">{t.title}</p>
                        <p className="truncate text-xs text-zinc-400">{t.artist}</p>
                      </div>
                      <span className="font-mono text-xs text-zinc-400 tabular-nums">
                        {formatDuration(t.durationSeconds)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="pl-dest-mode" className="mb-1 block text-xs font-medium text-zinc-400">
                    Import destination
                  </label>
                  <select
                    id="pl-dest-mode"
                    value={playlistDestination}
                    onChange={(e) => setPlaylistDestination(e.target.value)}
                    className="h-10 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                  >
                    <option value="new">Create new playlist</option>
                    {playlists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        Add to: {pl.name}
                      </option>
                    ))}
                  </select>
                </div>

                {playlistDestination === 'new' && (
                  <div>
                    <label htmlFor="new-pl-import-name" className="mb-1 block text-xs font-medium text-zinc-400">
                      New playlist name
                    </label>
                    <input
                      id="new-pl-import-name"
                      type="text"
                      maxLength={80}
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      className="h-10 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={selectedIds.size === 0}
                  onClick={handleConfirmPlaylistImport}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#F28FB0] px-5 text-sm font-semibold text-[#231316] transition-colors hover:bg-[#F28FB0] disabled:bg-zinc-700 disabled:text-zinc-400"
                >
                  <ListMusic size={16} />
                  <span>
                    Import {selectedIds.size} {selectedIds.size === 1 ? 'track' : 'tracks'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Bulk URL Import */}
      {tab === 'bulk' && (
        <section className="soundline-surface-soft rounded-2xl p-5 sm:p-6">
          <form onSubmit={handleRunBulkImport} className="space-y-4">
            <div>
              <label htmlFor="bulk-urls" className="mb-2 block text-xs font-medium text-zinc-300">
                YouTube URLs or IDs (one per line, up to 20)
              </label>
              <textarea
                id="bulk-urls"
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`https://www.youtube.com/watch?v=8GW6sLrK40k\nhttps://youtu.be/6XJBDX3Z0BY\nhttps://music.youtube.com/watch?v=hQ5x8pHoIPA`}
                className="w-full rounded-xl border border-white/10 bg-[#0B0E17] p-3.5 font-mono text-xs leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-[#F28FB0] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="w-full sm:max-w-xs">
                <label htmlFor="bulk-dest" className="mb-1 block text-xs font-medium text-zinc-400">
                  Add to playlist (optional)
                </label>
                <select
                  id="bulk-dest"
                  value={bulkTargetPlaylist}
                  onChange={(e) => setBulkTargetPlaylist(e.target.value)}
                  className="h-10 w-full rounded-lg border border-white/10 bg-[#0B0E17] px-3 text-sm text-white focus:border-[#F28FB0] focus:outline-none"
                >
                  <option value="">Library only (All Tracks)</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={bulkRunning || !bulkText.trim()}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#F28FB0] px-5 text-sm font-semibold text-[#231316] transition-colors hover:bg-[#F28FB0] disabled:bg-zinc-700 disabled:text-zinc-400 whitespace-nowrap shrink-0"
              >
                {bulkRunning ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
                <span>
                  {bulkRunning && bulkProgress
                    ? `Importing ${bulkProgress.done}/${bulkProgress.total}`
                    : 'Import all'}
                </span>
              </button>
            </div>
          </form>

          {bulkSummary && (
            <div className="mt-4 flex items-center gap-2 text-sm font-medium text-[#F28FB0]">
              <Check size={16} />
              <span>{bulkSummary}</span>
            </div>
          )}

          {bulkErrors.length > 0 && (
            <div className="mt-3 space-y-1 rounded-xl border border-[#F28FB0]/30 bg-[#F28FB0]/10 p-3 text-xs text-zinc-100">
              {bulkErrors.map((err, i) => (
                <p key={i}>{err}</p>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
