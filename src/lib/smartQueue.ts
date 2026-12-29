import type { Playlist, RecommendationProfile, Track } from '../types';

const STYLE_CLUSTERS: Record<string, string[]> = {
  ambient: ['ambient', 'chill', 'calm', 'sleep', 'drone', 'focus', 'atmospheric', 'downtempo', 'tycho', 'boards', 'bonobo'],
  lofi: ['lofi', 'lo-fi', 'beats', 'study', 'chillhop', 'nujabes', 'rain', 'tape', 'instrumental'],
  synth: ['synth', 'synthwave', 'electronic', 'electro', 'house', 'techno', 'dance', 'resonance', 'home', 'bicep', 'glue'],
  jazz: ['jazz', 'piano', 'sax', 'trumpet', 'lounge', 'blue', 'miles', 'evans', 'bossa', 'soul'],
  acoustic: ['acoustic', 'folk', 'indie', 'singer', 'songwriter', 'guitar', 'morning', 'novo', 'amor', 'gonzalez', 'heartbeats'],
  pop: ['pop', 'dance pop', 'electropop', 'k-pop', 'katseye', 'billboard', 'single'],
  hiphop: ['hip-hop', 'hip hop', 'rap', 'trap', 'r&b', 'rnb', 'drake', 'kendrick'],
  rock: ['rock', 'alt', 'alternative', 'metal', 'punk', 'indie rock'],
  country: ['country', 'americana', 'nashville'],
};

function trackText(track: Track): string {
  return [track.title, track.artist, track.album, track.genre, track.channelName]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function getStyleTags(track: Track, playlists: Playlist[]): Set<string> {
  const txt = trackText(track);
  const tags = new Set<string>();
  for (const [cluster, keywords] of Object.entries(STYLE_CLUSTERS)) {
    if (keywords.some((kw) => txt.includes(kw))) {
      tags.add(cluster);
    }
  }
  for (const pl of playlists) {
    if (pl.trackIds.includes(track.id)) {
      const plTxt = `${pl.name} ${pl.description}`.toLowerCase();
      for (const [cluster, keywords] of Object.entries(STYLE_CLUSTERS)) {
        if (keywords.some((kw) => plTxt.includes(kw))) {
          tags.add(cluster);
        }
      }
    }
  }
  return tags;
}

export interface SmartQueueCandidate {
  track: Track;
  score: number;
  reason: string;
}

/**
 * Ranks library tracks by musical similarity to `seedTrack` (artist, genre, style clusters,
 * shared playlists, album, and user listening preferences), strictly excluding recently played IDs.
 */
export function rankSimilarLibraryTracks(
  seedTrack: Track,
  libraryTracks: Track[],
  playlists: Playlist[],
  profile: RecommendationProfile,
  excludeIds: Set<string>,
  limit = 6,
): SmartQueueCandidate[] {
  const seedArtist = seedTrack.artist.trim().toLowerCase();
  const seedGenre = (seedTrack.genre || '').trim().toLowerCase();
  const seedAlbum = (seedTrack.album || '').trim().toLowerCase();
  const seedStyles = getStyleTags(seedTrack, playlists);
  const seedPlaylists = new Set(
    playlists.filter((p) => p.trackIds.includes(seedTrack.id)).map((p) => p.id),
  );

  const ranked: SmartQueueCandidate[] = [];

  for (const candidate of libraryTracks) {
    if (candidate.id === seedTrack.id || excludeIds.has(candidate.id)) continue;

    let score = 0;
    let bestReason = 'Related track';

    const candArtist = candidate.artist.trim().toLowerCase();
    const candGenre = (candidate.genre || '').trim().toLowerCase();
    const candAlbum = (candidate.album || '').trim().toLowerCase();

    if (seedArtist && candArtist && candArtist === seedArtist) {
      score += 55;
      bestReason = `More by ${candidate.artist}`;
    } else if (
      seedArtist.length >= 3 &&
      candArtist.length >= 3 &&
      (candArtist.includes(seedArtist) || seedArtist.includes(candArtist))
    ) {
      score += 40;
      bestReason = `Related to ${seedTrack.artist}`;
    }

    if (seedGenre && candGenre) {
      if (candGenre === seedGenre) {
        score += 38;
        if (score < 55) bestReason = `Same genre · ${candidate.genre}`;
      } else {
        const sgWords = seedGenre.split(/[\s/,&-]+/).filter((w) => w.length >= 3);
        if (sgWords.some((w) => candGenre.includes(w))) {
          score += 24;
          if (score < 55) bestReason = `Similar style · ${candidate.genre}`;
        }
      }
    }

    if (seedAlbum && candAlbum && candAlbum === seedAlbum) {
      score += 22;
      if (score < 55) bestReason = `Same album · ${candidate.album}`;
    }

    const candStyles = getStyleTags(candidate, playlists);
    let sharedStyleCount = 0;
    let sharedStyleName = '';
    for (const st of candStyles) {
      if (seedStyles.has(st)) {
        sharedStyleCount += 1;
        sharedStyleName = st;
      }
    }
    if (sharedStyleCount > 0) {
      score += Math.min(36, sharedStyleCount * 18);
      if (bestReason === 'Related track') {
        bestReason = `Similar mood · ${sharedStyleName.charAt(0).toUpperCase() + sharedStyleName.slice(1)}`;
      }
    }

    const sharedPlaylist = playlists.find(
      (p) => seedPlaylists.has(p.id) && p.trackIds.includes(candidate.id),
    );
    if (sharedPlaylist) {
      score += 20;
      if (bestReason === 'Related track') {
        bestReason = `From ${sharedPlaylist.name}`;
      }
    }

    // Listening habit boost from existing recommendation profile
    const artistWeight = profile.artistCounts[candidate.artist] || 0;
    const genreWeight = candidate.genre ? profile.genreCounts[candidate.genre] || 0 : 0;
    if (artistWeight > 0) score += Math.min(18, artistWeight * 3);
    if (genreWeight > 0) score += Math.min(12, genreWeight * 2);

    // Slight tie-breaker preferring tracks not played incessantly
    const playCount = profile.trackCounts[candidate.id] || 0;
    score -= Math.min(10, playCount * 2);

    // Only keep tracks with genuine relatedness (or keep best-scored fallback softly)
    ranked.push({ track: candidate, score, reason: bestReason });
  }

  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, limit);
}

/**
 * Helper to pick a single immediate similar next track from library if queue is empty.
 */
export function pickNextSimilarTrack(
  seedTrack: Track,
  libraryTracks: Track[],
  playlists: Playlist[],
  profile: RecommendationProfile,
  recentIds: string[],
): SmartQueueCandidate | null {
  const excludeRecent = new Set<string>([seedTrack.id, ...recentIds.slice(0, 8)]);
  let candidates = rankSimilarLibraryTracks(
    seedTrack,
    libraryTracks,
    playlists,
    profile,
    excludeRecent,
    4,
  );

  // If library is small and every track was played recently, relax window to exclude only current track
  if (candidates.length === 0) {
    candidates = rankSimilarLibraryTracks(
      seedTrack,
      libraryTracks,
      playlists,
      profile,
      new Set([seedTrack.id]),
      4,
    );
  }
  return candidates[0] ?? null;
}

export function normalizeTrackKey(artist: string, title: string): string {
  return `${artist.toLowerCase().replace(/[^a-z0-9]/g, '')}::${title.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
}
