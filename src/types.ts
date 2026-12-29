export interface Track {
  id: string;
  youtubeId: string;
  audioYoutubeId?: string;
  musicVideoYoutubeId?: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  channelName?: string;
  durationSeconds: number;
  thumbnailUrl: string;
  artworkUrl?: string;
  mediaType?: 'audio' | 'video';
  source?: string;
  isLive?: boolean;
  addedAt: number;
  coverCropScale?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  coverImage?: string;
  coverCropScale?: boolean;
  accentColor: string;
  trackIds: string[];
  createdAt: number;
  isCurated?: boolean;
}

export type MediaVersionKind =
  | 'official-audio'
  | 'official-video'
  | 'lyric-video'
  | 'live'
  | 'remix'
  | 'visualizer'
  | 'alternate-video';

export interface YouTubeSearchResult {
  youtubeId: string;
  title: string;
  originalTitle?: string;
  artist: string;
  album?: string;
  genre?: string;
  channelName: string;
  durationSeconds: number;
  isLive: boolean;
  thumbnailUrl: string;
  artworkUrl?: string;
  viewsText: string;
  mediaType?: 'audio' | 'video';
  versionKind?: MediaVersionKind;
  versionLabel?: string;
  isOfficial?: boolean;
  matchScore?: number;
}

export interface ArtistMetrics {
  spotifyMonthlyListeners?: number | null;
  dailyListenerChange?: number | null;
  spotifyGlobalRank?: number | null;
  peakMonthlyListeners?: number | null;
  billboardTopSong?: {
    title: string;
    rank: number;
    lastWeek: number | null;
    peak: number | null;
    movement?: number | null;
  } | null;
  trend?: 'up' | 'down' | 'steady' | 'flat' | null;
  source?: string | null;
}

export interface ArtistSearchResult {
  id: string;
  deezerId?: number;
  name: string;
  imageUrl?: string;
  fans?: number;
  spotifyMonthlyListeners?: number | null;
  dailyListenerChange?: number | null;
  trend?: 'up' | 'down' | 'steady' | 'flat' | null;
  genre?: string;
  origin?: string | null;
  bio?: string | null;
  bioSource?: string | null;
  matchScore?: number;
}

export interface ArtistSongItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds: number;
  popularity?: number;
  explicit?: boolean;
  matchScore?: number;
}

export interface ArtistDetail {
  id: string;
  deezerId?: number;
  name: string;
  imageUrl?: string;
  fans?: number;
  spotifyMonthlyListeners?: number | null;
  dailyListenerChange?: number | null;
  trend?: 'up' | 'down' | 'steady' | null;
  metrics?: ArtistMetrics;
  genre?: string;
  origin?: string | null;
  bio?: string | null;
  bioSource?: string | null;
  popularSongs: ArtistSongItem[];
  albums: SearchAlbumResult[];
  eps: SearchAlbumResult[];
  singles: SearchAlbumResult[];
  liveAlbums: SearchAlbumResult[];
  compilations: SearchAlbumResult[];
  remixAlbums: SearchAlbumResult[];
  soundtracks: SearchAlbumResult[];
  otherReleases: SearchAlbumResult[];
  singlesAndEps: SearchAlbumResult[];
  musicVideos: YouTubeSearchResult[];
  relatedArtists: ArtistSearchResult[];
}

export type ReleaseType =
  | 'album'
  | 'ep'
  | 'single'
  | 'compilation'
  | 'live'
  | 'remix'
  | 'soundtrack'
  | 'feature'
  | 'other';

export interface SearchAlbumEdition {
  collectionId: number;
  title: string;
  year?: string;
  trackCount: number;
}

export interface SearchAlbumResult {
  collectionId: number;
  title: string;
  artist: string;
  artworkUrl: string;
  genre?: string;
  year?: string;
  releaseDate?: string;
  releaseType: ReleaseType;
  trackCount: number;
  editionCount?: number;
  alternateEditions?: SearchAlbumEdition[];
  matchScore?: number;
}

export interface AlbumTrackEntry {
  trackNumber: number;
  title: string;
  artist: string;
  durationSeconds: number;
  collectionId: number;
  albumTitle: string;
  artworkUrl: string;
  genre?: string;
}

export interface AlbumDetail extends SearchAlbumResult {
  copyright?: string;
  tracks: AlbumTrackEntry[];
}

export interface SavedAlbum extends SearchAlbumResult {
  savedAt: number;
}

export interface HomeAlbumShelf {
  id: string;
  title: string;
  subtitle: string;
  albums: SearchAlbumResult[];
}

export interface ResolvedYouTubeTrack {
  youtubeId: string;
  title: string;
  artist: string;
  originalTitle: string;
  channelName: string;
  durationSeconds: number;
  isLive: boolean;
  thumbnailUrl: string;
  embeddable: boolean;
  mediaType?: 'audio' | 'video';
}

export interface PairedYouTubeResult {
  audio: YouTubeSearchResult | null;
  video: YouTubeSearchResult | null;
  alternates: YouTubeSearchResult[];
  confidence?: 'high' | 'medium' | 'none';
  matchReason?: string | null;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResponse {
  found: boolean;
  instrumental: boolean;
  synced: boolean;
  lines: LyricLine[];
  plainLyrics: string | null;
  matchedTitle?: string;
  matchedArtist?: string;
  albumName?: string | null;
  source: string | null;
  geniusUrl?: string | null;
  geniusConfigured?: boolean;
  refDuration?: number | null;
  videoDuration?: number | null;
  durationDiffSeconds?: number | null;
  durationMismatch?: boolean;
  verifiedMatch?: boolean;
  syncNote?: string | null;
}

export interface ChartDefinition {
  id: string;
  title: string;
  subtitle: string;
  source: string;
  category: 'billboard' | 'genre' | 'trending' | 'albums' | 'awards' | 'decades';
  accentColor: string;
}

export interface ChartTrackItem {
  id: string;
  rank: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds?: number;
  youtubeId?: string;
  lastWeek?: number | null;
  peakPosition?: number | null;
  weeksOnChart?: number | null;
  year?: string;
  releaseDate?: string;
}

export interface ChartDetail extends ChartDefinition {
  updatedDate: string;
  tracks: ChartTrackItem[];
}

export type RecommendationBucket = 'familiar' | 'adjacent' | 'exploratory';

export interface RecommendationItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds: number;
  reason: string;
  seedArtist: string;
  bucket?: RecommendationBucket;
}

export interface RecommendationProfile {
  artistCounts: Record<string, number>;
  genreCounts: Record<string, number>;
  trackCounts: Record<string, number>;
  lastUpdated: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type PlayerTab = 'music' | 'video' | 'lyrics';

export type RightPanelMode = 'closed' | 'player' | 'queue';

export type BackdropMode = 'video' | 'artwork';

export type FullscreenFormatMode = 'audio' | 'music-video' | 'lyrics-overlay' | 'lyrics-video';

export type RightSidebarTab = 'queue' | 'lyrics';

export type SearchQueryIntent = 'artist' | 'album' | 'song' | 'genre' | 'general';

export interface GenreCollectionSummary {
  id: string;
  name: string;
  tagline: string;
  description: string;
  accentColor: string;
  subgenres: string[];
  moods: string[];
  coverUrls: string[];
  albumCount?: number;
  matchedTerm?: string;
}

export interface GenreCollectionDetail extends GenreCollectionSummary {
  relatedGenres: GenreCollectionSummary[];
  albums: SearchAlbumResult[];
  nicheAlbums: SearchAlbumResult[];
  tracks: ArtistSongItem[];
  artists: ArtistSearchResult[];
}

export type FinderMood = 'any' | 'upbeat' | 'chill' | 'late-night' | 'workout' | 'sad';

export type FinderPopularity = 'balanced' | 'hits' | 'deep-cuts';

export interface SeedSongInput {
  id: string;
  title: string;
  artist: string;
  artworkUrl?: string;
}

export interface SeedRecommendationItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  durationSeconds: number;
  matchScore: number;
  reason: string;
  popularity?: number;
  bpm?: number;
  moodTag?: string;
  vocalStyle?: string;
}

export interface SeedProfile {
  avgBpm: number;
  bpmDetectedCount: number;
  energy: number;
  danceability: number;
  acousticness: number;
}

export interface SimilarArtistItem {
  id: string;
  deezerId?: number;
  name: string;
  imageUrl?: string;
  fans?: number;
  reason?: string;
}

export interface SeedRecommendationsResponse {
  playlistTitle: string;
  seedArtists: string[];
  seedProfile?: SeedProfile;
  similarArtists?: SimilarArtistItem[];
  recommendations: SeedRecommendationItem[];
}

export interface SpotifyAuthUser {
  displayName: string;
  avatarUrl?: string;
  userId?: string;
}

export interface SpotifyAuthStatus {
  configured: boolean;
  connected: boolean;
  redirectUri?: string;
  devRedirectUri?: string;
  sharedRedirectUri?: string;
  user?: SpotifyAuthUser;
}

export interface SpotifyLibraryPlaylist {
  id: string;
  title: string;
  description?: string;
  owner: string;
  artworkUrl?: string;
  totalTracks: number;
  isPublic?: boolean;
}

export interface SpotifyPlaylistTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  durationSeconds: number;
  isExplicit?: boolean;
  spotifyUri?: string;
  isrc?: string;
  orderIndex?: number;
  unavailable?: boolean;
}

export interface SpotifyPlaylistImport {
  playlistId: string;
  title: string;
  description?: string;
  owner: string;
  artworkUrl?: string;
  totalTracks: number;
  tracks: SpotifyPlaylistTrack[];
}

export interface TrackTempoResponse {
  bpm: number;
  source: 'detected' | 'estimated';
}

export interface ListeningHistoryEntry {
  id: string;
  trackId: string;
  youtubeId: string;
  audioYoutubeId?: string;
  musicVideoYoutubeId?: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  artworkUrl?: string;
  thumbnailUrl: string;
  durationSeconds: number;
  playbackMode: 'audio' | 'video';
  playedAt: number;
}

export type ViewRoute =
  | { type: 'home' }
  | { type: 'genres' }
  | { type: 'genre'; genreId: string }
  | { type: 'charts' }
  | { type: 'finder' }
  | { type: 'search'; query?: string }
  | { type: 'import' }
  | { type: 'history' }
  | { type: 'liked' }
  | { type: 'library' }
  | { type: 'saved-albums' }
  | { type: 'album'; collectionId: number; fallback?: SearchAlbumResult }
  | { type: 'artist'; artistId?: number; name: string; fallback?: ArtistSearchResult }
  | { type: 'playlist'; playlistId: string }
  | { type: 'chart'; chartId: string };

export interface LibraryData {
  tracks: Track[];
  playlists: Playlist[];
  likedTrackIds: string[];
  recentlyPlayedIds: string[];
  savedAlbums?: SavedAlbum[];
  recommendationProfile: RecommendationProfile;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'default' | 'success' | 'error';
}
