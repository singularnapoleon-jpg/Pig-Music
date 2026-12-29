import { useCallback, useEffect, useState } from 'react';
import type { ListeningHistoryEntry } from '../types';

const HISTORY_STORAGE_KEY = 'amuse_listening_history_v1';
const MAX_HISTORY_ENTRIES = 1000;

function loadHistory(): ListeningHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is ListeningHistoryEntry => {
        if (!item || typeof item !== 'object') return false;
        const e = item as Partial<ListeningHistoryEntry>;
        return (
          typeof e.id === 'string' &&
          typeof e.title === 'string' &&
          typeof e.artist === 'string' &&
          typeof e.youtubeId === 'string' &&
          typeof e.playedAt === 'number' &&
          Number.isFinite(e.playedAt)
        );
      })
      .sort((a, b) => b.playedAt - a.playedAt)
      .slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function useListeningHistory() {
  const [entries, setEntries] = useState<ListeningHistoryEntry[]>(() => loadHistory());

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [entries]);

  const recordSession = useCallback(
    (entry: Omit<ListeningHistoryEntry, 'id' | 'playedAt'> & { sessionKey: string }) => {
      const now = Date.now();
      const id = `hist_${entry.sessionKey}`;
      setEntries((prev) => {
        // Strict deduplication: never duplicate the same listening session (pause/resume/buffering/refresh)
        if (prev.some((e) => e.id === id)) return prev;
        // Also guard against identical song recorded within 8 seconds from rapid state churn
        const veryRecent = prev[0];
        if (
          veryRecent &&
          veryRecent.youtubeId === entry.youtubeId &&
          veryRecent.title === entry.title &&
          now - veryRecent.playedAt < 8_000
        ) {
          return prev;
        }
        const next: ListeningHistoryEntry = {
          id,
          trackId: entry.trackId,
          youtubeId: entry.youtubeId,
          audioYoutubeId: entry.audioYoutubeId,
          musicVideoYoutubeId: entry.musicVideoYoutubeId,
          title: entry.title,
          artist: entry.artist,
          album: entry.album,
          genre: entry.genre,
          artworkUrl: entry.artworkUrl,
          thumbnailUrl: entry.thumbnailUrl,
          durationSeconds: entry.durationSeconds,
          playbackMode: entry.playbackMode,
          playedAt: now,
        };
        return [next, ...prev].slice(0, MAX_HISTORY_ENTRIES);
      });
    },
    [],
  );

  const removeEntry = useCallback((entryId: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== entryId));
  }, []);

  const clearHistory = useCallback(() => {
    setEntries([]);
  }, []);

  return {
    historyEntries: entries,
    recordHistorySession: recordSession,
    removeHistoryEntry: removeEntry,
    clearHistory,
  };
}
