import { useCallback, useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          width?: string | number;
          height?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (event: { target: YTPlayerInstance }) => void;
            onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
            onError?: (event: { data: number; target: YTPlayerInstance }) => void;
          };
        },
      ) => YTPlayerInstance;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (options: string | { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (options: string | { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setPlaybackRate: (rate: number) => void;
  setPlaybackQuality?: (suggestedQuality: string) => void;
  getAvailableQualityLevels?: () => string[];
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getVideoData?: () => { video_id?: string; title?: string; author?: string };
  unloadModule?: (module: string) => void;
  setOption?: (module: string, option: string, value: unknown) => void;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeAPI(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === 'function') previousReady();
      resolve();
    };

    const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('Could not load YouTube Player API.'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function describePlayerError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube track ID.';
    case 5:
      return 'This track could not be played in the embedded player.';
    case 100:
      return 'This video was removed or marked private on YouTube.';
    case 101:
    case 150:
      return 'The uploader disabled embedded playback for this version. Try switching versions or opening on YouTube.';
    default:
      return 'Playback error occurred. Try switching versions or skipping to the next track.';
  }
}

interface UseYouTubePlayerOptions {
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  disableCaptionsByDefault?: boolean;
  onEnded: () => void;
  onDurationResolved?: (youtubeId: string, durationSeconds: number) => void;
}

export function useYouTubePlayer({
  volume,
  isMuted,
  playbackRate,
  disableCaptionsByDefault = true,
  onEnded,
  onDurationResolved,
}: UseYouTubePlayerOptions) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const isReadyRef = useRef(false);
  const pendingLoadRef = useRef<{ videoId: string; autoplay: boolean; startSeconds?: number } | null>(
    null,
  );
  const pendingPlayRef = useRef(false);
  const activeVideoIdRef = useRef<string | null>(null);
  const bufferingTimerRef = useRef<number | null>(null);
  const captionsClearedForRef = useRef<string | null>(null);
  const endedFiredForRef = useRef<string | null>(null);

  const onEndedRef = useRef(onEnded);
  const onDurationResolvedRef = useRef(onDurationResolved);
  const volumeRef = useRef(volume);
  const isMutedRef = useRef(isMuted);
  const rateRef = useRef(playbackRate);
  const disableCaptionsRef = useRef(disableCaptionsByDefault);

  onEndedRef.current = onEnded;
  onDurationResolvedRef.current = onDurationResolved;
  volumeRef.current = volume;
  isMutedRef.current = isMuted;
  rateRef.current = playbackRate;
  disableCaptionsRef.current = disableCaptionsByDefault;

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<number | null>(null);
  const [apiLoadFailed, setApiLoadFailed] = useState(false);

  const clearBufferingTimer = useCallback(() => {
    if (bufferingTimerRef.current !== null) {
      window.clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
  }, []);

  const scheduleBufferingWatchdog = useCallback(() => {
    clearBufferingTimer();
    bufferingTimerRef.current = window.setTimeout(() => {
      const player = playerRef.current;
      try {
        const state = player && typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
        if (state !== 1) {
          setIsBuffering(false);
          if (state === 5 || state === -1) {
            setIsPlaying(false);
          }
        }
      } catch {
        setIsBuffering(false);
      }
    }, 5500);
  }, [clearBufferingTimer]);

  useEffect(() => {
    let cancelled = false;

    loadYouTubeIframeAPI()
      .then(() => {
        if (cancelled || !hostRef.current || !window.YT?.Player || playerRef.current) return;

        const target = document.createElement('div');
        target.style.width = '100%';
        target.style.height = '100%';
        hostRef.current.innerHTML = '';
        hostRef.current.appendChild(target);

        const player = new window.YT.Player(target, {
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            iv_load_policy: 3,
            cc_load_policy: 0,
            fs: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              playerRef.current = event.target;
              isReadyRef.current = true;
              try {
                event.target.setVolume(volumeRef.current);
                if (isMutedRef.current) event.target.mute();
                else event.target.unMute();
                event.target.setPlaybackRate(rateRef.current);
                if (disableCaptionsRef.current) {
                  event.target.unloadModule?.('captions');
                  event.target.unloadModule?.('cc');
                  event.target.setOption?.('captions', 'track', {});
                }
              } catch {
                // ignore on live streams or early init
              }
              setIsReady(true);

              const queued = pendingLoadRef.current;
              const shouldAutoplay = Boolean(queued?.autoplay || pendingPlayRef.current);
              pendingPlayRef.current = false;

              if (queued) {
                activeVideoIdRef.current = queued.videoId;
                captionsClearedForRef.current = null;
                endedFiredForRef.current = null;
                setActiveVideoId(queued.videoId);
                pendingLoadRef.current = null;
                if (shouldAutoplay) {
                  setIsBuffering(true);
                  scheduleBufferingWatchdog();
                  event.target.loadVideoById({
                    videoId: queued.videoId,
                    startSeconds: queued.startSeconds ?? 0,
                  });
                } else {
                  event.target.cueVideoById({
                    videoId: queued.videoId,
                    startSeconds: queued.startSeconds ?? 0,
                  });
                }
              } else if (shouldAutoplay) {
                try {
                  setIsBuffering(true);
                  scheduleBufferingWatchdog();
                  event.target.playVideo();
                } catch {
                  setIsBuffering(false);
                }
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const state = event.data;
              let reportedId: string | undefined;
              try {
                reportedId = event.target.getVideoData?.()?.video_id || undefined;
              } catch {
                reportedId = undefined;
              }
              const expectedId = activeVideoIdRef.current;

              // Prevent YouTube autoplay / recommendations from overriding CANTO's active track
              if (
                state === 1 &&
                expectedId &&
                reportedId &&
                reportedId !== expectedId
              ) {
                try {
                  event.target.stopVideo();
                } catch {
                  // ignore
                }
                clearBufferingTimer();
                setIsPlaying(false);
                setIsBuffering(false);
                if (endedFiredForRef.current !== expectedId) {
                  endedFiredForRef.current = expectedId;
                  onEndedRef.current();
                }
                return;
              }

              if (state === 1) {
                clearBufferingTimer();
                setIsPlaying(true);
                setIsBuffering(false);
                setError(null);
                setErrorCode(null);
                if (disableCaptionsRef.current && expectedId && captionsClearedForRef.current !== expectedId) {
                  captionsClearedForRef.current = expectedId;
                  try {
                    event.target.unloadModule?.('captions');
                    event.target.unloadModule?.('cc');
                    event.target.setOption?.('captions', 'track', {});
                  } catch {
                    // ignore if captions module not loaded
                  }
                }
                try {
                  const levels = event.target.getAvailableQualityLevels?.() || [];
                  const preferred = levels.includes('highres')
                    ? 'highres'
                    : levels.includes('hd1440')
                      ? 'hd1440'
                      : levels.includes('hd1080')
                        ? 'hd1080'
                        : 'hd720';
                  event.target.setPlaybackQuality?.(preferred);
                } catch {
                  // optional hint
                }
                const d = event.target.getDuration();
                if (Number.isFinite(d) && d > 0) {
                  setDuration(d);
                  if (expectedId && (!reportedId || reportedId === expectedId)) {
                    onDurationResolvedRef.current?.(expectedId, Math.round(d));
                  }
                }
              } else if (state === 2) {
                clearBufferingTimer();
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (state === 3) {
                setIsBuffering(true);
              } else if (state === 0) {
                clearBufferingTimer();
                setIsPlaying(false);
                setIsBuffering(false);
                // Immediately halt the iframe so YouTube never transitions into a recommended video
                try {
                  event.target.stopVideo();
                } catch {
                  // ignore
                }
                if (expectedId && (!reportedId || reportedId === expectedId) && endedFiredForRef.current !== expectedId) {
                  endedFiredForRef.current = expectedId;
                  onEndedRef.current();
                }
              } else if (state === 5) {
                clearBufferingTimer();
                setIsPlaying(false);
                setIsBuffering(false);
                const d = event.target.getDuration();
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }
            },
            onError: (event) => {
              if (cancelled) return;
              clearBufferingTimer();
              setIsPlaying(false);
              setIsBuffering(false);
              setErrorCode(event.data);
              setError(describePlayerError(event.data));
            },
          },
        });

        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) {
          setApiLoadFailed(true);
          setError('Unable to load the embedded player. Check your connection or ad blocker.');
        }
      });

    return () => {
      cancelled = true;
      isReadyRef.current = false;
      clearBufferingTimer();
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [clearBufferingTimer, scheduleBufferingWatchdog]);

  // Poll playback position smoothly while visible (120ms for crisp lyric sync),
  // backing off to 1000ms in hidden tabs and skipping no-op state updates.
  const lastReportedTimeRef = useRef(-1);
  const lastReportedDurationRef = useRef(-1);

  useEffect(() => {
    if (!isReady || !isPlaying) return;
    let timerId: number | null = null;
    let active = true;

    const tick = () => {
      if (!active) return;
      const player = playerRef.current;
      if (player && typeof player.getCurrentTime === 'function') {
        try {
          const t = player.getCurrentTime();
          if (Number.isFinite(t) && Math.abs(t - lastReportedTimeRef.current) >= 0.04) {
            lastReportedTimeRef.current = t;
            setCurrentTime(t);
          }
          const d = player.getDuration();
          if (
            Number.isFinite(d) &&
            d > 0 &&
            Math.abs(d - lastReportedDurationRef.current) >= 0.25
          ) {
            lastReportedDurationRef.current = d;
            setDuration(d);
          }
        } catch {
          // ignore transient iframe errors
        }
      }
      const delay = document.hidden ? 1000 : 120;
      timerId = window.setTimeout(tick, delay);
    };

    const handleVisibility = () => {
      if (!active || document.hidden) return;
      if (timerId !== null) window.clearTimeout(timerId);
      tick();
    };

    document.addEventListener('visibilitychange', handleVisibility);
    tick();

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isReady, isPlaying]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReady || typeof player.setVolume !== 'function') return;
    try {
      player.setVolume(volume);
      if (isMuted || volume === 0) player.mute();
      else player.unMute();
    } catch {
      // ignore
    }
  }, [volume, isMuted, isReady]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isReady || typeof player.setPlaybackRate !== 'function') return;
    try {
      player.setPlaybackRate(playbackRate);
    } catch {
      // ignore
    }
  }, [playbackRate, isReady]);

  const loadTrack = useCallback(
    (videoId: string, autoplay = true, startSeconds = 0) => {
      setError(null);
      setErrorCode(null);
      setCurrentTime(startSeconds);
      if (startSeconds === 0) setDuration(0);
      activeVideoIdRef.current = videoId;
      captionsClearedForRef.current = null;
      endedFiredForRef.current = null;
      setActiveVideoId(videoId);

      const player = playerRef.current;
      if (!player || !isReadyRef.current || typeof player.loadVideoById !== 'function') {
        pendingLoadRef.current = { videoId, autoplay, startSeconds };
        pendingPlayRef.current = autoplay;
        setIsBuffering(autoplay);
        return;
      }

      pendingLoadRef.current = null;
      setIsBuffering(autoplay);
      if (autoplay) scheduleBufferingWatchdog();
      else clearBufferingTimer();

      try {
        if (disableCaptionsRef.current) {
          player.unloadModule?.('captions');
          player.unloadModule?.('cc');
          player.setOption?.('captions', 'track', {});
        }
        if (autoplay) {
          player.loadVideoById({ videoId, startSeconds });
        } else {
          player.cueVideoById({ videoId, startSeconds });
        }
      } catch {
        pendingLoadRef.current = { videoId, autoplay, startSeconds };
        pendingPlayRef.current = autoplay;
      }
    },
    [clearBufferingTimer, scheduleBufferingWatchdog],
  );

  const getExactCurrentTime = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current || typeof player.getCurrentTime !== 'function') {
      return currentTime;
    }
    try {
      const t = player.getCurrentTime();
      return Number.isFinite(t) ? t : currentTime;
    } catch {
      return currentTime;
    }
  }, [currentTime]);

  const play = useCallback(() => {
    const player = playerRef.current;
    setError(null);
    setErrorCode(null);

    if (!player || !isReadyRef.current || typeof player.playVideo !== 'function') {
      if (pendingLoadRef.current) {
        pendingLoadRef.current = { ...pendingLoadRef.current, autoplay: true };
      } else if (activeVideoIdRef.current) {
        pendingLoadRef.current = {
          videoId: activeVideoIdRef.current,
          autoplay: true,
          startSeconds: 0,
        };
      }
      pendingPlayRef.current = true;
      setIsBuffering(true);
      return;
    }

    setIsBuffering(true);
    scheduleBufferingWatchdog();
    try {
      if (
        activeVideoIdRef.current &&
        typeof player.getPlayerState === 'function' &&
        player.getPlayerState() === -1
      ) {
        player.loadVideoById({ videoId: activeVideoIdRef.current, startSeconds: currentTime });
      } else {
        player.playVideo();
      }
    } catch {
      setIsBuffering(false);
    }
  }, [currentTime, scheduleBufferingWatchdog]);

  const pause = useCallback(() => {
    clearBufferingTimer();
    pendingPlayRef.current = false;
    if (pendingLoadRef.current) {
      pendingLoadRef.current = { ...pendingLoadRef.current, autoplay: false };
    }
    setIsBuffering(false);
    const player = playerRef.current;
    if (!player || !isReadyRef.current || typeof player.pauseVideo !== 'function') return;
    try {
      player.pauseVideo();
    } catch {
      // ignore
    }
  }, [clearBufferingTimer]);

  const seekTo = useCallback((seconds: number) => {
    const player = playerRef.current;
    const safeSeconds = Math.max(0, seconds);
    setCurrentTime(safeSeconds);
    if (!player || !isReadyRef.current || typeof player.seekTo !== 'function') return;
    try {
      player.seekTo(safeSeconds, true);
    } catch {
      // ignore
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    setErrorCode(null);
  }, []);

  const requestHighQuality = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isReadyRef.current) return;
    try {
      const levels = player.getAvailableQualityLevels?.() || [];
      const preferred = levels.includes('highres')
        ? 'highres'
        : levels.includes('hd1440')
          ? 'hd1440'
          : levels.includes('hd1080')
            ? 'hd1080'
            : 'hd720';
      player.setPlaybackQuality?.(preferred);
    } catch {
      // ignore if unsupported by iframe
    }
  }, []);

  return {
    hostRef,
    isReady,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    activeVideoId,
    error,
    errorCode,
    apiLoadFailed,
    loadTrack,
    getExactCurrentTime,
    play,
    pause,
    seekTo,
    clearError,
    requestHighQuality,
  };
}
