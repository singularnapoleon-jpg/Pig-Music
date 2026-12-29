import { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_LIBRARY_DATA, PLAYLIST_ACCENT_PRESETS, SEED_PLAYLIST_IDS } from '../data/seedLibrary';
import { createId } from '../lib/youtube';
import type { LibraryData, Playlist, RecommendationProfile, RepeatMode, SavedAlbum, Track } from '../types';

const STORAGE_KEY = 'soundline_library_v1';
const SEED_CLEANUP_KEY = 'amuse_seed_playlists_removed_v1';

const EMPTY_REC_PROFILE: RecommendationProfile = {
  artistCounts: {},
  genreCounts: {},
  trackCounts: {},
  lastUpdated: 0,
};

function sanitizeProfile(raw?: Partial<RecommendationProfile> | null): RecommendationProfile {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_REC_PROFILE };
  return {
    artistCounts:
      raw.artistCounts && typeof raw.artistCounts === 'object' ? { ...raw.artistCounts } : {},
    genreCounts:
      raw.genreCounts && typeof raw.genreCounts === 'object' ? { ...raw.genreCounts } : {},
    trackCounts:
      raw.trackCounts && typeof raw.trackCounts === 'object' ? { ...raw.trackCounts } : {},
    lastUpdated: typeof raw.lastUpdated === 'number' ? raw.lastUpdated : 0,
  };
}

function loadFromStorage(): LibraryData {
  if (typeof window === 'undefined') {
    return { ...INITIAL_LIBRARY_DATA, recommendationProfile: { ...EMPTY_REC_PROFILE } };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { ...INITIAL_LIBRARY_DATA, recommendationProfile: { ...EMPTY_REC_PROFILE } };
    }
    const parsed = JSON.parse(raw) as Partial<LibraryData>;
    if (!Array.isArray(parsed.tracks) || !Array.isArray(parsed.playlists)) {
      return { ...INITIAL_LIBRARY_DATA, recommendationProfile: { ...EMPTY_REC_PROFILE } };
    }
    // One-time cleanup removing legacy auto-populated playlists while preserving user-created/imported ones
    let playlists = parsed.playlists;
    if (!window.localStorage.getItem(SEED_CLEANUP_KEY)) {
      playlists = playlists.filter((pl) => !SEED_PLAYLIST_IDS.has(pl.id) && !pl.isCurated);
      window.localStorage.setItem(SEED_CLEANUP_KEY, '1');
    }
    return {
      tracks: parsed.tracks,
      playlists,
      likedTrackIds: Array.isArray(parsed.likedTrackIds) ? parsed.likedTrackIds : [],
      recentlyPlayedIds: Array.isArray(parsed.recentlyPlayedIds) ? parsed.recentlyPlayedIds : [],
      savedAlbums: Array.isArray(parsed.savedAlbums) ? parsed.savedAlbums : [],
      recommendationProfile: sanitizeProfile(parsed.recommendationProfile),
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(100, parsed.volume)) : 80,
      isMuted: Boolean(parsed.isMuted),
      playbackRate: typeof parsed.playbackRate === 'number' ? parsed.playbackRate : 1,
      shuffle: Boolean(parsed.shuffle),
      repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
    };
  } catch {
    return { ...INITIAL_LIBRARY_DATA, savedAlbums: [], recommendationProfile: { ...EMPTY_REC_PROFILE } };
  }
}

export function useLibrary() {
  const [data, setData] = useState<LibraryData>(() => loadFromStorage());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [data]);

  const trackMap = useMemo(() => {
    const map = new Map<string, Track>();
    for (const track of data.tracks) {
      map.set(track.id, track);
    }
    return map;
  }, [data.tracks]);

  const likedSet = useMemo(() => new Set(data.likedTrackIds), [data.likedTrackIds]);
  const savedAlbums = useMemo(() => data.savedAlbums ?? [], [data.savedAlbums]);
  const savedAlbumIdSet = useMemo(
    () => new Set(savedAlbums.map((a) => a.collectionId)),
    [savedAlbums],
  );

  const toggleSaveAlbum = useCallback((album: Omit<SavedAlbum, 'savedAt'>): boolean => {
    const exists = (data.savedAlbums ?? []).some((a) => a.collectionId === album.collectionId);
    setData((prev) => {
      const current = prev.savedAlbums ?? [];
      const already = current.some((a) => a.collectionId === album.collectionId);
      return {
        ...prev,
        savedAlbums: already
          ? current.filter((a) => a.collectionId !== album.collectionId)
          : [{ ...album, savedAt: Date.now() }, ...current],
      };
    });
    return !exists;
  }, [data.savedAlbums]);

  const addTrack = useCallback(
    (
      input: Omit<Track, 'id' | 'addedAt'>,
      targetPlaylistId?: string,
    ): { track: Track; isDuplicate: boolean } => {
      let resultTrack: Track | null = null;
      let isDuplicate = false;

      const existingNow = data.tracks.find((t) => t.youtubeId === input.youtubeId);
      const createdTrack: Track = existingNow
        ? {
            ...existingNow,
            title: input.title || existingNow.title,
            artist: input.artist || existingNow.artist,
            album: input.album ?? existingNow.album,
            genre: input.genre ?? existingNow.genre,
            artworkUrl: input.artworkUrl ?? existingNow.artworkUrl,
            audioYoutubeId: input.audioYoutubeId ?? existingNow.audioYoutubeId,
            musicVideoYoutubeId: input.musicVideoYoutubeId ?? existingNow.musicVideoYoutubeId,
            durationSeconds:
              input.durationSeconds > 0 ? input.durationSeconds : existingNow.durationSeconds,
            thumbnailUrl: input.thumbnailUrl || existingNow.thumbnailUrl,
            isLive: input.isLive ?? existingNow.isLive,
          }
        : {
            ...input,
            id: createId('trk'),
            addedAt: Date.now(),
          };

      resultTrack = createdTrack;
      isDuplicate = Boolean(existingNow);

      setData((prev) => {
        const existsInPrev = prev.tracks.some((t) => t.id === createdTrack.id);
        const nextTracks = existsInPrev
          ? prev.tracks.map((t) => (t.id === createdTrack.id ? createdTrack : t))
          : [createdTrack, ...prev.tracks];

        const nextPlaylists = targetPlaylistId
          ? prev.playlists.map((pl) => {
              if (pl.id !== targetPlaylistId) return pl;
              if (pl.trackIds.includes(createdTrack.id)) return pl;
              return { ...pl, trackIds: [...pl.trackIds, createdTrack.id] };
            })
          : prev.playlists;

        return {
          ...prev,
          tracks: nextTracks,
          playlists: nextPlaylists,
        };
      });

      return { track: resultTrack, isDuplicate };
    },
    [data.tracks],
  );

  const patchTrack = useCallback((trackId: string, patch: Partial<Track>) => {
    setData((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
    }));
  }, []);

  const addTracksBatch = useCallback(
    (
      inputs: Array<Omit<Track, 'id' | 'addedAt'>>,
      targetPlaylistId?: string,
    ): { addedCount: number; skippedCount: number; trackIds: string[] } => {
      let addedCount = 0;
      let skippedCount = 0;
      const trackIds: string[] = [];

      const now = Date.now();
      const preExistingByYt = new Map(data.tracks.map((t) => [t.youtubeId, t]));
      const newTracks: Track[] = [];
      const seenBatch = new Set<string>();

      for (let i = 0; i < inputs.length; i++) {
        const inp = inputs[i];
        if (!inp.youtubeId || seenBatch.has(inp.youtubeId)) continue;
        seenBatch.add(inp.youtubeId);

        const existing = preExistingByYt.get(inp.youtubeId);
        if (existing) {
          skippedCount += 1;
          trackIds.push(existing.id);
        } else {
          const track: Track = {
            ...inp,
            id: createId('trk'),
            addedAt: now - i,
          };
          newTracks.push(track);
          trackIds.push(track.id);
          addedCount += 1;
        }
      }

      setData((prev) => {
        const existingYt = new Set(prev.tracks.map((t) => t.youtubeId));
        const safeNew = newTracks.filter((t) => !existingYt.has(t.youtubeId));
        const nextTracks = [...safeNew, ...prev.tracks];

        const nextPlaylists = targetPlaylistId
          ? prev.playlists.map((pl) => {
              if (pl.id !== targetPlaylistId) return pl;
              const merged = [...pl.trackIds];
              for (const id of trackIds) {
                if (!merged.includes(id)) merged.push(id);
              }
              return { ...pl, trackIds: merged };
            })
          : prev.playlists;

        return {
          ...prev,
          tracks: nextTracks,
          playlists: nextPlaylists,
        };
      });

      return { addedCount, skippedCount, trackIds };
    },
    [data.tracks],
  );

  const deleteTrack = useCallback((trackId: string) => {
    setData((prev) => ({
      ...prev,
      tracks: prev.tracks.filter((t) => t.id !== trackId),
      likedTrackIds: prev.likedTrackIds.filter((id) => id !== trackId),
      recentlyPlayedIds: prev.recentlyPlayedIds.filter((id) => id !== trackId),
      playlists: prev.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id) => id !== trackId),
      })),
    }));
  }, []);

  const updateTrackDuration = useCallback((youtubeId: string, durationSeconds: number) => {
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return;
    setData((prev) => {
      const target = prev.tracks.find(
        (t) =>
          t.youtubeId === youtubeId ||
          t.audioYoutubeId === youtubeId ||
          t.musicVideoYoutubeId === youtubeId,
      );
      if (!target || target.durationSeconds === durationSeconds || target.isLive) {
        return prev;
      }
      return {
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === target.id ? { ...t, durationSeconds } : t,
        ),
      };
    });
  }, []);

  const toggleLike = useCallback((trackId: string) => {
    setData((prev) => {
      const isLiked = prev.likedTrackIds.includes(trackId);
      const track = prev.tracks.find((t) => t.id === trackId);
      const nextProfile = { ...prev.recommendationProfile };
      if (!isLiked && track) {
        const artistKey = track.artist.trim();
        if (artistKey && artistKey !== 'YouTube' && artistKey !== 'YouTube Artist') {
          nextProfile.artistCounts = {
            ...nextProfile.artistCounts,
            [artistKey]: (nextProfile.artistCounts[artistKey] || 0) + 2,
          };
        }
        if (track.genre) {
          nextProfile.genreCounts = {
            ...nextProfile.genreCounts,
            [track.genre]: (nextProfile.genreCounts[track.genre] || 0) + 2,
          };
        }
        nextProfile.lastUpdated = Date.now();
      }
      return {
        ...prev,
        likedTrackIds: isLiked
          ? prev.likedTrackIds.filter((id) => id !== trackId)
          : [trackId, ...prev.likedTrackIds],
        recommendationProfile: nextProfile,
      };
    });
  }, []);

  const recordPlayed = useCallback((trackId: string, trackOverride?: Track) => {
    setData((prev) => {
      const track = trackOverride || prev.tracks.find((t) => t.id === trackId);
      const nextProfile: RecommendationProfile = {
        artistCounts: { ...prev.recommendationProfile.artistCounts },
        genreCounts: { ...prev.recommendationProfile.genreCounts },
        trackCounts: { ...prev.recommendationProfile.trackCounts },
        lastUpdated: Date.now(),
      };

      if (track) {
        const artistKey = track.artist.trim();
        if (artistKey && artistKey !== 'YouTube' && artistKey !== 'YouTube Artist') {
          nextProfile.artistCounts[artistKey] = (nextProfile.artistCounts[artistKey] || 0) + 1;
        }
        if (track.genre) {
          nextProfile.genreCounts[track.genre] = (nextProfile.genreCounts[track.genre] || 0) + 1;
        }
        nextProfile.trackCounts[track.id] = (nextProfile.trackCounts[track.id] || 0) + 1;
      }

      return {
        ...prev,
        recentlyPlayedIds: [trackId, ...prev.recentlyPlayedIds.filter((id) => id !== trackId)].slice(
          0,
          30,
        ),
        recommendationProfile: nextProfile,
      };
    });
  }, []);

  // Explicitly resets ONLY the recommendation listening profile without deleting library, playlists, or likes!
  const resetRecommendations = useCallback(() => {
    setData((prev) => ({
      ...prev,
      recommendationProfile: {
        artistCounts: {},
        genreCounts: {},
        trackCounts: {},
        lastUpdated: 0,
      },
    }));
  }, []);

  const createPlaylist = useCallback(
    (name: string, description = '', accentColor?: string, initialTrackIds: string[] = []): Playlist => {
      const color =
        accentColor ||
        PLAYLIST_ACCENT_PRESETS[Math.floor(Math.random() * PLAYLIST_ACCENT_PRESETS.length)].value;
      const playlist: Playlist = {
        id: createId('pl'),
        name: name.trim().slice(0, 80) || 'Untitled Playlist',
        description: description.trim().slice(0, 220),
        accentColor: color,
        trackIds: Array.from(new Set(initialTrackIds)),
        createdAt: Date.now(),
      };
      setData((prev) => ({
        ...prev,
        playlists: [playlist, ...prev.playlists],
      }));
      return playlist;
    },
    [],
  );

  const updatePlaylist = useCallback(
    (playlistId: string, patch: { name?: string; description?: string; accentColor?: string }) => {
      setData((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name: patch.name !== undefined ? patch.name.trim().slice(0, 80) || pl.name : pl.name,
                description:
                  patch.description !== undefined
                    ? patch.description.trim().slice(0, 220)
                    : pl.description,
                accentColor: patch.accentColor ?? pl.accentColor,
              }
            : pl,
        ),
      }));
    },
    [],
  );

  const deletePlaylist = useCallback((playlistId: string) => {
    setData((prev) => ({
      ...prev,
      playlists: prev.playlists.filter((pl) => pl.id !== playlistId),
    }));
  }, []);

  const addTrackToPlaylist = useCallback((playlistId: string, trackId: string): boolean => {
    let added = false;
    setData((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.trackIds.includes(trackId)) return pl;
        added = true;
        return { ...pl, trackIds: [...pl.trackIds, trackId] };
      }),
    }));
    return added;
  }, []);

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setData((prev) => ({
      ...prev,
      playlists: prev.playlists.map((pl) =>
        pl.id === playlistId
          ? { ...pl, trackIds: pl.trackIds.filter((id) => id !== trackId) }
          : pl,
      ),
    }));
  }, []);

  const moveTrackInPlaylist = useCallback(
    (playlistId: string, trackId: string, direction: 'up' | 'down') => {
      setData((prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const idx = pl.trackIds.indexOf(trackId);
          if (idx === -1) return pl;
          const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (swapIdx < 0 || swapIdx >= pl.trackIds.length) return pl;
          const next = [...pl.trackIds];
          [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
          return { ...pl, trackIds: next };
        }),
      }));
    },
    [],
  );

  const setVolume = useCallback((volume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    setData((prev) => ({
      ...prev,
      volume: clamped,
      isMuted: clamped === 0 ? true : false,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setData((prev) => ({ ...prev, isMuted: !prev.isMuted }));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setData((prev) => ({ ...prev, playbackRate: rate }));
  }, []);

  const toggleShuffle = useCallback(() => {
    setData((prev) => ({ ...prev, shuffle: !prev.shuffle }));
  }, []);

  const cycleRepeat = useCallback(() => {
    setData((prev) => {
      const next: RepeatMode =
        prev.repeat === 'off' ? 'all' : prev.repeat === 'all' ? 'one' : 'off';
      return { ...prev, repeat: next };
    });
  }, []);

  const exportLibraryJson = useCallback(() => {
    return JSON.stringify(data, null, 2);
  }, [data]);

  const importLibraryJson = useCallback((rawJson: string): { ok: boolean; message: string } => {
    try {
      const parsed = JSON.parse(rawJson) as Partial<LibraryData>;
      if (!Array.isArray(parsed.tracks) || !Array.isArray(parsed.playlists)) {
        return { ok: false, message: 'Invalid backup format. Expected tracks and playlists.' };
      }
      setData({
        tracks: parsed.tracks,
        playlists: parsed.playlists,
        likedTrackIds: Array.isArray(parsed.likedTrackIds) ? parsed.likedTrackIds : [],
        recentlyPlayedIds: Array.isArray(parsed.recentlyPlayedIds) ? parsed.recentlyPlayedIds : [],
        savedAlbums: Array.isArray(parsed.savedAlbums) ? parsed.savedAlbums : [],
        recommendationProfile: sanitizeProfile(parsed.recommendationProfile),
        volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(100, parsed.volume)) : 80,
        isMuted: Boolean(parsed.isMuted),
        playbackRate: typeof parsed.playbackRate === 'number' ? parsed.playbackRate : 1,
        shuffle: Boolean(parsed.shuffle),
        repeat: parsed.repeat === 'all' || parsed.repeat === 'one' ? parsed.repeat : 'off',
      });
      return {
        ok: true,
        message: `Restored ${parsed.tracks.length} tracks and ${parsed.playlists.length} playlists.`,
      };
    } catch {
      return { ok: false, message: 'Could not parse JSON backup file.' };
    }
  }, []);

  const resetToDefaults = useCallback(() => {
    setData({ ...INITIAL_LIBRARY_DATA, recommendationProfile: { ...EMPTY_REC_PROFILE } });
  }, []);

  return {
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
  };
}
