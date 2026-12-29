import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Home,
  Library,
  Maximize2,
  Menu,
  Music,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AddToPlaylistModal, BackupModal, PlaylistEditorModal } from './components/Modals';
import { CantoLogo } from './components/AmuseLogo';
import { LeftSidebar } from './components/LeftSidebar';
import { type QueueDisplayItem } from './components/Overlays';
import { PigPirateFlag } from './components/PigDecorations';
import { PlayerBar } from './components/PlayerBar';
import { RightSidebar } from './components/RightSidebar';
import { FormatsPopover } from './components/VersionsPopover';
import { HomeAlbumsView } from './components/views/HomeAlbumsView';
import { useLibrary } from './hooks/useLibrary';
import { useListeningHistory } from './hooks/useListeningHistory';
import { useYouTubePlayer } from './hooks/useYouTubePlayer';
import { cachedFetchJson, getPreloadBudget, preloadArtwork } from './lib/apiClient';
import {
  normalizeTrackKey,
  pickNextSimilarTrack,
  rankSimilarLibraryTracks,
} from './lib/smartQueue';
import { createId } from './lib/youtube';

// Code-split secondary views & heavy overlays so initial startup downloads only what Home needs
const StageView = lazy(() =>
  import('./components/StageView').then((m) => ({ default: m.StageView })),
);
const FullscreenView = lazy(() =>
  import('./components/FullscreenView').then((m) => ({ default: m.FullscreenView })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const AlbumView = lazy(() =>
  import('./components/views/AlbumView').then((m) => ({ default: m.AlbumView })),
);
const ArtistView = lazy(() =>
  import('./components/views/ArtistView').then((m) => ({ default: m.ArtistView })),
);
const DiscoveryChartView = lazy(() =>
  import('./components/views/DiscoveryChartView').then((m) => ({ default: m.DiscoveryChartView })),
);
const GenreCollectionView = lazy(() =>
  import('./components/views/GenreCollectionView').then((m) => ({ default: m.GenreCollectionView })),
);
const GenresView = lazy(() =>
  import('./components/views/GenresView').then((m) => ({ default: m.GenresView })),
);
const HistoryView = lazy(() =>
  import('./components/views/HistoryView').then((m) => ({ default: m.HistoryView })),
);
const HomeView = lazy(() =>
  import('./components/views/HomeView').then((m) => ({ default: m.HomeView })),
);
const ImportView = lazy(() =>
  import('./components/views/ImportView').then((m) => ({ default: m.ImportView })),
);
const LibraryHubView = lazy(() =>
  import('./components/views/LibraryHubView').then((m) => ({ default: m.LibraryHubView })),
);
const PlaylistFinderView = lazy(() =>
  import('./components/views/PlaylistFinderView').then((m) => ({ default: m.PlaylistFinderView })),
);
const PlaylistView = lazy(() =>
  import('./components/views/PlaylistView').then((m) => ({ default: m.PlaylistView })),
);
const SavedAlbumsView = lazy(() =>
  import('./components/views/SavedAlbumsView').then((m) => ({ default: m.SavedAlbumsView })),
);
const SearchView = lazy(() =>
  import('./components/views/SearchView').then((m) => ({ default: m.SearchView })),
);
import type {
  AlbumDetail,
  AlbumTrackEntry,
  ArtistSearchResult,
  ArtistSongItem,
  BackdropMode,
  ChartDefinition,
  ChartDetail,
  ChartTrackItem,
  FullscreenFormatMode,
  ListeningHistoryEntry,
  LyricLine,
  LyricsResponse,
  PairedYouTubeResult,
  Playlist,
  RecommendationItem,
  ResolvedYouTubeTrack,
  RightSidebarTab,
  SearchAlbumResult,
  SeedRecommendationItem,
  ToastMessage,
  Track,
  ViewRoute,
  YouTubeSearchResult,
} from './types';

const STAGE_PREF_KEY = 'soundline_stage_pref_v1';
const DISCOVERY_PREF_KEY = 'amuse_discovery_v1';

interface DiscoveryMemory {
  recentlyRecommendedKeys: string[];
  skippedKeys: string[];
}

function loadDiscoveryMemory(): DiscoveryMemory {
  try {
    const raw = window.localStorage.getItem(DISCOVERY_PREF_KEY);
    if (!raw) return { recentlyRecommendedKeys: [], skippedKeys: [] };
    const parsed = JSON.parse(raw) as Partial<DiscoveryMemory>;
    return {
      recentlyRecommendedKeys: Array.isArray(parsed.recentlyRecommendedKeys)
        ? parsed.recentlyRecommendedKeys.filter((k): k is string => typeof k === 'string').slice(-120)
        : [],
      skippedKeys: Array.isArray(parsed.skippedKeys)
        ? parsed.skippedKeys.filter((k): k is string => typeof k === 'string').slice(-80)
        : [],
    };
  } catch {
    return { recentlyRecommendedKeys: [], skippedKeys: [] };
  }
}

function saveDiscoveryMemory(mem: DiscoveryMemory) {
  try {
    window.localStorage.setItem(
      DISCOVERY_PREF_KEY,
      JSON.stringify({
        recentlyRecommendedKeys: mem.recentlyRecommendedKeys.slice(-120),
        skippedKeys: mem.skippedKeys.slice(-80),
      }),
    );
  } catch {
    // ignore storage errors
  }
}

function saveStagePref(mode: 'browse' | 'stage') {
  try {
    window.localStorage.setItem(STAGE_PREF_KEY, mode);
  } catch {
    // ignore storage errors
  }
}

function routeKey(r: ViewRoute): string {
  if (r.type === 'playlist') return `playlist:${r.playlistId}`;
  if (r.type === 'chart') return `chart:${r.chartId}`;
  if (r.type === 'album') return `album:${r.collectionId}`;
  if (r.type === 'artist') return `artist:${r.artistId ?? r.name.toLowerCase()}`;
  if (r.type === 'genre') return `genre:${r.genreId}`;
  if (r.type === 'search') return `search:${r.query ?? ''}`;
  return r.type;
}

function albumEntryToPlaceholderTrack(album: AlbumDetail, entry: AlbumTrackEntry): Track {
  return {
    id: `albtrack:${album.collectionId}:${entry.trackNumber}`,
    youtubeId: '',
    title: entry.title,
    artist: entry.artist,
    album: album.title,
    genre: entry.genre || album.genre,
    durationSeconds: entry.durationSeconds,
    thumbnailUrl: album.artworkUrl,
    artworkUrl: album.artworkUrl,
    source: 'album',
    addedAt: Date.now(),
  };
}

export default function App() {
  const {
    data,
    trackMap,
    likedSet,
    savedAlbums,
    savedAlbumIdSet,
    toggleSaveAlbum,
    addTrack,
    patchTrack,
    addTracksBatch,
    deleteTrack,
    updateTrackDuration,
    toggleLike,
    recordPlayed,
    resetRecommendations,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
    setVolume,
    toggleMute,
    setPlaybackRate,
    toggleShuffle,
    cycleRepeat,
    exportLibraryJson,
    importLibraryJson,
    resetToDefaults,
  } = useLibrary();

  // Navigation history (defaults to Home album-discovery page)
  const [navState, setNavState] = useState<{ history: ViewRoute[]; idx: number }>({
    history: [{ type: 'home' }],
    idx: 0,
  });
  const route = navState.history[navState.idx] ?? { type: 'home' };

  // Desktop collapsible sidebars (Left default open on wide screens, Right default closed)
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [rightSidebarOpen, setRightSidebarOpen] = useState(false);
  const [rightSidebarTab, setRightSidebarTab] = useState<RightSidebarTab>('queue');

  // Stage is an optional immersive video mode; Fullscreen is the artwork+lyrics mode — both default closed
  const [stageOpen, setStageOpen] = useState(false);
  const [spectrumOpen, setSpectrumOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('amuse_stage_spectrum_open_v1') === '1';
    } catch {
      return false;
    }
  });
  const toggleSpectrum = useCallback(() => {
    setSpectrumOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('amuse_stage_spectrum_open_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [disableCaptionsByDefault, setDisableCaptionsByDefault] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('amuse_disable_yt_captions_v1');
      return stored === null ? true : stored === '1';
    } catch {
      return true;
    }
  });
  const toggleDisableCaptions = useCallback(() => {
    setDisableCaptionsByDefault((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('amuse_disable_yt_captions_v1', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const {
    historyEntries,
    recordHistorySession,
    removeHistoryEntry,
    clearHistory,
  } = useListeningHistory();
  const playbackSessionKeyRef = useRef<string | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [fullscreenFormat, setFullscreenFormat] = useState<FullscreenFormatMode>('audio');
  const [fullscreenLyrics, setFullscreenLyrics] = useState<{
    lines: LyricLine[];
    plainLyrics: string | null;
    loading: boolean;
  }>({ lines: [], plainLyrics: null, loading: false });
  const [formatsPopoverOpen, setFormatsPopoverOpen] = useState(false);

  const stageOpenRef = useRef(stageOpen);
  stageOpenRef.current = stageOpen;
  const wantVideoSwapRef = useRef<Set<string>>(new Set());

  const setStageOpenAndRemember = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setStageOpen((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      stageOpenRef.current = resolved;
      saveStagePref(resolved ? 'stage' : 'browse');
      return resolved;
    });
  }, []);

  const navigate = useCallback(
    (next: ViewRoute) => {
      setStageOpenAndRemember(false);
      setFormatsPopoverOpen(false);
      setNavState((prev) => {
        const current = prev.history[prev.idx];
        if (current && routeKey(current) === routeKey(next)) return prev;
        const sliced = prev.history.slice(0, prev.idx + 1);
        sliced.push(next);
        return { history: sliced, idx: sliced.length - 1 };
      });
    },
    [setStageOpenAndRemember],
  );

  const canGoBack = navState.idx > 0;
  const canGoForward = navState.idx < navState.history.length - 1;

  const openRightTab = useCallback(
    (tab: RightSidebarTab) => {
      if (rightSidebarOpen && rightSidebarTab === tab) {
        setRightSidebarOpen(false);
      } else {
        setRightSidebarTab(tab);
        setRightSidebarOpen(true);
      }
    },
    [rightSidebarOpen, rightSidebarTab],
  );

  // Dynamic Discovery Charts catalog (for Charts route)
  const [charts, setCharts] = useState<ChartDefinition[]>([]);
  const [chartsLoading, setChartsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    cachedFetchJson<{ charts?: ChartDefinition[] }>('/api/charts', {
      ttlMs: 30 * 60_000,
      timeoutMs: 8000,
      retries: 1,
    })
      .then((json) => {
        if (!cancelled) {
          setCharts(Array.isArray(json?.charts) ? json!.charts : []);
          setChartsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setChartsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Backdrop & search state — Standard Audio (artwork) is ALWAYS the default during normal playback
  const [backdropMode, setBackdropMode] = useState<BackdropMode>('artwork');
  const [autoSimilar, setAutoSimilar] = useState(true);
  const [loadingSimilar, setLoadingSimilar] = useState(false);
  const [topSearch, setTopSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchSuggestions, setSearchSuggestions] = useState<{
    songs: ArtistSongItem[];
    artists: ArtistSearchResult[];
    albums: SearchAlbumResult[];
    loading: boolean;
  }>({ songs: [], artists: [], albums: [], loading: false });
  const searchBoxRef = useRef<HTMLFormElement | null>(null);
  const [resolvingExternalKey, setResolvingExternalKey] = useState<string | null>(null);

  // Paired official music video / audio cache per track ID (+ fresh ref mirror for async handlers)
  const [pairCache, setPairCache] = useState<Record<string, PairedYouTubeResult>>({});
  const pairCacheRef = useRef<Record<string, PairedYouTubeResult>>({});
  pairCacheRef.current = pairCache;
  const [loadingPair, setLoadingPair] = useState(false);
  const pairInFlightRef = useRef<Set<string>>(new Set());
  const pairByQueryCacheRef = useRef<Map<string, PairedYouTubeResult>>(new Map());
  const prefetchInFlightRef = useRef<Set<string>>(new Set());

  // Monotonic sequence token cancelling stale async skip/resolve calls immediately
  const playRequestSeqRef = useRef(0);

  // Strict active album playback session (keeps skipping & looping exclusively inside the album)
  const activeAlbumRef = useRef<{
    collectionId: string;
    title: string;
    tracks: Track[];
    order: number[];
    position: number;
    shuffled: boolean;
  } | null>(null);

  // Modals
  const [playlistModalOpen, setPlaylistModalOpen] = useState(false);
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<Track | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'default') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  // Active playback state & smart queue
  const [ephemeralTrack, setEphemeralTrack] = useState<Track | null>(null);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() => {
    return data.recentlyPlayedIds[0] ?? data.tracks[0]?.id ?? null;
  });
  const [currentPlaylistContextId, setCurrentPlaylistContextId] = useState<string | null>(null);
  const [queueItems, setQueueItems] = useState<QueueDisplayItem[]>([]);
  const [pastTracks, setPastTracks] = useState<Track[]>([]);
  const hasBootCuedRef = useRef(false);
  const lastFetchedSimilarForRef = useRef<string | null>(null);
  const discoveryMemRef = useRef<DiscoveryMemory>(loadDiscoveryMemory());
  const sessionSeedRef = useRef<number>(Math.floor(Date.now() / 1000) % 10000);
  const refillInFlightRef = useRef(false);

  const currentTrack = useMemo(() => {
    if (ephemeralTrack && ephemeralTrack.id === currentTrackId) return ephemeralTrack;
    return currentTrackId ? trackMap.get(currentTrackId) ?? null : null;
  }, [currentTrackId, ephemeralTrack, trackMap]);

  const repeatRef = useRef(data.repeat);
  const shuffleRef = useRef(data.shuffle);
  const queueItemsRef = useRef(queueItems);
  const currentTrackRef = useRef(currentTrack);
  const playlistContextRef = useRef(currentPlaylistContextId);
  const autoSimilarRef = useRef(autoSimilar);
  const backdropModeRef = useRef(backdropMode);
  const tracksRef = useRef(data.tracks);
  const playlistsRef = useRef(data.playlists);
  const profileRef = useRef(data.recommendationProfile);
  const recentIdsRef = useRef(data.recentlyPlayedIds);

  repeatRef.current = data.repeat;
  shuffleRef.current = data.shuffle;
  queueItemsRef.current = queueItems;
  currentTrackRef.current = currentTrack;
  playlistContextRef.current = currentPlaylistContextId;
  autoSimilarRef.current = autoSimilar;
  backdropModeRef.current = backdropMode;
  tracksRef.current = data.tracks;
  playlistsRef.current = data.playlists;
  profileRef.current = data.recommendationProfile;
  recentIdsRef.current = data.recentlyPlayedIds;

  const playNextRef = useRef<(isManualSkip?: boolean) => void>(() => {});

  const {
    hostRef,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    activeVideoId,
    error: playerError,
    loadTrack,
    getExactCurrentTime,
    play,
    pause,
    seekTo,
    clearError,
    requestHighQuality,
  } = useYouTubePlayer({
    volume: data.volume,
    isMuted: data.isMuted,
    playbackRate: data.playbackRate,
    disableCaptionsByDefault,
    onEnded: () => playNextRef.current(false),
    onDurationResolved: (youtubeId, dur) => updateTrackDuration(youtubeId, dur),
  });

  // Record a listening history session ONLY once real playback begins (isPlaying === true)
  // and activeVideoId matches the currently selected track's verified stream IDs.
  useEffect(() => {
    if (!isPlaying || !currentTrack || !activeVideoId) return;
    const knownIds = new Set(
      [
        currentTrack.youtubeId,
        currentTrack.audioYoutubeId,
        currentTrack.musicVideoYoutubeId,
        pairCacheRef.current[currentTrack.id]?.audio?.youtubeId,
        pairCacheRef.current[currentTrack.id]?.video?.youtubeId,
      ].filter(Boolean),
    );
    if (knownIds.size > 0 && !knownIds.has(activeVideoId)) return;
    const sessionKey =
      playbackSessionKeyRef.current || `${currentTrack.id}_${Date.now()}`;
    playbackSessionKeyRef.current = sessionKey;
    recordHistorySession({
      sessionKey,
      trackId: currentTrack.id,
      youtubeId: currentTrack.audioYoutubeId || currentTrack.youtubeId || activeVideoId,
      audioYoutubeId: currentTrack.audioYoutubeId,
      musicVideoYoutubeId: currentTrack.musicVideoYoutubeId,
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      genre: currentTrack.genre,
      artworkUrl: currentTrack.artworkUrl,
      thumbnailUrl: currentTrack.thumbnailUrl,
      durationSeconds: currentTrack.durationSeconds,
      playbackMode: backdropModeRef.current === 'video' && stageOpenRef.current ? 'video' : 'audio',
    });
  }, [isPlaying, activeVideoId, currentTrack, recordHistorySession]);

  // Debounced live autocomplete suggestions using lightweight /api/search/suggest
  useEffect(() => {
    const cleaned = topSearch.trim();
    if (!searchFocused || cleaned.length < 2) {
      setSearchSuggestions({ songs: [], artists: [], albums: [], loading: false });
      return;
    }
    const controller = new AbortController();
    setSearchSuggestions((prev) => ({ ...prev, loading: true }));
    const timer = window.setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(cleaned)}`, {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            payload: {
              songs?: ArtistSongItem[];
              artists?: ArtistSearchResult[];
              albums?: SearchAlbumResult[];
            } | null,
          ) => {
            if (controller.signal.aborted) return;
            if (!payload) {
              setSearchSuggestions({ songs: [], artists: [], albums: [], loading: false });
              return;
            }
            setSearchSuggestions({
              songs: Array.isArray(payload.songs) ? payload.songs.slice(0, 5) : [],
              artists: Array.isArray(payload.artists) ? payload.artists.slice(0, 2) : [],
              albums: Array.isArray(payload.albums) ? payload.albums.slice(0, 2) : [],
              loading: false,
            });
          },
        )
        .catch(() => {
          if (!controller.signal.aborted) {
            setSearchSuggestions({ songs: [], artists: [], albums: [], loading: false });
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [topSearch, searchFocused]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchFocused) return;
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [searchFocused]);

  const isPlayingRef = useRef(isPlaying);
  const currentTimeRef = useRef(currentTime);
  const activeVideoIdRef = useRef(activeVideoId);
  isPlayingRef.current = isPlaying;
  currentTimeRef.current = currentTime;
  activeVideoIdRef.current = activeVideoId;

  const currentPair = currentTrack ? pairCache[currentTrack.id] ?? null : null;
  const matchedVideoId =
    currentTrack?.musicVideoYoutubeId || currentPair?.video?.youtubeId || null;
  const hasMatchedVideo = Boolean(
    matchedVideoId && (currentPair?.video || currentTrack?.mediaType === 'video'),
  );
  const usingVideoBackdrop =
    Boolean(currentTrack) &&
    backdropMode === 'video' &&
    Boolean(activeVideoId && (hasMatchedVideo || currentTrack?.mediaType === 'video'));

  // Populate initial similar queue on first mount
  useEffect(() => {
    if (queueItems.length > 0 || !currentTrack || currentPlaylistContextId) return;
    const ranked = rankSimilarLibraryTracks(
      currentTrack,
      data.tracks,
      data.playlists,
      data.recommendationProfile,
      new Set([currentTrack.id]),
      5,
    );
    if (ranked.length > 0) {
      setQueueItems(
        ranked.map((r) => ({
          key: `sim_${r.track.id}_${createId('q')}`,
          track: r.track,
          reason: r.reason,
        })),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Adaptive silent background prefetch for upcoming queue tracks (supports AbortSignal cancellation)
  const prefetchPairForTrack = useCallback(
    (track: Track | undefined, options?: { signal?: AbortSignal; preloadImage?: boolean }) => {
      if (!track || options?.signal?.aborted) return;
      if (options?.preloadImage !== false) {
        const art = track.artworkUrl || track.thumbnailUrl;
        if (art) preloadArtwork(art);
      }
      const key = normalizeTrackKey(track.artist, track.title);
      if (!key || pairByQueryCacheRef.current.has(key) || prefetchInFlightRef.current.has(key)) {
        return;
      }
      prefetchInFlightRef.current.add(key);
      const durParam =
        track.durationSeconds > 20 ? `&duration=${Math.round(track.durationSeconds)}` : '';
      cachedFetchJson<PairedYouTubeResult>(
        `/api/youtube/pair?artist=${encodeURIComponent(track.artist)}&title=${encodeURIComponent(track.title)}${durParam}`,
        {
          ttlMs: 20 * 60_000,
          timeoutMs: 9000,
          retries: 1,
          signal: options?.signal,
        },
      )
        .then((pair) => {
          if (options?.signal?.aborted) return;
          if (pair && (pair.audio?.youtubeId || pair.video?.youtubeId)) {
            pairByQueryCacheRef.current.set(key, pair);
            setPairCache((prev) => (prev[track.id] ? prev : { ...prev, [track.id]: pair }));
          }
        })
        .catch(() => {
          // silent background prefetch failure
        })
        .finally(() => {
          prefetchInFlightRef.current.delete(key);
        });
    },
    [],
  );

  // Intelligently preload the next 1-3 songs in the queue after active playback starts,
  // adapting to network speed & device memory and cancelling immediately on track/queue changes.
  useEffect(() => {
    if (!currentTrack || !isPlaying || queueItems.length === 0) return;
    const { count, preloadImages, staggerMs } = getPreloadBudget();
    const targets = queueItems.slice(0, count).map((item) => item.track);
    if (targets.length === 0) return;

    const controller = new AbortController();
    const timers: number[] = [];

    targets.forEach((track, idx) => {
      const delay = 450 + idx * staggerMs;
      const timerId = window.setTimeout(() => {
        if (controller.signal.aborted) return;
        prefetchPairForTrack(track, { signal: controller.signal, preloadImage: preloadImages });
      }, delay);
      timers.push(timerId);
    });

    return () => {
      controller.abort();
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [currentTrack?.id, isPlaying, queueItems, prefetchPairForTrack]);

  // Helper to build looping album queue items from activeAlbumRef
  const buildAlbumQueueItems = useCallback(
    (albumState: NonNullable<typeof activeAlbumRef.current>): QueueDisplayItem[] => {
      const len = albumState.order.length;
      if (len <= 1) return [];
      const items: QueueDisplayItem[] = [];
      for (let step = 1; step < len; step++) {
        const orderIdx = (albumState.position + step) % len;
        const trackIdx = albumState.order[orderIdx];
        const t = albumState.tracks[trackIdx];
        if (!t) continue;
        const wrapped = albumState.position + step >= len;
        items.push({
          key: `alb_${albumState.collectionId}_${trackIdx}_${step}`,
          track: t,
          reason: wrapped
            ? `Loops · ${albumState.title}`
            : albumState.shuffled
              ? `Shuffled · ${albumState.title}`
              : albumState.title,
        });
      }
      return items;
    },
    [],
  );

  // Automatically resolve official music video for active track
  const fetchOfficialPair = useCallback(
    async (track: Track, autoSwapToVideo: boolean): Promise<PairedYouTubeResult | null> => {
      if (autoSwapToVideo) {
        wantVideoSwapRef.current.add(track.id);
      }

      const cached = pairCacheRef.current[track.id];
      if (cached) {
        const wantsVideo =
          wantVideoSwapRef.current.has(track.id) ||
          (stageOpenRef.current && backdropModeRef.current === 'video');
        if (
          wantsVideo &&
          cached.video?.youtubeId &&
          currentTrackRef.current?.id === track.id &&
          cached.video.youtubeId !== activeVideoIdRef.current
        ) {
          wantVideoSwapRef.current.delete(track.id);
          loadTrack(
            cached.video.youtubeId,
            isPlayingRef.current || stageOpenRef.current,
            getExactCurrentTime(),
          );
        } else if (autoSwapToVideo) {
          wantVideoSwapRef.current.delete(track.id);
        }
        return cached;
      }

      // If a prefetch is already running, let it finish — wantVideoSwapRef guarantees the swap runs
      if (pairInFlightRef.current.has(track.id)) return null;

      pairInFlightRef.current.add(track.id);
      setLoadingPair(true);
      try {
        const qKey = normalizeTrackKey(track.artist, track.title);
        const queryCached = pairByQueryCacheRef.current.get(qKey);
        let pair: PairedYouTubeResult | null = queryCached ?? null;
        if (!pair) {
          const durParam =
            track.durationSeconds > 20 ? `&duration=${Math.round(track.durationSeconds)}` : '';
          pair = await cachedFetchJson<PairedYouTubeResult>(
            `/api/youtube/pair?artist=${encodeURIComponent(track.artist)}&title=${encodeURIComponent(track.title)}${durParam}`,
            { ttlMs: 20 * 60_000, timeoutMs: 10_000, retries: 1 },
          );
          if (!pair) return null;
          if (pair.audio?.youtubeId || pair.video?.youtubeId) {
            pairByQueryCacheRef.current.set(qKey, pair);
          }
        }
        setPairCache((prev) => ({ ...prev, [track.id]: pair! }));

        if (trackMap.has(track.id)) {
          patchTrack(track.id, {
            audioYoutubeId: track.audioYoutubeId || pair.audio?.youtubeId,
            musicVideoYoutubeId: pair.video?.youtubeId || track.musicVideoYoutubeId,
          });
        }

        const explicitSwap = wantVideoSwapRef.current.has(track.id);
        const wantsVideo =
          explicitSwap || (stageOpenRef.current && backdropModeRef.current === 'video');
        if (
          wantsVideo &&
          pair.video?.youtubeId &&
          currentTrackRef.current?.id === track.id &&
          pair.video.youtubeId !== activeVideoIdRef.current
        ) {
          wantVideoSwapRef.current.delete(track.id);
          const ts = getExactCurrentTime();
          // Never surprise-swap mid-song after 12s unless the user explicitly requested video mode
          if (explicitSwap || ts <= 12) {
            loadTrack(pair.video.youtubeId, isPlayingRef.current || stageOpenRef.current, ts);
          }
        } else if (wantsVideo) {
          wantVideoSwapRef.current.delete(track.id);
        }
        return pair;
      } catch {
        return null;
      } finally {
        pairInFlightRef.current.delete(track.id);
        setLoadingPair(false);
      }
    },
    [getExactCurrentTime, loadTrack, patchTrack, trackMap],
  );

  // Cue initial track silently on boot
  useEffect(() => {
    if (hasBootCuedRef.current) return;
    if (currentTrack && currentTrack.youtubeId) {
      hasBootCuedRef.current = true;
      const bootId =
        (backdropMode === 'video' && currentTrack.musicVideoYoutubeId) ||
        currentTrack.audioYoutubeId ||
        currentTrack.youtubeId;
      loadTrack(bootId, false, 0);
      void fetchOfficialPair(currentTrack, false);
    }
  }, [backdropMode, currentTrack, fetchOfficialPair, loadTrack]);

  useEffect(() => {
    if (!currentTrack || !currentTrack.youtubeId) return;
    if (!pairCacheRef.current[currentTrack.id]) {
      // Never auto-swap normal playback into a music video unless user launches Stage or picks Video
      void fetchOfficialPair(currentTrack, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id]);

  // Fetch synced/plain lyrics on demand while Fullscreen lyrics mode is active
  useEffect(() => {
    if (
      !fullscreenOpen ||
      !currentTrack ||
      (fullscreenFormat !== 'lyrics-overlay' && fullscreenFormat !== 'lyrics-video')
    ) {
      return;
    }
    let cancelled = false;
    setFullscreenLyrics((prev) => ({ ...prev, loading: true }));
    const params = new URLSearchParams({
      title: currentTrack.title,
      artist: currentTrack.artist,
      mediaType: usingVideoBackdrop ? 'video' : 'audio',
    });
    if (currentTrack.durationSeconds > 0) {
      params.set('duration', String(Math.round(currentTrack.durationSeconds)));
    }
    if (activeVideoId) {
      params.set('videoId', activeVideoId);
    }
    fetch(`/api/lyrics?${params.toString()}`)
      .then((res) => (res.ok ? (res.json() as Promise<LyricsResponse>) : null))
      .then((payload) => {
        if (cancelled) return;
        setFullscreenLyrics({
          lines: Array.isArray(payload?.lines) ? payload!.lines : [],
          plainLyrics: payload?.plainLyrics ?? null,
          loading: false,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setFullscreenLyrics({ lines: [], plainLyrics: null, loading: false });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    fullscreenOpen,
    fullscreenFormat,
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.durationSeconds,
    usingVideoBackdrop,
    activeVideoId,
  ]);

  // Refill continuous 3-bucket discovery queue from the broader catalog (anti-repeat & skip-aware)
  const refillSimilarQueue = useCallback(
    async (seedTrack: Track, replace = false, autoPlayFirst = false) => {
      // Never mix unrelated recommended songs into an active album listening session
      if (playlistContextRef.current?.startsWith('album:') || activeAlbumRef.current) {
        return;
      }
      if (refillInFlightRef.current && !autoPlayFirst) return;
      refillInFlightRef.current = true;
      setLoadingSimilar(true);
      const reqSeq = playRequestSeqRef.current;
      try {
        const mem = discoveryMemRef.current;
        const topProfileArtists = Object.entries(profileRef.current.artistCounts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([a]) => a);
        const topProfileGenres = Object.entries(profileRef.current.genreCounts)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([g]) => g);
        const totalPlays = Object.values(profileRef.current.trackCounts || {}).reduce(
          (sum, c) => sum + (Number.isFinite(c) ? c : 0),
          0,
        );

        const excludeKeys = [
          normalizeTrackKey(seedTrack.artist, seedTrack.title),
          ...queueItemsRef.current.map((q) => normalizeTrackKey(q.track.artist, q.track.title)),
          ...recentIdsRef.current
            .slice(0, 14)
            .map((id) => {
              const t = tracksRef.current.find((x) => x.id === id);
              return t ? normalizeTrackKey(t.artist, t.title) : '';
            })
            .filter(Boolean),
        ];

        sessionSeedRef.current += 1;

        const res = await fetch('/api/recommendations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seedTrack: {
              title: seedTrack.title,
              artist: seedTrack.artist,
              genre: seedTrack.genre,
            },
            artists: topProfileArtists,
            genres: Array.from(
              new Set([...(seedTrack.genre ? [seedTrack.genre] : []), ...topProfileGenres]),
            ).slice(0, 4),
            totalPlays,
            excludeKeys,
            skippedKeys: mem.skippedKeys,
            recentlyRecommendedKeys: mem.recentlyRecommendedKeys,
            sessionSeed: sessionSeedRef.current,
          }),
        });

        // Drop stale async refill if user already switched tracks or entered an album
        if (autoPlayFirst && playRequestSeqRef.current !== reqSeq) return;
        if (playlistContextRef.current?.startsWith('album:') || activeAlbumRef.current) return;

        let resolvedItems: QueueDisplayItem[] = [];
        const bucketLabel: Record<string, string> = {
          familiar: 'Familiar',
          adjacent: 'Adjacent',
          exploratory: 'Explore',
        };

        if (res.ok) {
          const json = (await res.json()) as { recommendations?: RecommendationItem[] };
          const recs = (json.recommendations || []).slice(0, 8);

          // Record returned keys into anti-repeat memory right away
          if (recs.length > 0) {
            const nextRecent = [
              ...mem.recentlyRecommendedKeys,
              ...recs.map((r) => normalizeTrackKey(r.artist, r.title)),
            ];
            discoveryMemRef.current = {
              ...mem,
              recentlyRecommendedKeys: Array.from(new Set(nextRecent)).slice(-120),
            };
            saveDiscoveryMemory(discoveryMemRef.current);
          }

          // Verify real playable YouTube streams before adding to queue (never mark unmatched as playable)
          const targetCount = autoPlayFirst ? 4 : 5;
          for (const rec of recs) {
            if (resolvedItems.length >= targetCount) break;
            try {
              const pairRes = await fetch(
                `/api/youtube/pair?artist=${encodeURIComponent(rec.artist)}&title=${encodeURIComponent(rec.title)}`,
              );
              if (!pairRes.ok) continue;
              const pair = (await pairRes.json()) as PairedYouTubeResult;
              const streamId =
                backdropModeRef.current === 'video'
                  ? pair.video?.youtubeId || pair.audio?.youtubeId
                  : pair.audio?.youtubeId || pair.video?.youtubeId;
              if (!streamId) continue;

              const extTrack: Track = {
                id: `ext_${streamId}`,
                youtubeId: pair.audio?.youtubeId || streamId,
                audioYoutubeId: pair.audio?.youtubeId || streamId,
                musicVideoYoutubeId: pair.video?.youtubeId || undefined,
                title: rec.title,
                artist: rec.artist,
                album: rec.album,
                genre: rec.genre,
                channelName: pair.video?.channelName || pair.audio?.channelName || rec.artist,
                durationSeconds:
                  rec.durationSeconds ||
                  pair.video?.durationSeconds ||
                  pair.audio?.durationSeconds ||
                  0,
                thumbnailUrl: `https://i.ytimg.com/vi/${streamId}/hqdefault.jpg`,
                artworkUrl: rec.artworkUrl || `https://i.ytimg.com/vi/${streamId}/hqdefault.jpg`,
                mediaType: pair.video?.youtubeId ? 'video' : 'audio',
                source: 'Smart radio',
                addedAt: Date.now(),
              };
              setPairCache((prev) => ({ ...prev, [extTrack.id]: pair }));
              const prefix = rec.bucket ? bucketLabel[rec.bucket] : '';
              resolvedItems.push({
                key: `rec_${rec.id}_${createId('q')}`,
                track: extTrack,
                reason: prefix
                  ? `${prefix} · ${rec.reason || seedTrack.artist}`
                  : rec.reason || `Similar to ${seedTrack.artist}`,
              });
            } catch {
              // skip individual lookup error
            }
          }
        }

        // Only fall back to local library if external discovery returned nothing
        if (resolvedItems.length === 0) {
          const excludeIds = new Set<string>([
            seedTrack.id,
            ...recentIdsRef.current.slice(0, 8),
            ...(replace ? [] : queueItemsRef.current.map((q) => q.track.id)),
          ]);
          const libMatches = rankSimilarLibraryTracks(
            seedTrack,
            tracksRef.current,
            playlistsRef.current,
            profileRef.current,
            excludeIds,
            4,
          );
          resolvedItems = libMatches.map((c) => ({
            key: `lib_${c.track.id}_${createId('q')}`,
            track: c.track,
            reason: c.reason,
          }));
        }

        if (resolvedItems.length === 0) return;

        if (autoPlayFirst) {
          const [first, ...rest] = resolvedItems;
          if (currentTrackRef.current) {
            setPastTracks((prev) => [currentTrackRef.current!, ...prev.slice(0, 30)]);
          }
          setEphemeralTrack(trackMap.has(first.track.id) ? null : first.track);
          setCurrentTrackId(first.track.id);
          recordPlayed(first.track.id, first.track);
          const streamId =
            backdropModeRef.current === 'video'
              ? first.track.musicVideoYoutubeId ||
                first.track.audioYoutubeId ||
                first.track.youtubeId
              : first.track.audioYoutubeId || first.track.youtubeId;
          if (streamId) loadTrack(streamId, true, 0);
          pushToast(`Up next: ${first.track.title} · ${first.reason}`);
          setQueueItems(rest);
          return;
        }

        if (currentTrackRef.current?.id === seedTrack.id) {
          setQueueItems((prev) => {
            const existingKeys = new Set(
              prev.map((q) => normalizeTrackKey(q.track.artist, q.track.title)),
            );
            const fresh = resolvedItems.filter(
              (item) => !existingKeys.has(normalizeTrackKey(item.track.artist, item.track.title)),
            );
            return replace ? fresh : [...prev, ...fresh];
          });
        }
      } catch {
        // ignore failure
      } finally {
        refillInFlightRef.current = false;
        setLoadingSimilar(false);
      }
    },
    [loadTrack, pushToast, recordPlayed, trackMap],
  );

  // Keep autoplay queue topped up continuously whenever <= 2 tracks remain
  useEffect(() => {
    if (!currentTrack || currentPlaylistContextId || !autoSimilar) return;
    if (queueItems.length > 2) return;
    if (lastFetchedSimilarForRef.current === `${currentTrack.id}:${queueItems.length}`) return;
    lastFetchedSimilarForRef.current = `${currentTrack.id}:${queueItems.length}`;
    void refillSimilarQueue(currentTrack, false, false);
  }, [autoSimilar, currentPlaylistContextId, currentTrack, queueItems.length, refillSimilarQueue]);

  // Core track starter — preserves strict looping album session & cancels stale skips
  const startTrack = useCallback(
    (
      track: Track,
      listContext?: Track[],
      contextPlaylistId?: string | null,
      openStageOnPlay = false,
      forcedShuffle?: boolean,
    ) => {
      playRequestSeqRef.current += 1;
      // Allocate a fresh listening history session key for each intentional track play
      playbackSessionKeyRef.current = `${track.id}_${Date.now()}_${playRequestSeqRef.current}`;
      if (currentTrackRef.current && currentTrackRef.current.id !== track.id) {
        setPastTracks((prev) => [currentTrackRef.current!, ...prev.slice(0, 30)]);
      }
      hasBootCuedRef.current = true;
      lastFetchedSimilarForRef.current = null;
      setEphemeralTrack(trackMap.has(track.id) ? null : track);
      setCurrentTrackId(track.id);
      if (contextPlaylistId !== undefined) {
        setCurrentPlaylistContextId(contextPlaylistId);
        // Clear active album lock whenever switching outside an album context
        if (!contextPlaylistId || !contextPlaylistId.startsWith('album:')) {
          activeAlbumRef.current = null;
        }
      }

      if (openStageOnPlay) {
        setStageOpenAndRemember(true);
      }

      const cachedPair = pairCacheRef.current[track.id];
      const preferredId =
        backdropModeRef.current === 'video'
          ? track.musicVideoYoutubeId ||
            cachedPair?.video?.youtubeId ||
            track.audioYoutubeId ||
            track.youtubeId
          : track.audioYoutubeId || cachedPair?.audio?.youtubeId || track.youtubeId;

      recordPlayed(track.id, track);
      if (preferredId) {
        loadTrack(preferredId, true, 0);
      }

      if (!cachedPair && preferredId) {
        // Stay on standard audio unless user explicitly opens Stage or selects Music Video
        void fetchOfficialPair(track, false);
      }

      if (listContext && contextPlaylistId) {
        // Strict album mode: keep entire album order, loop seamlessly back to Track 1
        if (contextPlaylistId.startsWith('album:')) {
          const useShuffle = forcedShuffle !== undefined ? forcedShuffle : shuffleRef.current;
          const idx = Math.max(0, listContext.findIndex((t) => t.id === track.id));
          let order = listContext.map((_, i) => i);
          if (useShuffle && order.length > 1) {
            const others = order.filter((i) => i !== idx);
            for (let i = others.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [others[i], others[j]] = [others[j], others[i]];
            }
            order = [idx, ...others];
          }
          const albumState = {
            collectionId: contextPlaylistId,
            title: track.album || 'Album',
            tracks: [...listContext],
            order,
            position: useShuffle ? 0 : idx,
            shuffled: useShuffle,
          };
          activeAlbumRef.current = albumState;
          const items = buildAlbumQueueItems(albumState);
          setQueueItems(items);
          prefetchPairForTrack(items[0]?.track);
          return;
        }

        const idx = listContext.findIndex((t) => t.id === track.id);
        const after =
          idx >= 0 ? listContext.slice(idx + 1) : listContext.filter((t) => t.id !== track.id);
        const ordered = [...after];
        if (shuffleRef.current) {
          for (let i = ordered.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
          }
        }
        const ctxName =
          contextPlaylistId === '__liked__'
            ? 'Liked Songs'
            : contextPlaylistId === '__library__'
              ? 'All Tracks'
              : contextPlaylistId.startsWith('chart:')
                ? charts.find((c) => `chart:${c.id}` === contextPlaylistId)?.title || 'Chart'
                : contextPlaylistId.startsWith('finder:')
                  ? 'Generated Mix'
                  : contextPlaylistId.startsWith('genre:')
                    ? 'Genre Collection'
                    : contextPlaylistId.startsWith('artist:')
                      ? contextPlaylistId.slice('artist:'.length) || 'Artist'
                      : playlistsRef.current.find((p) => p.id === contextPlaylistId)?.name || 'Playlist';
        const items = ordered.map((t) => ({
          key: `ctx_${t.id}_${createId('q')}`,
          track: t,
          reason: shuffleRef.current ? `Shuffled · ${ctxName}` : ctxName,
        }));
        setQueueItems(items);
        prefetchPairForTrack(items[0]?.track);
      } else if (contextPlaylistId === null) {
        const ranked = rankSimilarLibraryTracks(
          track,
          tracksRef.current,
          playlistsRef.current,
          profileRef.current,
          new Set([track.id, ...recentIdsRef.current.slice(0, 6)]),
          4,
        );
        const items = ranked.map((r) => ({
          key: `sim_${r.track.id}_${createId('q')}`,
          track: r.track,
          reason: r.reason,
        }));
        setQueueItems(items);
        prefetchPairForTrack(items[0]?.track);
      }
    },
    [
      buildAlbumQueueItems,
      fetchOfficialPair,
      loadTrack,
      prefetchPairForTrack,
      recordPlayed,
      setStageOpenAndRemember,
      trackMap,
    ],
  );

  // Instant track switcher for active album playback with monotonic cancellation
  const playAlbumPosition = useCallback(
    async (nextPosition: number) => {
      const albumState = activeAlbumRef.current;
      if (!albumState || albumState.order.length === 0) return;

      const len = albumState.order.length;
      const wrappedPos = ((nextPosition % len) + len) % len;
      albumState.position = wrappedPos;
      const trackIdx = albumState.order[wrappedPos];
      const target = albumState.tracks[trackIdx];
      if (!target) return;

      const reqSeq = ++playRequestSeqRef.current;
      if (currentTrackRef.current && currentTrackRef.current.id !== target.id) {
        setPastTracks((prev) => [currentTrackRef.current!, ...prev.slice(0, 30)]);
      }

      // Immediately update upcoming album queue & prefetch the FOLLOWING track
      const nextItems = buildAlbumQueueItems(albumState);
      setQueueItems(nextItems);
      prefetchPairForTrack(nextItems[0]?.track);

      // Fast path if already resolved or cached by query
      const qKey = normalizeTrackKey(target.artist, target.title);
      const cachedQueryPair = pairByQueryCacheRef.current.get(qKey);
      const cachedDirectId =
        backdropModeRef.current === 'video'
          ? target.musicVideoYoutubeId || cachedQueryPair?.video?.youtubeId || target.audioYoutubeId || target.youtubeId
          : target.audioYoutubeId || cachedQueryPair?.audio?.youtubeId || target.youtubeId;

      if (cachedDirectId) {
        const readyTrack: Track = {
          ...target,
          id: target.youtubeId ? target.id : `ext_${cachedDirectId}`,
          youtubeId: target.youtubeId || cachedQueryPair?.audio?.youtubeId || cachedDirectId,
          audioYoutubeId: target.audioYoutubeId || cachedQueryPair?.audio?.youtubeId || cachedDirectId,
          musicVideoYoutubeId: target.musicVideoYoutubeId || cachedQueryPair?.video?.youtubeId || undefined,
          thumbnailUrl: target.thumbnailUrl || `https://i.ytimg.com/vi/${cachedDirectId}/hqdefault.jpg`,
          artworkUrl: target.artworkUrl || `https://i.ytimg.com/vi/${cachedDirectId}/hqdefault.jpg`,
        };
        albumState.tracks[trackIdx] = readyTrack;
        if (cachedQueryPair) {
          setPairCache((prev) => ({ ...prev, [readyTrack.id]: cachedQueryPair }));
        }
        setEphemeralTrack(trackMap.has(readyTrack.id) ? null : readyTrack);
        setCurrentTrackId(readyTrack.id);
        recordPlayed(readyTrack.id, readyTrack);
        loadTrack(cachedDirectId, true, 0);
        return;
      }

      // Lazy resolve with cancellation token so rapid skipping never overwrites the latest selection
      setResolvingExternalKey(target.id);
      setEphemeralTrack(target);
      setCurrentTrackId(target.id);
      try {
        const durParam =
          target.durationSeconds > 20 ? `&duration=${Math.round(target.durationSeconds)}` : '';
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(target.artist)}&title=${encodeURIComponent(target.title)}${durParam}`,
        );
        if (playRequestSeqRef.current !== reqSeq) return; // stale skip cancelled!
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        if (playRequestSeqRef.current !== reqSeq) return;

        const audioId = pair?.audio?.youtubeId;
        const videoId = pair?.video?.youtubeId;
        const primaryId =
          backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;
        if (!primaryId) {
          pushToast(`Could not find stream for "${target.title}"`, 'error');
          if (len > 1 && playRequestSeqRef.current === reqSeq) {
            void playAlbumPosition(wrappedPos + 1);
          }
          return;
        }
        if (pair) pairByQueryCacheRef.current.set(qKey, pair);
        const resolved: Track = {
          ...target,
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: target.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
        };
        albumState.tracks[trackIdx] = resolved;
        if (pair) setPairCache((prev) => ({ ...prev, [resolved.id]: pair }));
        setEphemeralTrack(resolved);
        setCurrentTrackId(resolved.id);
        recordPlayed(resolved.id, resolved);
        loadTrack(primaryId, true, 0);
      } catch {
        if (playRequestSeqRef.current === reqSeq) {
          pushToast(`Could not load "${target.title}"`, 'error');
        }
      } finally {
        if (playRequestSeqRef.current === reqSeq) {
          setResolvingExternalKey(null);
        }
      }
    },
    [buildAlbumQueueItems, loadTrack, prefetchPairForTrack, pushToast, recordPlayed, trackMap],
  );

  // Resolve a track from an album (or placeholder queue item) and play it immediately
  const resolveAndPlayAlbumTrack = useCallback(
    async (
      album: AlbumDetail,
      entry: AlbumTrackEntry,
      shuffled = false,
      keepExistingQueue = false,
    ) => {
      const reqSeq = ++playRequestSeqRef.current;
      const rowKey = `${album.collectionId}:${entry.trackNumber}`;
      setResolvingExternalKey(rowKey);
      try {
        const qKey = normalizeTrackKey(entry.artist, entry.title);
        let pair: PairedYouTubeResult | null = pairByQueryCacheRef.current.get(qKey) ?? null;
        if (!pair) {
          const durParam =
            entry.durationSeconds > 20 ? `&duration=${Math.round(entry.durationSeconds)}` : '';
          const res = await fetch(
            `/api/youtube/pair?artist=${encodeURIComponent(entry.artist)}&title=${encodeURIComponent(entry.title)}${durParam}`,
          );
          if (playRequestSeqRef.current !== reqSeq) return;
          pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
          if (pair && (pair.audio?.youtubeId || pair.video?.youtubeId)) {
            pairByQueryCacheRef.current.set(qKey, pair);
          }
        }
        if (playRequestSeqRef.current !== reqSeq) return;

        const audioId = pair?.audio?.youtubeId;
        const videoId = pair?.video?.youtubeId;
        const primaryId =
          backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;

        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${entry.title}"`, 'error');
          return;
        }

        const resolvedTrack: Track = {
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          title: entry.title,
          artist: entry.artist,
          album: album.title,
          genre: entry.genre || album.genre,
          channelName: pair?.video?.channelName || pair?.audio?.channelName || entry.artist,
          durationSeconds:
            entry.durationSeconds ||
            pair?.video?.durationSeconds ||
            pair?.audio?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: album.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: 'album',
          addedAt: Date.now(),
        };

        if (pair) {
          setPairCache((prev) => ({ ...prev, [resolvedTrack.id]: pair! }));
        }

        if (keepExistingQueue) {
          startTrack(resolvedTrack, undefined, undefined, false);
          return;
        }

        const ctxId = `album:${album.collectionId}`;
        const allEntries = album.tracks.map((tr) =>
          tr.trackNumber === entry.trackNumber
            ? resolvedTrack
            : albumEntryToPlaceholderTrack(album, tr),
        );
        if (shuffled && !shuffleRef.current) {
          toggleShuffle();
        } else if (!shuffled && shuffleRef.current) {
          toggleShuffle();
        }
        // Playing from an album keeps the user inside the album browsing view with strict looping
        startTrack(resolvedTrack, allEntries, ctxId, false, shuffled);
      } catch {
        if (playRequestSeqRef.current === reqSeq) {
          pushToast('Unable to play this track right now. Please try again.', 'error');
        }
      } finally {
        if (playRequestSeqRef.current === reqSeq) {
          setResolvingExternalKey(null);
        }
      }
    },
    [pushToast, startTrack, toggleShuffle],
  );

  const handleTogglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  }, [currentTrack, isPlaying, pause, play]);

  const handlePlayQueueItem = useCallback(
    async (index: number) => {
      const q = queueItemsRef.current;
      const chosen = q[index];
      if (!chosen) return;

      // Keep active album position perfectly synced when clicking any item in the album queue
      if (activeAlbumRef.current && chosen.key.startsWith('alb_')) {
        const parts = chosen.key.split('_');
        const clickedTrackIdx = Number.parseInt(parts[parts.length - 2] ?? '', 10);
        const orderPos = activeAlbumRef.current.order.indexOf(clickedTrackIdx);
        if (orderPos >= 0) {
          void playAlbumPosition(orderPos);
          return;
        }
      }

      const reqSeq = ++playRequestSeqRef.current;
      if (currentTrackRef.current) {
        setPastTracks((prev) => [currentTrackRef.current!, ...prev.slice(0, 30)]);
      }

      const remaining = q.filter((_, i) => i !== index);
      setQueueItems(
        repeatRef.current === 'all' && currentTrackRef.current
          ? [
              ...remaining,
              {
                key: `rep_${currentTrackRef.current.id}_${createId('q')}`,
                track: currentTrackRef.current,
                reason: 'Repeat queue',
              },
            ]
          : remaining,
      );

      // Prefetch whatever sits next in the queue immediately
      prefetchPairForTrack(remaining[0]?.track);

      const nextTrack = chosen.track;

      // Lazy-resolve placeholder tracks with monotonic cancellation
      if (!nextTrack.youtubeId) {
        const qKey = normalizeTrackKey(nextTrack.artist, nextTrack.title);
        const cachedQueryPair = pairByQueryCacheRef.current.get(qKey);
        if (cachedQueryPair) {
          const audioId = cachedQueryPair.audio?.youtubeId;
          const videoId = cachedQueryPair.video?.youtubeId;
          const primaryId =
            backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;
          if (primaryId) {
            const resolved: Track = {
              ...nextTrack,
              id: `ext_${primaryId}`,
              youtubeId: audioId || primaryId,
              audioYoutubeId: audioId || primaryId,
              musicVideoYoutubeId: videoId || undefined,
              thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
              artworkUrl: nextTrack.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
              mediaType: videoId ? 'video' : 'audio',
            };
            setPairCache((prev) => ({ ...prev, [resolved.id]: cachedQueryPair }));
            setEphemeralTrack(resolved);
            setCurrentTrackId(resolved.id);
            recordPlayed(resolved.id, resolved);
            loadTrack(primaryId, true, 0);
            return;
          }
        }

        setResolvingExternalKey(nextTrack.id);
        setEphemeralTrack(nextTrack);
        setCurrentTrackId(nextTrack.id);
        try {
          const durParam =
            nextTrack.durationSeconds > 20 ? `&duration=${Math.round(nextTrack.durationSeconds)}` : '';
          const res = await fetch(
            `/api/youtube/pair?artist=${encodeURIComponent(nextTrack.artist)}&title=${encodeURIComponent(nextTrack.title)}${durParam}`,
          );
          if (playRequestSeqRef.current !== reqSeq) return;
          const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
          if (playRequestSeqRef.current !== reqSeq) return;
          const audioId = pair?.audio?.youtubeId;
          const videoId = pair?.video?.youtubeId;
          const primaryId =
            backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;
          if (!primaryId) {
            pushToast(`Skipped "${nextTrack.title}" (no stream found)`, 'error');
            return;
          }
          if (pair) pairByQueryCacheRef.current.set(qKey, pair);
          const resolved: Track = {
            ...nextTrack,
            id: `ext_${primaryId}`,
            youtubeId: audioId || primaryId,
            audioYoutubeId: audioId || primaryId,
            musicVideoYoutubeId: videoId || undefined,
            thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
            artworkUrl: nextTrack.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
            mediaType: videoId ? 'video' : 'audio',
          };
          if (pair) setPairCache((prev) => ({ ...prev, [resolved.id]: pair }));
          setEphemeralTrack(resolved);
          setCurrentTrackId(resolved.id);
          recordPlayed(resolved.id, resolved);
          loadTrack(primaryId, true, 0);
        } catch {
          if (playRequestSeqRef.current === reqSeq) {
            pushToast(`Could not load "${nextTrack.title}"`, 'error');
          }
        } finally {
          if (playRequestSeqRef.current === reqSeq) {
            setResolvingExternalKey(null);
          }
        }
        return;
      }

      setEphemeralTrack(trackMap.has(nextTrack.id) ? null : nextTrack);
      setCurrentTrackId(nextTrack.id);
      recordPlayed(nextTrack.id, nextTrack);

      const cachedPair = pairCacheRef.current[nextTrack.id];
      const streamId =
        backdropModeRef.current === 'video'
          ? nextTrack.musicVideoYoutubeId ||
            cachedPair?.video?.youtubeId ||
            nextTrack.audioYoutubeId ||
            nextTrack.youtubeId
          : nextTrack.audioYoutubeId || cachedPair?.audio?.youtubeId || nextTrack.youtubeId;
      loadTrack(streamId, true, 0);
      if (!cachedPair) void fetchOfficialPair(nextTrack, false);
    },
    [
      fetchOfficialPair,
      loadTrack,
      playAlbumPosition,
      prefetchPairForTrack,
      pushToast,
      recordPlayed,
      trackMap,
    ],
  );

  const handlePlayNext = useCallback(
    (isManualSkip = false) => {
      const active = currentTrackRef.current;

      // Early manual skip signals weak affinity so discovery stops repeating that track
      if (
        isManualSkip &&
        active &&
        !activeAlbumRef.current &&
        currentTimeRef.current > 1 &&
        currentTimeRef.current < 35
      ) {
        const skipKey = normalizeTrackKey(active.artist, active.title);
        const mem = discoveryMemRef.current;
        if (!mem.skippedKeys.includes(skipKey)) {
          discoveryMemRef.current = {
            ...mem,
            skippedKeys: [...mem.skippedKeys, skipKey].slice(-80),
          };
          saveDiscoveryMemory(discoveryMemRef.current);
        }
      }

      if (repeatRef.current === 'one' && active && !isManualSkip) {
        seekTo(0);
        play();
        return;
      }

      // STRICT ALBUM LOOPING: stay inside album order and wrap from final track back to Track 1!
      if (activeAlbumRef.current && playlistContextRef.current?.startsWith('album:')) {
        void playAlbumPosition(activeAlbumRef.current.position + 1);
        return;
      }

      const q = queueItemsRef.current;
      if (q.length > 0) {
        const nextIdx = shuffleRef.current && q.length > 1 ? Math.floor(Math.random() * q.length) : 0;
        void handlePlayQueueItem(nextIdx);
        return;
      }

      if (active && autoSimilarRef.current) {
        // Prioritize fresh external 3-bucket discovery instead of looping local library tracks
        void refillSimilarQueue(active, true, true);
        return;
      }

      if (active && repeatRef.current === 'all' && tracksRef.current.length > 0) {
        startTrack(tracksRef.current[0], tracksRef.current, '__library__', false);
      } else if (active) {
        const candidate = pickNextSimilarTrack(
          active,
          tracksRef.current,
          playlistsRef.current,
          profileRef.current,
          recentIdsRef.current,
        );
        if (candidate) {
          setPastTracks((prev) => [active, ...prev.slice(0, 30)]);
          setEphemeralTrack(null);
          setCurrentTrackId(candidate.track.id);
          recordPlayed(candidate.track.id, candidate.track);
          const preferredId =
            backdropModeRef.current === 'video'
              ? candidate.track.musicVideoYoutubeId ||
                candidate.track.audioYoutubeId ||
                candidate.track.youtubeId
              : candidate.track.audioYoutubeId || candidate.track.youtubeId;
          loadTrack(preferredId, true, 0);
          pushToast(`Playing similar: ${candidate.track.title} · ${candidate.reason}`);
        }
      }
    },
    [
      handlePlayQueueItem,
      loadTrack,
      play,
      playAlbumPosition,
      pushToast,
      recordPlayed,
      refillSimilarQueue,
      seekTo,
      startTrack,
    ],
  );

  playNextRef.current = handlePlayNext;

  const handlePlayPrev = useCallback(() => {
    if (currentTime > 3 && currentTrack && !currentTrack.isLive) {
      seekTo(0);
      return;
    }
    // STRICT ALBUM PREVIOUS: step back within album (wraps from Track 1 to final track)
    if (activeAlbumRef.current && playlistContextRef.current?.startsWith('album:')) {
      void playAlbumPosition(activeAlbumRef.current.position - 1);
      return;
    }
    if (pastTracks.length === 0) {
      seekTo(0);
      return;
    }
    playRequestSeqRef.current += 1;
    const [prevTrack, ...restPast] = pastTracks;
    setPastTracks(restPast);
    if (currentTrack) {
      setQueueItems((prev) => [
        { key: `prev_${currentTrack.id}_${createId('q')}`, track: currentTrack, reason: 'Previous' },
        ...prev,
      ]);
    }
    setEphemeralTrack(trackMap.has(prevTrack.id) ? null : prevTrack);
    setCurrentTrackId(prevTrack.id);
    recordPlayed(prevTrack.id, prevTrack);
    const preferredId =
      backdropModeRef.current === 'video'
        ? prevTrack.musicVideoYoutubeId || prevTrack.audioYoutubeId || prevTrack.youtubeId
        : prevTrack.audioYoutubeId || prevTrack.youtubeId;
    if (preferredId) loadTrack(preferredId, true, 0);
  }, [
    currentTime,
    currentTrack,
    loadTrack,
    pastTracks,
    playAlbumPosition,
    recordPlayed,
    seekTo,
    trackMap,
  ]);

  // Refs keep car/Bluetooth Media Session handlers pointed at latest playback state
  const playPrevRef = useRef<() => void>(() => {});
  playPrevRef.current = handlePlayPrev;
  const playRef = useRef<() => void>(() => {});
  playRef.current = play;
  const pauseRef = useRef<() => void>(() => {});
  pauseRef.current = pause;
  const seekToRef = useRef<(s: number) => void>(() => {});
  seekToRef.current = seekTo;
  currentTimeRef.current = currentTime;
  const durationRef = useRef(duration);
  durationRef.current = duration;

  // Wire Web Media Session API so car steering-wheel buttons, Bluetooth stereos,
  // headsets, and lock screens can Play/Pause, Skip, Go Back, or Replay songs.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const setHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Unsupported action in this browser
      }
    };

    setHandler('play', () => playRef.current());
    setHandler('pause', () => pauseRef.current());
    setHandler('nexttrack', () => playNextRef.current(true));
    setHandler('previoustrack', () => playPrevRef.current());
    setHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        seekToRef.current(details.seekTime);
      }
    });
    setHandler('seekbackward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
      seekToRef.current(Math.max(0, currentTimeRef.current - offset));
    });
    setHandler('seekforward', (details) => {
      const offset = typeof details.seekOffset === 'number' ? details.seekOffset : 10;
      const maxDur = durationRef.current > 0 ? durationRef.current : Infinity;
      seekToRef.current(Math.min(maxDur, currentTimeRef.current + offset));
    });
    setHandler('stop', () => {
      pauseRef.current();
      seekToRef.current(0);
    });

    return () => {
      setHandler('play', null);
      setHandler('pause', null);
      setHandler('nexttrack', null);
      setHandler('previoustrack', null);
      setHandler('seekto', null);
      setHandler('seekbackward', null);
      setHandler('seekforward', null);
      setHandler('stop', null);
    };
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (!currentTrack) {
      ms.metadata = null;
      ms.playbackState = 'none';
      return;
    }
    try {
      const artUrl = currentTrack.artworkUrl || currentTrack.thumbnailUrl;
      const artwork = artUrl
        ? [
            { src: artUrl, sizes: '256x256' },
            { src: artUrl, sizes: '512x512' },
          ]
        : [];
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'SWINESONG',
        artwork,
      });
    } catch {
      // Ignore MediaMetadata errors on older browsers
    }
    ms.playbackState = isPlaying ? 'playing' : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      !('mediaSession' in navigator) ||
      typeof navigator.mediaSession.setPositionState !== 'function'
    ) {
      return;
    }
    if (!currentTrack || currentTrack.isLive) return;
    const total = duration > 0 ? duration : currentTrack.durationSeconds;
    if (!Number.isFinite(total) || total <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration: total,
        playbackRate: Number.isFinite(data.playbackRate) && data.playbackRate > 0 ? data.playbackRate : 1,
        position: Math.max(0, Math.min(total, currentTime)),
      });
    } catch {
      // Ignore invalid position state errors
    }
  }, [currentTrack, currentTime, duration, data.playbackRate]);

  const handleSetBackdropMode = useCallback(
    (nextMode: BackdropMode) => {
      backdropModeRef.current = nextMode;
      setBackdropMode(nextMode);
      if (!currentTrack) return;
      const pair = pairCacheRef.current[currentTrack.id] || pairCache[currentTrack.id];
      if (nextMode === 'video') {
        const videoId = pair?.video?.youtubeId || currentTrack.musicVideoYoutubeId;
        if (videoId && videoId !== activeVideoIdRef.current) {
          loadTrack(videoId, isPlayingRef.current, getExactCurrentTime());
        } else if (!videoId) {
          wantVideoSwapRef.current.add(currentTrack.id);
          void fetchOfficialPair(currentTrack, true);
        }
      } else {
        wantVideoSwapRef.current.delete(currentTrack.id);
        const audioId =
          currentTrack.audioYoutubeId || pair?.audio?.youtubeId || currentTrack.youtubeId;
        if (audioId && audioId !== activeVideoIdRef.current && currentTrack.mediaType !== 'video') {
          loadTrack(audioId, isPlayingRef.current, getExactCurrentTime());
        }
      }
    },
    [currentTrack, fetchOfficialPair, getExactCurrentTime, loadTrack, pairCache],
  );

  const handleLaunchStage = useCallback(() => {
    backdropModeRef.current = 'video';
    stageOpenRef.current = true;
    setFullscreenOpen(false);
    setFormatsPopoverOpen(false);
    setBackdropMode('video');
    setStageOpenAndRemember(true);
    if (currentTrack) {
      const pair = pairCacheRef.current[currentTrack.id] || pairCache[currentTrack.id];
      const videoId = pair?.video?.youtubeId || currentTrack.musicVideoYoutubeId;
      if (videoId) {
        wantVideoSwapRef.current.delete(currentTrack.id);
        if (videoId !== activeVideoIdRef.current) {
          loadTrack(videoId, true, getExactCurrentTime());
        } else if (!isPlayingRef.current) {
          play();
        }
      } else {
        wantVideoSwapRef.current.add(currentTrack.id);
        if (!isPlayingRef.current && activeVideoIdRef.current) {
          play();
        }
        void fetchOfficialPair(currentTrack, true);
      }
    }
    window.setTimeout(() => requestHighQuality(), 250);
  }, [
    currentTrack,
    fetchOfficialPair,
    getExactCurrentTime,
    loadTrack,
    pairCache,
    play,
    requestHighQuality,
    setStageOpenAndRemember,
  ]);

  const handleFullscreenFormatChange = useCallback(
    (mode: FullscreenFormatMode) => {
      setFullscreenFormat(mode);
      if (mode === 'music-video' || mode === 'lyrics-video') {
        handleSetBackdropMode('video');
      } else {
        handleSetBackdropMode('artwork');
      }
    },
    [handleSetBackdropMode],
  );

  const handleSelectVersion = useCallback(
    (youtubeId: string, isVideo: boolean) => {
      if (!currentTrack) return;
      const ts = getExactCurrentTime();
      loadTrack(youtubeId, true, ts);
      if (isVideo) setBackdropMode('video');
      if (trackMap.has(currentTrack.id)) {
        patchTrack(
          currentTrack.id,
          isVideo ? { musicVideoYoutubeId: youtubeId } : { audioYoutubeId: youtubeId },
        );
      }
    },
    [currentTrack, getExactCurrentTime, loadTrack, patchTrack, trackMap],
  );

  const handleTryAlternate = useCallback(() => {
    const alts = currentPair?.alternates ?? [];
    const nextAlt = alts.find((a) => a.youtubeId !== activeVideoId);
    if (nextAlt) {
      handleSelectVersion(nextAlt.youtubeId, nextAlt.mediaType === 'video');
      pushToast(`Switched to "${nextAlt.originalTitle || nextAlt.title}"`);
    }
  }, [activeVideoId, currentPair?.alternates, handleSelectVersion, pushToast]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (formatsPopoverOpen || playlistModalOpen || playlistPickerTrack || backupOpen) {
          setFormatsPopoverOpen(false);
          setPlaylistModalOpen(false);
          setPlaylistPickerTrack(null);
          setBackupOpen(false);
        } else if (fullscreenOpen) {
          setFullscreenOpen(false);
        } else if (stageOpen) {
          setStageOpenAndRemember(false);
        }
        return;
      }
      if (isTyping) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMute();
      } else if (e.key === 'n' || e.key === 'N') {
        handlePlayNext(true);
      } else if (e.key === 'p' || e.key === 'P') {
        handlePlayPrev();
      } else if (e.key === 'l' || e.key === 'L') {
        openRightTab('lyrics');
      } else if (e.key === 'q' || e.key === 'Q') {
        openRightTab('queue');
      } else if (e.key === 'ArrowRight' && currentTrack && !currentTrack.isLive) {
        e.preventDefault();
        seekTo(currentTime + 5);
      } else if (e.key === 'ArrowLeft' && currentTrack && !currentTrack.isLive) {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(data.volume + 5);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(data.volume - 5);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    backupOpen,
    currentTime,
    currentTrack,
    data.volume,
    formatsPopoverOpen,
    handlePlayNext,
    handlePlayPrev,
    handleTogglePlay,
    openRightTab,
    playlistModalOpen,
    playlistPickerTrack,
    seekTo,
    setStageOpenAndRemember,
    setVolume,
    stageOpen,
    toggleMute,
  ]);

  const handleAddToQueue = useCallback(
    (track: Track) => {
      setQueueItems((prev) => [
        ...prev,
        { key: `add_${track.id}_${createId('q')}`, track, reason: 'Added by you' },
      ]);
      pushToast(`Added "${track.title}" to queue`);
    },
    [pushToast],
  );

  const handleMoveQueueItem = useCallback((index: number, dir: 'up' | 'down') => {
    setQueueItems((prev) => {
      const target = dir === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  }, []);

  const handleToggleLikeWithToast = useCallback(
    (trackId: string) => {
      const wasLiked = likedSet.has(trackId);
      toggleLike(trackId);
      pushToast(wasLiked ? 'Removed from Liked Songs' : 'Saved to Liked Songs', 'success');
    },
    [likedSet, pushToast, toggleLike],
  );

  const handleToggleSaveAlbumWithToast = useCallback(
    (album: SearchAlbumResult) => {
      const saved = toggleSaveAlbum(album);
      pushToast(
        saved ? `Saved "${album.title}" to Saved Albums` : `Removed "${album.title}" from Saved Albums`,
        'success',
      );
    },
    [pushToast, toggleSaveAlbum],
  );

  const resolveAndPlayExternalTrack = useCallback(
    async (
      key: string,
      meta: {
        title: string;
        artist: string;
        album?: string;
        genre?: string;
        artworkUrl?: string;
        durationSeconds?: number;
        youtubeId?: string;
        source?: string;
      },
      preferVideo: boolean,
      saveToLibrary = false,
    ) => {
      if (!saveToLibrary && meta.youtubeId) {
        const directId = meta.youtubeId;
        const playTrackObj: Track = {
          id: `ext_${directId}`,
          youtubeId: directId,
          audioYoutubeId: directId,
          musicVideoYoutubeId: preferVideo ? directId : undefined,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          genre: meta.genre,
          channelName: meta.source || meta.artist,
          durationSeconds: meta.durationSeconds || 0,
          thumbnailUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          artworkUrl: meta.artworkUrl || `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          mediaType: preferVideo ? 'video' : 'audio',
          source: meta.source || 'discovery',
          addedAt: Date.now(),
        };
        if (preferVideo) setBackdropMode('video');
        startTrack(playTrackObj, undefined, null, false);
        return;
      }

      const reqSeq = ++playRequestSeqRef.current;
      setResolvingExternalKey(key);
      try {
        const durParam =
          meta.durationSeconds && meta.durationSeconds > 20
            ? `&duration=${Math.round(meta.durationSeconds)}`
            : '';
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(meta.artist)}&title=${encodeURIComponent(meta.title)}${durParam}`,
        );
        if (playRequestSeqRef.current !== reqSeq) return;
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        if (playRequestSeqRef.current !== reqSeq) return;
        const audioId = pair?.audio?.youtubeId || meta.youtubeId;
        const videoId = pair?.video?.youtubeId || null;
        const primaryId =
          backdropModeRef.current === 'video' || preferVideo
            ? videoId || audioId || meta.youtubeId
            : audioId || videoId || meta.youtubeId;

        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${meta.title}"`, 'error');
          return;
        }

        const trackInput: Omit<Track, 'id' | 'addedAt'> = {
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          genre: meta.genre,
          channelName:
            meta.source || pair?.video?.channelName || pair?.audio?.channelName || meta.artist,
          durationSeconds:
            meta.durationSeconds ||
            pair?.video?.durationSeconds ||
            pair?.audio?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl:
            meta.artworkUrl ||
            pair?.audio?.artworkUrl ||
            `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: meta.source || 'discovery',
        };

        if (saveToLibrary) {
          const { track, isDuplicate } = addTrack(trackInput);
          if (pair) setPairCache((prev) => ({ ...prev, [track.id]: pair }));
          pushToast(
            isDuplicate
              ? `"${track.title}" is already in your library`
              : `Saved "${track.title}" to library`,
            'success',
          );
        } else {
          const playTrackObj: Track = {
            ...trackInput,
            id: `ext_${primaryId}`,
            addedAt: Date.now(),
          };
          if (pair) setPairCache((prev) => ({ ...prev, [playTrackObj.id]: pair }));
          if (preferVideo) setBackdropMode('video');
          startTrack(playTrackObj, undefined, null, false);
        }
      } catch {
        pushToast('Unable to reach YouTube right now. Please try again.', 'error');
      } finally {
        setResolvingExternalKey(null);
      }
    },
    [addTrack, pushToast, startTrack],
  );

  const handlePlayChartTrack = useCallback(
    async (item: ChartTrackItem, chart: ChartDetail | null, mode: 'music' | 'video') => {
      // Explicit music video mode switches backdrop and launches Stage
      if (mode === 'video') {
        setBackdropMode('video');
      }

      if (!chart || chart.tracks.length === 0) {
        void resolveAndPlayExternalTrack(
          item.id,
          {
            title: item.title,
            artist: item.artist,
            album: item.album,
            genre: item.genre,
            artworkUrl: item.artworkUrl,
            durationSeconds: item.durationSeconds,
            youtubeId: item.youtubeId,
            source: chart?.source || 'Discovery',
          },
          mode === 'video',
          false,
        );
        return;
      }

      // Preserve the ENTIRE chart playlist in strict order so Skip stays inside the chart
      const reqSeq = ++playRequestSeqRef.current;
      setResolvingExternalKey(item.id);
      try {
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}`,
        );
        if (playRequestSeqRef.current !== reqSeq) return;
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        if (playRequestSeqRef.current !== reqSeq) return;

        const audioId = pair?.audio?.youtubeId || item.youtubeId;
        const videoId = pair?.video?.youtubeId || undefined;
        const primaryId =
          mode === 'video' ? videoId || audioId : audioId || videoId;

        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${item.title}"`, 'error');
          return;
        }

        const resolved: Track = {
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId,
          title: item.title,
          artist: item.artist,
          album: item.album,
          genre: item.genre,
          channelName: chart.source || pair?.audio?.channelName || item.artist,
          durationSeconds:
            item.durationSeconds ||
            pair?.audio?.durationSeconds ||
            pair?.video?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: chart.source || 'Discovery',
          addedAt: Date.now(),
        };
        if (pair) setPairCache((prev) => ({ ...prev, [resolved.id]: pair }));

        const fullChartTracks: Track[] = chart.tracks.map((ct) =>
          ct.id === item.id
            ? resolved
            : {
                id: `charttrack:${chart.id}:${ct.id}`,
                youtubeId: ct.youtubeId || '',
                audioYoutubeId: ct.youtubeId || undefined,
                title: ct.title,
                artist: ct.artist,
                album: ct.album,
                genre: ct.genre,
                durationSeconds: ct.durationSeconds || 0,
                thumbnailUrl: ct.artworkUrl || '',
                artworkUrl: ct.artworkUrl,
                source: chart.source || 'Discovery',
                addedAt: Date.now(),
              },
        );
        startTrack(resolved, fullChartTracks, `chart:${chart.id}`, mode === 'video');
      } catch {
        if (playRequestSeqRef.current === reqSeq) {
          pushToast('Unable to reach YouTube right now. Please try again.', 'error');
        }
      } finally {
        if (playRequestSeqRef.current === reqSeq) {
          setResolvingExternalKey(null);
        }
      }
    },
    [pushToast, resolveAndPlayExternalTrack, startTrack],
  );

  const handleSaveChartTrack = useCallback(
    (item: ChartTrackItem, chart: ChartDetail) => {
      void resolveAndPlayExternalTrack(
        item.id,
        {
          title: item.title,
          artist: item.artist,
          album: item.album,
          genre: item.genre,
          artworkUrl: item.artworkUrl,
          durationSeconds: item.durationSeconds,
          youtubeId: item.youtubeId,
          source: chart.source,
        },
        false,
        true,
      );
    },
    [resolveAndPlayExternalTrack],
  );

  const handleSaveEntireChart = useCallback(
    async (chart: ChartDetail) => {
      const slice = chart.tracks.slice(0, 12);
      const resolvedTracks: Array<Omit<Track, 'id' | 'addedAt'>> = [];

      for (const item of slice) {
        try {
          let ytId = item.youtubeId;
          let dur = item.durationSeconds || 0;
          let videoId = item.youtubeId;
          if (!ytId) {
            const res = await fetch(
              `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}`,
            );
            if (res.ok) {
              const pair = (await res.json()) as PairedYouTubeResult;
              ytId = pair.audio?.youtubeId || pair.video?.youtubeId;
              videoId = pair.video?.youtubeId || undefined;
              dur = pair.audio?.durationSeconds || pair.video?.durationSeconds || 0;
            }
          }
          if (!ytId) continue;
          resolvedTracks.push({
            youtubeId: ytId,
            audioYoutubeId: ytId,
            musicVideoYoutubeId: videoId,
            title: item.title,
            artist: item.artist,
            album: item.album,
            genre: item.genre,
            durationSeconds: dur,
            thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
            mediaType: videoId ? 'video' : 'audio',
            source: chart.source,
          });
        } catch {
          // skip individual track failure
        }
      }

      if (resolvedTracks.length === 0) {
        pushToast('Could not resolve playable tracks from this chart.', 'error');
        return;
      }

      const { trackIds } = addTracksBatch(resolvedTracks);
      const pl = createPlaylist(
        `${chart.title} (${chart.updatedDate})`,
        `Saved from ${chart.source}. ${chart.subtitle}`,
        chart.accentColor,
        trackIds,
      );
      navigate({ type: 'playlist', playlistId: pl.id });
      pushToast(`Saved "${pl.name}" with ${trackIds.length} tracks`, 'success');
    },
    [addTracksBatch, createPlaylist, navigate, pushToast],
  );

  const handleQuickImportPlay = useCallback(
    async (url: string): Promise<string | null> => {
      try {
        const res = await fetch('/api/youtube/resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        const payload = (await res.json()) as ResolvedYouTubeTrack & { error?: string };
        if (!res.ok) return payload.error || 'Could not import that YouTube link.';

        const { track, isDuplicate } = addTrack({
          youtubeId: payload.youtubeId,
          audioYoutubeId: payload.mediaType === 'audio' ? payload.youtubeId : undefined,
          musicVideoYoutubeId: payload.mediaType === 'video' ? payload.youtubeId : undefined,
          title: payload.title,
          artist: payload.artist,
          channelName: payload.channelName,
          durationSeconds: payload.durationSeconds,
          thumbnailUrl: payload.thumbnailUrl,
          mediaType: payload.mediaType,
          isLive: payload.isLive,
          source: 'youtube',
        });
        startTrack(track, undefined, null, true);
        pushToast(isDuplicate ? `Playing "${track.title}"` : `Imported "${track.title}"`, 'success');
        return null;
      } catch {
        return 'Unable to reach the server right now. Please try again.';
      }
    },
    [addTrack, pushToast, startTrack],
  );

  const handleImportSingle = useCallback(
    (
      input: Omit<Track, 'id' | 'addedAt'>,
      targetPlaylistId: string | undefined,
      playImmediately: boolean,
    ) => {
      const { track, isDuplicate } = addTrack(input, targetPlaylistId);
      if (playImmediately) {
        startTrack(track, undefined, targetPlaylistId ?? null, true);
      }
      const plName = targetPlaylistId
        ? data.playlists.find((p) => p.id === targetPlaylistId)?.name
        : undefined;
      pushToast(
        isDuplicate
          ? plName
            ? `Added existing track to ${plName}`
            : `"${track.title}" is already in your library`
          : plName
            ? `Imported "${track.title}" to ${plName}`
            : `Imported "${track.title}"`,
        'success',
      );
    },
    [addTrack, data.playlists, pushToast, startTrack],
  );

  const handleImportBatch = useCallback(
    (
      inputs: Array<Omit<Track, 'id' | 'addedAt'>>,
      options: { targetPlaylistId?: string; createPlaylistName?: string; description?: string },
    ) => {
      const { addedCount, skippedCount, trackIds } = addTracksBatch(
        inputs,
        options.targetPlaylistId,
      );

      if (options.createPlaylistName) {
        const pl = createPlaylist(
          options.createPlaylistName,
          options.description ?? '',
          undefined,
          trackIds,
        );
        navigate({ type: 'playlist', playlistId: pl.id });
        pushToast(`Created "${pl.name}" with ${trackIds.length} tracks`, 'success');
      } else if (options.targetPlaylistId) {
        navigate({ type: 'playlist', playlistId: options.targetPlaylistId });
        pushToast(
          `Imported ${addedCount} new ${addedCount === 1 ? 'track' : 'tracks'}${
            skippedCount > 0 ? ` (${skippedCount} already saved)` : ''
          }`,
          'success',
        );
      } else {
        navigate({ type: 'library' });
        pushToast(`Imported ${addedCount} new tracks to your library`, 'success');
      }
    },
    [addTracksBatch, createPlaylist, navigate, pushToast],
  );

  const handlePlaySearchResult = useCallback(
    (item: YouTubeSearchResult, mode: 'music' | 'video') => {
      const { track } = addTrack({
        youtubeId: item.youtubeId,
        audioYoutubeId: mode === 'music' ? item.youtubeId : undefined,
        musicVideoYoutubeId: mode === 'video' ? item.youtubeId : undefined,
        title: item.title,
        artist: item.artist,
        album: item.album,
        genre: item.genre,
        channelName: item.channelName,
        durationSeconds: item.durationSeconds,
        thumbnailUrl: item.thumbnailUrl,
        artworkUrl: item.artworkUrl || item.thumbnailUrl,
        mediaType: mode === 'video' ? 'video' : 'audio',
        isLive: item.isLive,
        source: 'youtube',
      });
      if (mode === 'video') setBackdropMode('video');
      startTrack(track, undefined, null, true);
    },
    [addTrack, startTrack],
  );

  const handleSaveSearchResult = useCallback(
    (item: YouTubeSearchResult) => {
      const { track, isDuplicate } = addTrack({
        youtubeId: item.youtubeId,
        audioYoutubeId: item.mediaType === 'audio' ? item.youtubeId : undefined,
        musicVideoYoutubeId: item.mediaType === 'video' ? item.youtubeId : undefined,
        title: item.title,
        artist: item.artist,
        album: item.album,
        genre: item.genre,
        channelName: item.channelName,
        durationSeconds: item.durationSeconds,
        thumbnailUrl: item.thumbnailUrl,
        artworkUrl: item.artworkUrl || item.thumbnailUrl,
        mediaType: item.mediaType,
        isLive: item.isLive,
        source: 'youtube',
      });
      pushToast(
        isDuplicate ? `"${track.title}" is already saved` : `Saved "${track.title}" to library`,
        'success',
      );
    },
    [addTrack, pushToast],
  );

  const handleAddSearchResultToPlaylist = useCallback(
    (item: YouTubeSearchResult) => {
      const { track } = addTrack({
        youtubeId: item.youtubeId,
        title: item.title,
        artist: item.artist,
        album: item.album,
        genre: item.genre,
        channelName: item.channelName,
        durationSeconds: item.durationSeconds,
        thumbnailUrl: item.thumbnailUrl,
        artworkUrl: item.artworkUrl || item.thumbnailUrl,
        mediaType: item.mediaType,
        isLive: item.isLive,
        source: 'youtube',
      });
      setPlaylistPickerTrack(track);
    },
    [addTrack],
  );

  const handlePlayAllShuffled = useCallback(
    (list: Track[], contextPlaylistId: string | null) => {
      if (list.length === 0) return;
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      if (!data.shuffle) toggleShuffle();
      startTrack(copy[0], copy, contextPlaylistId, false);
    },
    [data.shuffle, startTrack, toggleShuffle],
  );

  const handleTopSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = topSearch.trim();
    if (!q) return;
    setSearchFocused(false);
    navigate({ type: 'search', query: q });
  };

  const historyEntryToTrack = useCallback((entry: ListeningHistoryEntry): Track => ({
    id: entry.trackId || `ext_${entry.youtubeId}`,
    youtubeId: entry.audioYoutubeId || entry.youtubeId,
    audioYoutubeId: entry.audioYoutubeId || entry.youtubeId,
    musicVideoYoutubeId: entry.musicVideoYoutubeId,
    title: entry.title,
    artist: entry.artist,
    album: entry.album,
    genre: entry.genre,
    channelName: entry.artist,
    durationSeconds: entry.durationSeconds,
    thumbnailUrl: entry.thumbnailUrl,
    artworkUrl: entry.artworkUrl || entry.thumbnailUrl,
    mediaType: entry.musicVideoYoutubeId ? 'video' : 'audio',
    source: 'history',
    addedAt: entry.playedAt,
  }), []);

  const handlePlayHistoryEntry = useCallback(
    (entry: ListeningHistoryEntry, listContext: ListeningHistoryEntry[]) => {
      const target = historyEntryToTrack(entry);
      const tracks = listContext.map(historyEntryToTrack);
      startTrack(target, tracks, '__history__', false);
    },
    [historyEntryToTrack, startTrack],
  );

  const handlePlayHistoryAll = useCallback(
    (listContext: ListeningHistoryEntry[]) => {
      if (listContext.length === 0) return;
      const tracks = listContext.map(historyEntryToTrack);
      startTrack(tracks[0], tracks, '__history__', false);
    },
    [historyEntryToTrack, startTrack],
  );

  const handleOpenAlbum = useCallback(
    (album: SearchAlbumResult) => {
      navigate({ type: 'album', collectionId: album.collectionId, fallback: album });
    },
    [navigate],
  );

  const handleOpenArtist = useCallback(
    (artist: ArtistSearchResult) => {
      navigate({
        type: 'artist',
        artistId: artist.deezerId,
        name: artist.name,
        fallback: artist,
      });
    },
    [navigate],
  );

  // Explicit individual song click from Search or Artist page -> opens Stage
  const handlePlaySearchSong = useCallback(
    async (song: ArtistSongItem) => {
      const reqSeq = ++playRequestSeqRef.current;
      setResolvingExternalKey(song.id);
      try {
        const durParam =
          song.durationSeconds > 20 ? `&duration=${Math.round(song.durationSeconds)}` : '';
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(song.artist)}&title=${encodeURIComponent(song.title)}${durParam}`,
        );
        if (playRequestSeqRef.current !== reqSeq) return;
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        if (playRequestSeqRef.current !== reqSeq) return;
        const audioId = pair?.audio?.youtubeId;
        const videoId = pair?.video?.youtubeId;
        const primaryId =
          backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;

        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${song.title}"`, 'error');
          return;
        }

        const resolved: Track = {
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          title: song.title,
          artist: song.artist,
          album: song.album,
          genre: song.genre,
          channelName: pair?.video?.channelName || pair?.audio?.channelName || song.artist,
          durationSeconds:
            song.durationSeconds ||
            pair?.video?.durationSeconds ||
            pair?.audio?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: song.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: 'search',
          addedAt: Date.now(),
        };
        if (pair) setPairCache((prev) => ({ ...prev, [resolved.id]: pair }));
        startTrack(resolved, undefined, null, false);
      } catch {
        pushToast('Unable to play this song right now. Please try again.', 'error');
      } finally {
        setResolvingExternalKey(null);
      }
    },
    [pushToast, startTrack],
  );

  const handlePlayRecommendedSong = useCallback(
    async (item: SeedRecommendationItem, all: SeedRecommendationItem[], contextId = 'finder:mix') => {
      const reqSeq = ++playRequestSeqRef.current;
      setResolvingExternalKey(item.id);
      try {
        const durParam =
          item.durationSeconds > 20 ? `&duration=${Math.round(item.durationSeconds)}` : '';
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}${durParam}`,
        );
        if (playRequestSeqRef.current !== reqSeq) return;
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        if (playRequestSeqRef.current !== reqSeq) return;
        const audioId = pair?.audio?.youtubeId;
        const videoId = pair?.video?.youtubeId;
        const primaryId =
          backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;
        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${item.title}"`, 'error');
          return;
        }
        const resolved: Track = {
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          title: item.title,
          artist: item.artist,
          album: item.album,
          genre: item.genre,
          channelName: pair?.audio?.channelName || pair?.video?.channelName || item.artist,
          durationSeconds:
            item.durationSeconds ||
            pair?.audio?.durationSeconds ||
            pair?.video?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: 'finder',
          addedAt: Date.now(),
        };
        if (pair) setPairCache((prev) => ({ ...prev, [resolved.id]: pair }));
        const fullMixTracks: Track[] = all.map((ns) =>
          ns.id === item.id
            ? resolved
            : {
                id: `mixtrack:${ns.id}`,
                youtubeId: '',
                title: ns.title,
                artist: ns.artist,
                album: ns.album,
                genre: ns.genre,
                durationSeconds: ns.durationSeconds || 0,
                thumbnailUrl: ns.artworkUrl || '',
                artworkUrl: ns.artworkUrl,
                source: 'finder',
                addedAt: Date.now(),
              },
        );
        startTrack(resolved, fullMixTracks, contextId, false);
      } catch {
        if (playRequestSeqRef.current === reqSeq) {
          pushToast('Unable to play this recommendation right now.', 'error');
        }
      } finally {
        if (playRequestSeqRef.current === reqSeq) {
          setResolvingExternalKey(null);
        }
      }
    },
    [pushToast, startTrack],
  );

  const handleQueueRecommendedSong = useCallback(
    async (item: SeedRecommendationItem) => {
      try {
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}`,
        );
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        const pid = pair?.audio?.youtubeId || pair?.video?.youtubeId;
        if (!pid) {
          pushToast(`Could not queue "${item.title}"`, 'error');
          return;
        }
        const t: Track = {
          id: `ext_${pid}`,
          youtubeId: pair?.audio?.youtubeId || pid,
          audioYoutubeId: pair?.audio?.youtubeId || pid,
          musicVideoYoutubeId: pair?.video?.youtubeId || undefined,
          title: item.title,
          artist: item.artist,
          album: item.album,
          genre: item.genre,
          durationSeconds: item.durationSeconds || pair?.audio?.durationSeconds || 0,
          thumbnailUrl: `https://i.ytimg.com/vi/${pid}/hqdefault.jpg`,
          artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${pid}/hqdefault.jpg`,
          mediaType: pair?.video ? 'video' : 'audio',
          source: 'finder',
          addedAt: Date.now(),
        };
        if (pair) setPairCache((prev) => ({ ...prev, [t.id]: pair }));
        handleAddToQueue(t);
      } catch {
        pushToast(`Could not queue "${item.title}"`, 'error');
      }
    },
    [handleAddToQueue, pushToast],
  );

  const handleSaveFinderPlaylist = useCallback(
    async (
      title: string,
      items: SeedRecommendationItem[],
      onProgress: (done: number, total: number) => void,
    ) => {
      const resolvedTracks: Array<Omit<Track, 'id' | 'addedAt'>> = [];
      const batchSize = 3;
      for (let i = 0; i < items.length; i += batchSize) {
        const batch = items.slice(i, i + batchSize);
        const settled = await Promise.allSettled(
          batch.map(async (item) => {
            const r = await fetch(
              `/api/youtube/pair?artist=${encodeURIComponent(item.artist)}&title=${encodeURIComponent(item.title)}`,
            );
            if (!r.ok) return null;
            const pair = (await r.json()) as PairedYouTubeResult;
            const pid = pair.audio?.youtubeId || pair.video?.youtubeId;
            if (!pid) return null;
            return {
              youtubeId: pair.audio?.youtubeId || pid,
              audioYoutubeId: pair.audio?.youtubeId || pid,
              musicVideoYoutubeId: pair.video?.youtubeId || undefined,
              title: item.title,
              artist: item.artist,
              album: item.album,
              genre: item.genre,
              channelName: pair.audio?.channelName || pair.video?.channelName || item.artist,
              durationSeconds:
                item.durationSeconds ||
                pair.audio?.durationSeconds ||
                pair.video?.durationSeconds ||
                0,
              thumbnailUrl: `https://i.ytimg.com/vi/${pid}/hqdefault.jpg`,
              artworkUrl: item.artworkUrl || `https://i.ytimg.com/vi/${pid}/hqdefault.jpg`,
              mediaType: pair.video ? ('video' as const) : ('audio' as const),
              source: 'finder',
            } satisfies Omit<Track, 'id' | 'addedAt'>;
          }),
        );
        for (const s of settled) {
          if (s.status === 'fulfilled' && s.value) resolvedTracks.push(s.value);
        }
        onProgress(Math.min(items.length, i + batch.length), items.length);
      }

      if (resolvedTracks.length === 0) {
        pushToast('Could not match playable streams for that mix.', 'error');
        return;
      }

      handleImportBatch(resolvedTracks, {
        createPlaylistName: title,
        description: 'Generated with SWINESONG Playlist Finder',
      });
    },
    [handleImportBatch, pushToast],
  );

  // Artist / Genre ordered playback -> stays inside browsing view with strict context skipping
  const handlePlayArtistTopSongs = useCallback(
    async (songs: ArtistSongItem[], shuffled: boolean, contextIdOverride?: string) => {
      if (songs.length === 0) return;
      const ordered = [...songs];
      if (shuffled) {
        for (let i = ordered.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
        }
      }
      const first = ordered[0];
      setResolvingExternalKey(first.id);
      try {
        const res = await fetch(
          `/api/youtube/pair?artist=${encodeURIComponent(first.artist)}&title=${encodeURIComponent(first.title)}`,
        );
        const pair = res.ok ? ((await res.json()) as PairedYouTubeResult) : null;
        const audioId = pair?.audio?.youtubeId;
        const videoId = pair?.video?.youtubeId;
        const primaryId =
          backdropModeRef.current === 'video' ? videoId || audioId : audioId || videoId;
        if (!primaryId) {
          pushToast(`Could not find a playable stream for "${first.title}"`, 'error');
          return;
        }
        const resolvedFirst: Track = {
          id: `ext_${primaryId}`,
          youtubeId: audioId || primaryId,
          audioYoutubeId: audioId || primaryId,
          musicVideoYoutubeId: videoId || undefined,
          title: first.title,
          artist: first.artist,
          album: first.album,
          genre: first.genre,
          channelName: pair?.video?.channelName || pair?.audio?.channelName || first.artist,
          durationSeconds:
            first.durationSeconds ||
            pair?.video?.durationSeconds ||
            pair?.audio?.durationSeconds ||
            0,
          thumbnailUrl: `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          artworkUrl: first.artworkUrl || `https://i.ytimg.com/vi/${primaryId}/hqdefault.jpg`,
          mediaType: videoId ? 'video' : 'audio',
          source: 'artist',
          addedAt: Date.now(),
        };
        if (pair) setPairCache((prev) => ({ ...prev, [resolvedFirst.id]: pair }));
        const placeholders: Track[] = ordered.map((s, idx) =>
          idx === 0
            ? resolvedFirst
            : {
                id: `arttrack:${s.id}`,
                youtubeId: '',
                title: s.title,
                artist: s.artist,
                album: s.album,
                genre: s.genre,
                durationSeconds: s.durationSeconds,
                thumbnailUrl: s.artworkUrl || '',
                artworkUrl: s.artworkUrl,
                source: 'artist',
                addedAt: Date.now(),
              },
        );
        startTrack(
          resolvedFirst,
          placeholders,
          contextIdOverride || `artist:${first.artist}`,
          false,
        );
      } catch {
        pushToast('Unable to start artist radio right now.', 'error');
      } finally {
        setResolvingExternalKey(null);
      }
    },
    [pushToast, startTrack],
  );

  const activePlaylist =
    route.type === 'playlist' ? data.playlists.find((p) => p.id === route.playlistId) : undefined;

  const activePlaylistName = currentPlaylistContextId
    ? currentPlaylistContextId === '__liked__'
      ? 'Liked Songs'
      : currentPlaylistContextId === '__library__'
        ? 'All Tracks'
        : currentPlaylistContextId.startsWith('album:')
          ? currentTrack?.album || 'Album'
          : currentPlaylistContextId.startsWith('chart:')
            ? charts.find((c) => `chart:${c.id}` === currentPlaylistContextId)?.title || 'Chart'
            : currentPlaylistContextId.startsWith('finder:')
              ? 'Generated Mix'
              : currentPlaylistContextId.startsWith('genre:')
                ? 'Genre Collection'
                : currentPlaylistContextId.startsWith('artist:')
                  ? currentPlaylistContextId.slice('artist:'.length) || 'Artist'
                  : data.playlists.find((p) => p.id === currentPlaylistContextId)?.name
    : undefined;

  const activePlaylistTracks = useMemo(() => {
    if (route.type === 'liked') {
      return data.likedTrackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    }
    if (route.type === 'playlist' && activePlaylist) {
      return activePlaylist.trackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t));
    }
    return [];
  }, [activePlaylist, data.likedTrackIds, route.type, trackMap]);

  const recentTracks = useMemo(
    () =>
      data.recentlyPlayedIds
        .map((id) => trackMap.get(id))
        .filter((t): t is Track => Boolean(t)),
    [data.recentlyPlayedIds, trackMap],
  );

  const showStageVideo = Boolean(
    stageOpen && backdropMode === 'video' && (activeVideoId || currentTrack?.youtubeId),
  );

  return (
    <div className="relative isolate flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#1A110E] text-white md:h-screen">
      {/* LAYER 0: Persistent full-viewport chromeless YouTube iframe.
          Always stays mounted & full-viewport so playback never throttles or duplicates,
          but visually hidden outside Stage mode so video never bleeds behind browse views. */}
      <div
        ref={hostRef}
        aria-hidden="true"
        className={`yt-cover-stage -z-20 transition-opacity duration-300 ${
          showStageVideo ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Opaque base shield outside Stage so hidden YouTube layer never bleeds through */}
      {!stageOpen && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-[15] bg-[#1A110E]" />
      )}

      {/* LAYER 1: Pure solid obsidian black canvas */}
      <div
        aria-hidden="true"
        className={`soundline-canvas-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#1A110E] transition-opacity duration-500 ${
          showStageVideo ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* LAYER 2: Light neutral black edge scrim when Stage is visible (keeps video center vivid) */}
      {stageOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-[5] bg-gradient-to-t from-[#1A110E]/75 via-transparent to-[#1A110E]/45"
        />
      )}

      {/* LAYER 3: Desktop Top Bar with clickable upper-left brand icon -> Home + Search directly above content */}
      <header
        className={`relative z-30 flex h-13 shrink-0 items-center justify-between gap-2 border-b px-2.5 transition-colors md:h-14 md:gap-3 md:px-4 ${
          stageOpen
            ? 'border-white/[0.08] bg-[#221612]/74 backdrop-blur-xl'
            : 'glass-header'
        }`}
      >
        {/* Left: Sidebar toggle + clickable CANTO logo + history arrows */}
        <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
          <button
            type="button"
            onClick={() => setLeftSidebarOpen((v) => !v)}
            aria-label={leftSidebarOpen ? 'Minimize left sidebar' : 'Expand left sidebar'}
            title={leftSidebarOpen ? 'Minimize sidebar' : 'Expand sidebar'}
            className={`hidden h-8 w-8 items-center justify-center rounded-lg transition-colors md:flex ${
              leftSidebarOpen
                ? 'soundline-transport-btn-active'
                : 'text-[#C8AEB2] hover:bg-[#F28FB0]/12 hover:text-[#FBF0F2]'
            }`}
          >
            <PanelLeft size={16} />
          </button>

          <button
            type="button"
            onClick={() => navigate({ type: 'home' })}
            aria-label="SWINESONG Home"
            title="SWINESONG Home"
            className="flex shrink-0 items-center rounded-lg px-1 py-0.5 text-left transition-opacity hover:opacity-90"
          >
            <CantoLogo iconBoxSize={30} />
          </button>

          <div className="ml-1 hidden items-center gap-1 md:flex">
            <button
              type="button"
              disabled={!canGoBack}
              onClick={() => {
                setStageOpenAndRemember(false);
                setNavState((s) => ({ ...s, idx: Math.max(0, s.idx - 1) }));
              }}
              aria-label="Go back"
              className="soundline-transport-btn flex h-7 w-7 items-center justify-center rounded-full text-[#B3BCCF] disabled:opacity-30"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              disabled={!canGoForward}
              onClick={() => {
                setStageOpenAndRemember(false);
                setNavState((s) => ({ ...s, idx: Math.min(s.history.length - 1, s.idx + 1) }));
              }}
              aria-label="Go forward"
              className="soundline-transport-btn flex h-7 w-7 items-center justify-center rounded-full text-[#B3BCCF] disabled:opacity-30"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        {/* Center: Primary Search bar directly above main content + live autocomplete dropdown */}
        <form ref={searchBoxRef} onSubmit={handleTopSearchSubmit} className="relative mx-1 flex-1 max-w-xl md:mx-2">
          <Search
            size={15}
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[#AB8E93]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={topSearch}
            onFocus={() => setSearchFocused(true)}
            onChange={(e) => {
              setTopSearch(e.target.value);
              setSearchFocused(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setSearchFocused(false);
            }}
            placeholder="Search songs, albums, or artists..."
            aria-label="Search music"
            className="h-9 w-full rounded-md border border-white/[0.12] bg-black/60 pr-9 pl-10 text-xs text-white placeholder-zinc-500 transition-colors focus:border-[#F28FB0] focus:bg-black/80 focus:outline-none sm:text-[13px]"
          />
          {topSearch && (
            <button
              type="button"
              onClick={() => {
                setTopSearch('');
                setSearchSuggestions({ songs: [], artists: [], albums: [], loading: false });
              }}
              aria-label="Clear search query"
              className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#C2A6AB] hover:bg-white/[0.08] hover:text-[#F4F6FB]"
            >
              <X size={13} />
            </button>
          )}

          {searchFocused &&
            topSearch.trim().length >= 2 &&
            (searchSuggestions.loading ||
              searchSuggestions.songs.length > 0 ||
              searchSuggestions.artists.length > 0 ||
              searchSuggestions.albums.length > 0) && (
              <div className="glass-drawer absolute top-11 right-0 left-0 z-50 max-h-[68vh] overflow-y-auto rounded-xl border border-white/[0.14] p-2 shadow-2xl">
                {searchSuggestions.songs.map((song) => (
                  <button
                    key={`sug-song-${song.id}`}
                    type="button"
                    onClick={() => {
                      setSearchFocused(false);
                      void handlePlaySearchSong(song);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08]"
                  >
                    <Music size={14} className="shrink-0 text-[#F28FB0]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">{song.title}</p>
                      <p className="truncate text-[11px] text-zinc-400">
                        Song · {song.artist}
                      </p>
                    </div>
                  </button>
                ))}
                {searchSuggestions.artists.map((artist) => (
                  <button
                    key={`sug-art-${artist.id}`}
                    type="button"
                    onClick={() => {
                      setSearchFocused(false);
                      handleOpenArtist(artist);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08]"
                  >
                    <Users size={14} className="shrink-0 text-[#FFA6C4]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">{artist.name}</p>
                      <p className="truncate text-[11px] text-zinc-400">Artist</p>
                    </div>
                  </button>
                ))}
                {searchSuggestions.albums.map((alb) => (
                  <button
                    key={`sug-alb-${alb.collectionId}`}
                    type="button"
                    onClick={() => {
                      setSearchFocused(false);
                      handleOpenAlbum(alb);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.08]"
                  >
                    <Disc3 size={14} className="shrink-0 text-zinc-300" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-white">{alb.title}</p>
                      <p className="truncate text-[11px] text-zinc-400">
                        Album · {alb.artist}
                      </p>
                    </div>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSearchFocused(false);
                    navigate({ type: 'search', query: topSearch.trim() });
                  }}
                  className="mt-1 flex w-full items-center justify-between rounded-lg border-t border-white/[0.08] px-2.5 py-2 text-xs font-medium text-[#F28FB0] hover:bg-white/[0.06]"
                >
                  <span>See all results for “{topSearch.trim()}”</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
        </form>

        {/* Right: Stage toggle + Settings + Right sidebar toggle + Pig Pirate Flag */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => (stageOpen ? setStageOpenAndRemember(false) : handleLaunchStage())}
            aria-label={stageOpen ? 'Exit Stage' : 'Open Stage'}
            title={stageOpen ? 'Back to browse' : 'Full-screen stage'}
            className={`hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all sm:inline-flex whitespace-nowrap ${
              stageOpen
                ? 'soundline-play-btn'
                : 'soundline-transport-btn text-[#F2DFE2] hover:text-[#FFA6C4]'
            }`}
          >
            <Maximize2 size={13} />
            <span>Stage</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Settings"
            title="Settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#C8AEB2] transition-colors hover:bg-[#F28FB0]/12 hover:text-[#FBF0F2]"
          >
            <Settings size={16} />
          </button>

          <button
            type="button"
            onClick={() => setRightSidebarOpen((v) => !v)}
            aria-label={rightSidebarOpen ? 'Hide right sidebar' : 'Show right sidebar'}
            title={rightSidebarOpen ? 'Hide panel' : 'Show Queue & Lyrics'}
            className={`hidden h-8 w-8 items-center justify-center rounded-lg transition-colors md:flex ${
              rightSidebarOpen
                ? 'soundline-transport-btn-active'
                : 'text-[#C8AEB2] hover:bg-[#F28FB0]/12 hover:text-[#FBF0F2]'
            }`}
          >
            <PanelRight size={16} />
          </button>

          <a
            href="https://en.wikipedia.org/wiki/Piracy"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Piracy on Wikipedia"
            title="Pig Pirate Flag — Piracy (Wikipedia)"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F28FB0]/20 bg-[#2A1A16]/75 transition-all hover:scale-105 hover:border-[#F28FB0]/55 hover:bg-[#3A221C]"
          >
            <PigPirateFlag size={22} />
          </a>
        </div>
      </header>

      {/* LAYER 4: Middle Desktop Shell — LeftSidebar | Main / Stage | RightSidebar */}
      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {!stageOpen && (
          <LeftSidebar
            open={leftSidebarOpen}
            route={route}
            onNavigate={navigate}
            onClose={() => setLeftSidebarOpen(false)}
          />
        )}

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {stageOpen ? (
            <Suspense fallback={<div className="h-full w-full bg-[#1A110E]/60" />}>
            <StageView
              track={currentTrack}
              isPlaying={isPlaying}
              isBuffering={isBuffering}
              isLiked={Boolean(currentTrack && likedSet.has(currentTrack.id))}
              currentTime={currentTime}
              duration={duration}
              usingVideoBackdrop={showStageVideo}
              backdropMode={backdropMode}
              matchReason={currentPair?.matchReason ?? null}
              loadingPair={loadingPair}
              playerError={playerError}
              hasAlternates={(currentPair?.alternates.length ?? 0) > 1}
              nextTrackPreview={
                queueItems[0] ? { track: queueItems[0].track, reason: queueItems[0].reason } : null
              }
              alternateVideos={currentPair?.alternates ?? []}
              lyricsOpen={rightSidebarOpen && rightSidebarTab === 'lyrics'}
              queueOpen={rightSidebarOpen && rightSidebarTab === 'queue'}
              onTogglePlay={handleTogglePlay}
              onSeek={seekTo}
              onToggleLike={() => currentTrack && handleToggleLikeWithToast(currentTrack.id)}
              onOpenAddToPlaylist={setPlaylistPickerTrack}
              onToggleLyrics={() => openRightTab('lyrics')}
              onToggleQueue={() => openRightTab('queue')}
              onOpenVersions={() => setFormatsPopoverOpen((v) => !v)}
              onOpenFullscreen={() => {
                setStageOpenAndRemember(false);
                setFullscreenOpen(true);
              }}
              onSkipNext={() => handlePlayNext(true)}
              onTryAlternate={handleTryAlternate}
              onMinimize={() => setStageOpenAndRemember(false)}
              onGoDiscover={() => navigate({ type: 'home' })}
              spectrumOpen={spectrumOpen}
              onToggleSpectrum={toggleSpectrum}
            />
            </Suspense>
          ) : (
            <div className="soundline-scroll flex-1 overflow-y-auto px-3.5 pt-3.5 pb-4 md:px-8 md:pt-5 md:pb-0">
              <div className="mx-auto max-w-[1320px]">
                <Suspense
                  fallback={
                    <div className="flex min-h-[260px] items-center justify-center">
                      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#F28FB0]/30 border-t-[#F28FB0]" />
                    </div>
                  }
                >
                {route.type === 'home' && (
                  <HomeAlbumsView
                    profile={data.recommendationProfile}
                    libraryTracks={data.tracks}
                    historyEntries={historyEntries}
                    onOpenAlbum={handleOpenAlbum}
                    onOpenGenre={(genreId) => navigate({ type: 'genre', genreId })}
                    onBrowseAllGenres={() => navigate({ type: 'genres' })}
                    onOpenHistory={() => navigate({ type: 'history' })}
                    onPlayHistoryEntry={handlePlayHistoryEntry}
                    onResetRecommendations={() => {
                      resetRecommendations();
                      pushToast(
                        'Recommendations reset. Your library and saved albums are untouched.',
                        'success',
                      );
                    }}
                  />
                )}

                {route.type === 'genres' && (
                  <GenresView
                    onOpenGenre={(genreId) => navigate({ type: 'genre', genreId })}
                    onSearchMood={(term) => {
                      setTopSearch(term);
                      navigate({ type: 'search', query: term });
                    }}
                    onOpenAlbum={(collectionId, fallbackTitle) =>
                      navigate({
                        type: 'album',
                        collectionId,
                        fallback: fallbackTitle
                          ? {
                              collectionId,
                              title: fallbackTitle,
                              artist: '',
                              artworkUrl: '',
                              releaseType: 'album',
                              trackCount: 0,
                              matchScore: 100,
                            }
                          : undefined,
                      })
                    }
                    onOpenArtist={(artistName, artistId) =>
                      navigate({ type: 'artist', name: artistName, artistId })
                    }
                    onPlaySong={(song, contextSongs, shuffled) => {
                      if (contextSongs && contextSongs.length > 0) {
                        const ordered = shuffled
                          ? [...contextSongs].sort(() => Math.random() - 0.5)
                          : [song, ...contextSongs.filter((s) => s.id !== song.id)];
                        void handlePlayArtistTopSongs(ordered, false, `genre:${song.genre || 'mix'}`);
                      } else {
                        void handlePlaySearchSong(song);
                      }
                    }}
                  />
                )}

                {route.type === 'genre' && (
                  <GenreCollectionView
                    genreId={route.genreId}
                    onBack={() => navigate({ type: 'genres' })}
                    onOpenGenre={(genreId) => navigate({ type: 'genre', genreId })}
                    onOpenAlbum={(collectionId, fallbackTitle) =>
                      navigate({
                        type: 'album',
                        collectionId,
                        fallback: fallbackTitle
                          ? {
                              collectionId,
                              title: fallbackTitle,
                              artist: '',
                              artworkUrl: '',
                              releaseType: 'album',
                              trackCount: 0,
                              matchScore: 100,
                            }
                          : undefined,
                      })
                    }
                    onOpenArtist={(artistName, artistId) =>
                      navigate({ type: 'artist', name: artistName, artistId })
                    }
                    onPlaySong={(song, contextSongs, shuffled) => {
                      if (contextSongs && contextSongs.length > 0) {
                        const ordered = shuffled
                          ? [...contextSongs].sort(() => Math.random() - 0.5)
                          : [
                              song,
                              ...contextSongs.filter((s) => s.id !== song.id),
                            ];
                        void handlePlayArtistTopSongs(ordered, false, `genre:${route.genreId}`);
                      } else {
                        void handlePlaySearchSong(song);
                      }
                    }}
                    onSearchSubgenre={(term) => {
                      setTopSearch(term);
                      navigate({ type: 'search', query: term });
                    }}
                  />
                )}

                {route.type === 'charts' && (
                  <HomeView
                    charts={charts}
                    chartsLoading={chartsLoading}
                    onNavigate={navigate}
                    onPlayChartTrack={handlePlayChartTrack}
                    onQuickImportPlay={handleQuickImportPlay}
                  />
                )}

                {route.type === 'chart' && (
                  <DiscoveryChartView
                    chartId={route.chartId}
                    playingKey={resolvingExternalKey}
                    onPlayChartTrack={handlePlayChartTrack}
                    onSaveChartTrack={handleSaveChartTrack}
                    onSaveEntireChart={handleSaveEntireChart}
                  />
                )}

                {route.type === 'album' && (
                  <AlbumView
                    collectionId={route.collectionId}
                    fallback={route.fallback}
                    isSaved={savedAlbumIdSet.has(route.collectionId)}
                    currentTrackTitle={currentTrack?.title}
                    currentTrackArtist={currentTrack?.artist}
                    currentContextId={currentPlaylistContextId}
                    isPlaying={isPlaying}
                    resolvingTrackKey={resolvingExternalKey}
                    onToggleSave={handleToggleSaveAlbumWithToast}
                    onPlayAlbumTrack={(album, entry, shuffled) =>
                      void resolveAndPlayAlbumTrack(album, entry, Boolean(shuffled), false)
                    }
                    onPlayRecommendedSong={(song, all) =>
                      void handlePlayRecommendedSong(
                        {
                          id: song.id,
                          title: song.title,
                          artist: song.artist,
                          album: song.album,
                          genre: song.genre,
                          artworkUrl: song.artworkUrl,
                          durationSeconds: song.durationSeconds,
                          reason: 'Related album pick',
                          matchScore: 100,
                        },
                        all.map((s) => ({
                          id: s.id,
                          title: s.title,
                          artist: s.artist,
                          album: s.album,
                          genre: s.genre,
                          artworkUrl: s.artworkUrl,
                          durationSeconds: s.durationSeconds,
                          reason: 'Related album pick',
                          matchScore: 100,
                        })),
                        `albumrec:${route.collectionId}`,
                      )
                    }
                    onQueueRecommendedSong={(song) =>
                      void handleQueueRecommendedSong({
                        id: song.id,
                        title: song.title,
                        artist: song.artist,
                        album: song.album,
                        genre: song.genre,
                        artworkUrl: song.artworkUrl,
                        durationSeconds: song.durationSeconds,
                        reason: 'Related album pick',
                        matchScore: 100,
                      })
                    }
                    onTogglePause={handleTogglePlay}
                  />
                )}

                {route.type === 'saved-albums' && (
                  <SavedAlbumsView
                    albums={savedAlbums}
                    onOpenAlbum={handleOpenAlbum}
                    onUnsaveAlbum={handleToggleSaveAlbumWithToast}
                    onGoHome={() => navigate({ type: 'home' })}
                  />
                )}

                {route.type === 'artist' && (
                  <ArtistView
                    artistId={route.artistId}
                    name={route.name}
                    fallback={route.fallback}
                    onPlaySong={(song) => void handlePlaySearchSong(song)}
                    onPlayAllPopular={(songs, shuffled) =>
                      void handlePlayArtistTopSongs(songs, shuffled)
                    }
                    onOpenAlbum={handleOpenAlbum}
                    onOpenArtist={handleOpenArtist}
                    onPlayVideo={(video) => handlePlaySearchResult(video, 'video')}
                  />
                )}

                {route.type === 'search' && (
                  <SearchView
                    initialQuery={route.query}
                    libraryTracks={data.tracks}
                    likedSet={likedSet}
                    currentTrackId={currentTrackId}
                    isPlaying={isPlaying}
                    onPlayTrack={(t, ctx) => startTrack(t, ctx, null, true)}
                    onOpenAlbum={handleOpenAlbum}
                    onOpenArtist={handleOpenArtist}
                    onOpenGenre={(genreId) => navigate({ type: 'genre', genreId })}
                    onPlaySearchSong={(song) => void handlePlaySearchSong(song)}
                    onPlayYouTubeResult={handlePlaySearchResult}
                    onSaveYouTubeResult={handleSaveSearchResult}
                    onAddYouTubeResultToPlaylist={handleAddSearchResultToPlaylist}
                    onTogglePause={handleTogglePlay}
                    onToggleLike={handleToggleLikeWithToast}
                    onAddToQueue={handleAddToQueue}
                    onOpenAddToPlaylist={setPlaylistPickerTrack}
                    onPickSuggestion={(term) => setTopSearch(term)}
                  />
                )}

                {route.type === 'finder' && (
                  <PlaylistFinderView
                    libraryTracks={data.tracks}
                    currentTrack={currentTrack}
                    onPlayTrack={(item, all) => void handlePlayRecommendedSong(item, all)}
                    onQueueTrack={(item) => void handleQueueRecommendedSong(item)}
                    onOpenArtist={handleOpenArtist}
                    onSaveAsPlaylist={handleSaveFinderPlaylist}
                  />
                )}

                {route.type === 'import' && (
                  <ImportView
                    playlists={data.playlists}
                    existingTracks={data.tracks}
                    onImportSingle={handleImportSingle}
                    onImportBatch={handleImportBatch}
                  />
                )}

                {route.type === 'history' && (
                  <HistoryView
                    entries={historyEntries}
                    currentTrackYoutubeId={activeVideoId || currentTrack?.youtubeId}
                    isPlaying={isPlaying}
                    onPlayEntry={handlePlayHistoryEntry}
                    onPlayAll={handlePlayHistoryAll}
                    onOpenArtist={(artistName) => navigate({ type: 'artist', name: artistName })}
                    onSearchAlbum={(albumTitle, artistName) => {
                      const q = `${albumTitle} ${artistName}`.trim();
                      setTopSearch(q);
                      navigate({ type: 'search', query: q });
                    }}
                    onRemoveEntry={removeHistoryEntry}
                    onClearHistory={() => {
                      clearHistory();
                      pushToast('Listening history cleared', 'success');
                    }}
                  />
                )}

                {route.type === 'library' && (
                  <LibraryHubView
                    playlists={data.playlists}
                    tracks={data.tracks}
                    likedCount={data.likedTrackIds.length}
                    savedAlbumsCount={savedAlbums.length}
                    historyCount={historyEntries.length}
                    trackMap={trackMap}
                    likedSet={likedSet}
                    currentTrackId={currentTrackId}
                    currentPlaylistContextId={currentPlaylistContextId}
                    isPlaying={isPlaying}
                    onNavigate={navigate}
                    onPlayTrack={(t, ctx) => startTrack(t, ctx, '__library__', false)}
                    onTogglePause={handleTogglePlay}
                    onToggleLike={handleToggleLikeWithToast}
                    onAddToQueue={handleAddToQueue}
                    onOpenAddToPlaylist={setPlaylistPickerTrack}
                    onDeleteTrack={(tid) => {
                      deleteTrack(tid);
                      pushToast('Removed track from library');
                    }}
                    onCreatePlaylist={() => {
                      setEditingPlaylist(null);
                      setPlaylistModalOpen(true);
                    }}
                    onOpenBackup={() => setBackupOpen(true)}
                  />
                )}

                {(route.type === 'liked' || route.type === 'playlist') &&
                  (route.type === 'playlist' && !activePlaylist ? (
                    <div className="py-16 text-center">
                      <p className="text-base font-semibold text-white">Playlist not found</p>
                      <button
                        type="button"
                        onClick={() => navigate({ type: 'library' })}
                        className="mt-4 rounded-lg bg-[#EE8AAE] px-4 py-2 text-sm font-semibold text-[#231316]"
                      >
                        Back to Library
                      </button>
                    </div>
                  ) : (
                    <PlaylistView
                      mode={route.type}
                      playlist={activePlaylist}
                      tracks={activePlaylistTracks}
                      currentTrackId={currentTrackId}
                      currentPlaylistContextId={currentPlaylistContextId}
                      isPlaying={isPlaying}
                      likedSet={likedSet}
                      onPlayTrack={(t, ctx, pid) =>
                        startTrack(
                          t,
                          ctx,
                          pid ?? (route.type === 'liked' ? '__liked__' : null),
                          false,
                        )
                      }
                      onPlayAllShuffled={(list, pid) =>
                        handlePlayAllShuffled(
                          list,
                          pid ?? (route.type === 'liked' ? '__liked__' : null),
                        )
                      }
                      onTogglePause={handleTogglePlay}
                      onToggleLike={handleToggleLikeWithToast}
                      onAddToQueue={handleAddToQueue}
                      onOpenAddToPlaylist={setPlaylistPickerTrack}
                      onRemoveTrack={
                        route.type === 'playlist' && activePlaylist
                          ? (tid) => {
                              removeTrackFromPlaylist(activePlaylist.id, tid);
                              pushToast('Removed track from playlist');
                            }
                          : (tid) => handleToggleLikeWithToast(tid)
                      }
                      onMoveTrack={
                        route.type === 'playlist' && activePlaylist
                          ? (tid, dir) => moveTrackInPlaylist(activePlaylist.id, tid, dir)
                          : undefined
                      }
                      onEditPlaylist={
                        activePlaylist
                          ? () => {
                              setEditingPlaylist(activePlaylist);
                              setPlaylistModalOpen(true);
                            }
                          : undefined
                      }
                      onDeletePlaylist={
                        activePlaylist
                          ? () => {
                              const name = activePlaylist.name;
                              deletePlaylist(activePlaylist.id);
                              navigate({ type: 'library' });
                              pushToast(`Deleted playlist "${name}"`);
                            }
                          : undefined
                      }
                      onGoImport={() => navigate({ type: 'import' })}
                    />
                  ))}
                </Suspense>
              </div>
            </div>
          )}
        </main>

        {/* Fullscreen Artwork + Lyrics + Format Selector — shares the exact same bottom PlayerBar as Stage */}
        {fullscreenOpen && (
          <Suspense fallback={null}>
            <FullscreenView
              open={fullscreenOpen}
              onClose={() => setFullscreenOpen(false)}
              currentTrack={currentTrack}
              artworkUrl={currentTrack?.artworkUrl || currentTrack?.thumbnailUrl}
              isPlaying={isPlaying}
              currentTime={currentTime}
              duration={duration}
              volume={data.volume}
              isMuted={data.isMuted}
              isLiked={Boolean(currentTrack && likedSet.has(currentTrack.id))}
              formatMode={fullscreenFormat}
              onFormatModeChange={handleFullscreenFormatChange}
              onLaunchStage={handleLaunchStage}
              onTogglePlay={handleTogglePlay}
              onNext={() => handlePlayNext(true)}
              onPrev={handlePlayPrev}
              onSeek={seekTo}
              onVolumeChange={setVolume}
              onToggleMute={toggleMute}
              onToggleLike={() => currentTrack && handleToggleLikeWithToast(currentTrack.id)}
              syncedLines={fullscreenLyrics.lines}
              plainLyrics={fullscreenLyrics.plainLyrics}
              lyricsLoading={fullscreenLyrics.loading}
              hasVideoMatch={hasMatchedVideo}
            />
          </Suspense>
        )}

        <RightSidebar
          open={rightSidebarOpen}
          tab={rightSidebarTab}
          onChangeTab={setRightSidebarTab}
          onClose={() => setRightSidebarOpen(false)}
          currentTrack={currentTrack}
          currentTime={currentTime}
          onSeek={seekTo}
          inPlaylistContext={Boolean(currentPlaylistContextId)}
          playlistName={activePlaylistName}
          autoSimilar={autoSimilar}
          loadingSimilar={loadingSimilar}
          queueItems={queueItems}
          onToggleAutoSimilar={() => setAutoSimilar((v) => !v)}
          onPlayQueueItem={(idx) => void handlePlayQueueItem(idx)}
          onMoveQueueItem={handleMoveQueueItem}
          onRemoveQueueItem={(idx) => setQueueItems((prev) => prev.filter((_, i) => i !== idx))}
          onClearQueue={() => setQueueItems([])}
          onRefillSimilar={() => {
            if (currentTrack) {
              setCurrentPlaylistContextId(null);
              void refillSimilarQueue(currentTrack, false);
            }
          }}
          backdropMode={backdropMode}
          hasMatchedVideo={hasMatchedVideo}
          matchReason={currentPair?.matchReason ?? null}
          activeVideoId={activeVideoId}
          playbackDuration={duration}
          mediaType={usingVideoBackdrop ? 'video' : 'audio'}
          alternates={currentPair?.alternates ?? []}
          loadingPair={loadingPair}
          onSetBackdropMode={handleSetBackdropMode}
          onSelectVersion={handleSelectVersion}
          onSwitchToAudio={() => handleSetBackdropMode('artwork')}
        />
      </div>

      {/* Audio & Video Formats Popover (Stage & Fullscreen modes) */}
      <FormatsPopover
        open={formatsPopoverOpen}
        onClose={() => setFormatsPopoverOpen(false)}
        track={currentTrack}
        backdropMode={backdropMode}
        activeVideoId={activeVideoId}
        alternates={currentPair?.alternates ?? []}
        loadingPair={loadingPair}
        onSetBackdropMode={handleSetBackdropMode}
        onSelectVersion={handleSelectVersion}
        onOpenLyrics={() => {
          setRightSidebarTab('lyrics');
          setRightSidebarOpen(true);
        }}
      />

      {/* LAYER 5: Persistent Bottom Transport Bar */}
      <PlayerBar
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        isLiked={Boolean(currentTrack && likedSet.has(currentTrack.id))}
        currentTime={currentTime}
        duration={duration}
        volume={data.volume}
        isMuted={data.isMuted}
        playbackRate={data.playbackRate}
        shuffle={data.shuffle}
        repeat={data.repeat}
        isStageView={stageOpen || fullscreenOpen}
        spectrumEnabled={spectrumOpen}
        lyricsOpen={rightSidebarOpen && rightSidebarTab === 'lyrics'}
        queueOpen={rightSidebarOpen && rightSidebarTab === 'queue'}
        formatsOpen={formatsPopoverOpen}
        usingVideoBackdrop={usingVideoBackdrop}
        onTogglePlay={handleTogglePlay}
        onPrev={handlePlayPrev}
        onNext={() => handlePlayNext(true)}
        onSeek={seekTo}
        onToggleLike={() => currentTrack && handleToggleLikeWithToast(currentTrack.id)}
        onToggleShuffle={toggleShuffle}
        onCycleRepeat={cycleRepeat}
        onVolumeChange={setVolume}
        onToggleMute={toggleMute}
        onPlaybackRateChange={setPlaybackRate}
        onToggleLyrics={() => openRightTab('lyrics')}
        onToggleQueue={() => openRightTab('queue')}
        onOpenVersions={() => setFormatsPopoverOpen((v) => !v)}
        onOpenAddToPlaylist={() => currentTrack && setPlaylistPickerTrack(currentTrack)}
        onOpenFullscreen={() => {
          setStageOpenAndRemember(false);
          setFullscreenOpen(true);
        }}
        onToggleStage={() => {
          if (stageOpen) {
            setStageOpenAndRemember(false);
          } else {
            handleLaunchStage();
          }
        }}
      />

      {/* Mobile-only thumb navigation bar (hidden on desktop md: and during Stage / Fullscreen) */}
      {!stageOpen && !fullscreenOpen && (
        <nav
          aria-label="Mobile quick navigation"
          className="relative z-30 flex shrink-0 items-center justify-around border-t border-[#F28FB0]/14 bg-[#1E1310]/95 px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-lg md:hidden"
        >
          <button
            type="button"
            onClick={() => navigate({ type: 'home' })}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition-colors ${
              route.type === 'home' ? 'text-[#F596B7]' : 'text-[#B09499]'
            }`}
          >
            <Home size={18} />
            <span>Home</span>
          </button>
          <button
            type="button"
            onClick={() => navigate({ type: 'library' })}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition-colors ${
              route.type === 'library' ||
              route.type === 'liked' ||
              route.type === 'saved-albums' ||
              route.type === 'album' ||
              route.type === 'playlist'
                ? 'text-[#F596B7]'
                : 'text-[#B09499]'
            }`}
          >
            <Library size={18} />
            <span>Library</span>
          </button>
          <button
            type="button"
            onClick={() => navigate({ type: 'history' })}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition-colors ${
              route.type === 'history' ? 'text-[#F596B7]' : 'text-[#B09499]'
            }`}
          >
            <Clock size={18} />
            <span>History</span>
          </button>
          <button
            type="button"
            onClick={handleLaunchStage}
            className="flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold text-[#B09499] transition-colors active:text-[#F596B7]"
          >
            <Maximize2 size={17} />
            <span>Stage</span>
          </button>
          <button
            type="button"
            onClick={() => setLeftSidebarOpen(true)}
            className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition-colors ${
              leftSidebarOpen ? 'text-[#F596B7]' : 'text-[#B09499]'
            }`}
          >
            <Menu size={18} />
            <span>More</span>
          </button>
        </nav>
      )}

      {/* Library Modals */}
      <PlaylistEditorModal
        open={playlistModalOpen}
        editingPlaylist={editingPlaylist}
        onClose={() => {
          setPlaylistModalOpen(false);
          setEditingPlaylist(null);
        }}
        onSave={({ name, description, accentColor }) => {
          if (editingPlaylist) {
            updatePlaylist(editingPlaylist.id, { name, description, accentColor });
            pushToast(`Updated "${name}"`, 'success');
          } else {
            const pl = createPlaylist(name, description, accentColor);
            navigate({ type: 'playlist', playlistId: pl.id });
            pushToast(`Created playlist "${pl.name}"`, 'success');
          }
        }}
      />

      <AddToPlaylistModal
        track={playlistPickerTrack}
        playlists={data.playlists}
        trackMap={trackMap}
        onClose={() => setPlaylistPickerTrack(null)}
        onAddToPlaylist={(playlistId, track) => {
          const added = addTrackToPlaylist(playlistId, track.id);
          const name = data.playlists.find((p) => p.id === playlistId)?.name ?? 'playlist';
          pushToast(added ? `Added to ${name}` : `Already in ${name}`, added ? 'success' : 'default');
        }}
        onCreatePlaylistWithTrack={(name, track) => {
          const pl = createPlaylist(name, '', undefined, [track.id]);
          pushToast(`Created "${pl.name}" and added track`, 'success');
        }}
      />

      <BackupModal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        onExportJson={exportLibraryJson}
        onImportJson={importLibraryJson}
        onResetDefaults={resetToDefaults}
      />

      {settingsOpen && (
      <Suspense fallback={null}>
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        autoSpectrumEnabled={spectrumOpen}
        onToggleAutoSpectrum={toggleSpectrum}
        disableCaptionsByDefault={disableCaptionsByDefault}
        onToggleDisableCaptions={toggleDisableCaptions}
        historyCount={historyEntries.length}
        onOpenHistory={() => navigate({ type: 'history' })}
      />
      </Suspense>
      )}

      {/* Non-blocking error shortcut when browsing */}
      {playerError && !stageOpen && currentTrack && (
        <div className="fixed right-5 bottom-24 z-40 max-w-sm rounded-xl border border-[#EE8AAE]/32 bg-[#2F1F1A]/96 px-4 py-3 text-xs text-[#FBF0F2] shadow-2xl backdrop-blur-md">
          <p className="leading-relaxed">{playerError}</p>
          <div className="mt-2 flex items-center gap-3">
            {(currentPair?.alternates.length ?? 0) > 1 && (
              <button
                type="button"
                onClick={handleTryAlternate}
                className="font-semibold text-[#FBC2D5] hover:underline"
              >
                Try another version
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearError();
                handlePlayNext(true);
              }}
              className="font-semibold text-[#F4F6FB] hover:underline"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Toasts */}
      <div className="pointer-events-none fixed bottom-24 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl border px-4 py-2 text-xs font-medium shadow-2xl backdrop-blur-md ${
              toast.tone === 'success'
                ? 'border-[#EE8AAE]/40 bg-[#141928]/96 text-[#FFE589]'
                : toast.tone === 'error'
                  ? 'border-red-500/35 bg-red-950/90 text-red-100'
                  : 'border-[#EE8AAE]/18 bg-[#121624]/96 text-[#FBF0F2]'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
