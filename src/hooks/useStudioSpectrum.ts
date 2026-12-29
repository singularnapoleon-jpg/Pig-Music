import { useCallback, useEffect, useRef, useState } from 'react';

interface PreviewResponse {
  previewUrl: string | null;
  bpm: number | null;
}

export type SpectrumStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

interface UseStudioSpectrumOptions {
  enabled: boolean;
  title?: string | null;
  artist?: string | null;
  isPlaying: boolean;
}

/**
 * Shared silent Web Audio FFT analyzer powered by a real CORS-enabled
 * 30s studio MP3 preview from Deezer (/api/tracks/preview).
 * Gain is locked at 0 so only the real frequency spectrum animates
 * alongside YouTube playback — zero fake/random waveforms.
 */
export function useStudioSpectrum({
  enabled,
  title,
  artist,
  isPlaying,
}: UseStudioSpectrumOptions) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [status, setStatus] = useState<SpectrumStatus>('idle');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [blocked, setBlocked] = useState(false);

  // Lazily create a single shared Audio element & Web Audio graph
  const ensureGraph = useCallback(() => {
    if (!audioRef.current) {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.preload = 'auto';
      audioRef.current = el;
    }

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.76;
      analyser.minDecibels = -84;
      analyser.maxDecibels = -18;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      const source = ctx.createMediaElementSource(audioRef.current);
      source.connect(analyser);
      analyser.connect(gain);
      gain.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      gainNodeRef.current = gain;
      sourceNodeRef.current = source;
    }

    return {
      audio: audioRef.current,
      ctx: audioCtxRef.current,
      analyser: analyserRef.current!,
    };
  }, []);

  // Fetch preview URL only when spectrum is enabled and track changes
  useEffect(() => {
    if (!enabled || !title || !artist) {
      setStatus('idle');
      setPreviewUrl(null);
      setBpm(null);
      setBlocked(false);
      setIsAnalyzing(false);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setPreviewUrl(null);
    setBpm(null);
    setBlocked(false);
    setIsAnalyzing(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    const params = new URLSearchParams({ title, artist });
    fetch(`/api/tracks/preview?${params.toString()}`)
      .then((r) => (r.ok ? (r.json() as Promise<PreviewResponse>) : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.previewUrl) {
          setPreviewUrl(data.previewUrl);
          setBpm(data.bpm ?? null);
          setStatus('ready');
        } else {
          setStatus('unavailable');
        }
      })
      .catch(() => {
        if (!cancelled) setStatus('unavailable');
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, title, artist]);

  // Synchronize silent FFT preview playback with main track play state
  useEffect(() => {
    if (!enabled || !previewUrl) {
      if (audioRef.current) audioRef.current.pause();
      setIsAnalyzing(false);
      return;
    }

    let cancelled = false;
    const { audio, ctx } = ensureGraph();

    if (audio.src !== previewUrl) {
      audio.src = previewUrl;
      audio.load();
    }

    if (!isPlaying) {
      audio.pause();
      setIsAnalyzing(false);
      return;
    }

    const start = async () => {
      try {
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        await audio.play();
        if (!cancelled) {
          setBlocked(false);
          setIsAnalyzing(true);
        }
      } catch {
        if (!cancelled) {
          setBlocked(true);
          setIsAnalyzing(false);
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
    };
  }, [enabled, previewUrl, isPlaying, ensureGraph]);

  // Manual retry on user interaction if browser blocked autoplay
  const resume = useCallback(async () => {
    if (!enabled || !previewUrl) return;
    try {
      const { audio, ctx } = ensureGraph();
      if (audio.src !== previewUrl) {
        audio.src = previewUrl;
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      await audio.play();
      setBlocked(false);
      setIsAnalyzing(true);
    } catch {
      setBlocked(true);
    }
  }, [enabled, previewUrl, ensureGraph]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      try {
        audioRef.current?.pause();
        sourceNodeRef.current?.disconnect();
        analyserRef.current?.disconnect();
        gainNodeRef.current?.disconnect();
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          void audioCtxRef.current.close();
        }
      } catch {
        // ignore teardown errors
      }
    };
  }, []);

  const binsBufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const readBins = useCallback((): Uint8Array<ArrayBuffer> | null => {
    const analyser = analyserRef.current;
    if (!analyser || !isAnalyzing) return null;
    if (!binsBufferRef.current || binsBufferRef.current.length !== analyser.frequencyBinCount) {
      binsBufferRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }
    analyser.getByteFrequencyData(binsBufferRef.current);
    return binsBufferRef.current;
  }, [isAnalyzing]);

  return {
    status,
    bpm,
    isAnalyzing,
    blocked,
    resume,
    readBins,
  };
}
