import React, { useEffect, useRef, useState } from 'react';
import { AudioLines, Volume2, VolumeX, Play, Pause } from 'lucide-react';

interface StudioSpectrumVisualizerProps {
  title: string;
  artist: string;
  isMainPlaying: boolean;
  className?: string;
}

interface PreviewResponse {
  previewUrl: string | null;
  bpm: number | null;
  title?: string;
  artist?: string;
  source?: string | null;
}

export const StudioSpectrumVisualizer: React.FC<StudioSpectrumVisualizerProps> = ({
  title,
  artist,
  isMainPlaying,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [sampleActive, setSampleActive] = useState(false);
  const [audible, setAudible] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch genuine CORS-enabled 30s studio MP3 preview from Deezer via server proxy
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setPreviewUrl(null);
    setBpm(null);
    setSampleActive(false);
    setErrorMsg(null);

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
  }, [title, artist]);

  // Sync mute gain node (0 = silent FFT analysis alongside YouTube, 0.7 = hear preview sample)
  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(audible ? 0.7 : 0, audioCtxRef.current.currentTime, 0.04);
    }
  }, [audible]);

  // Pause preview analysis when main player pauses (if running silently)
  useEffect(() => {
    if (!isMainPlaying && sampleActive && !audible && audioRef.current) {
      audioRef.current.pause();
      setSampleActive(false);
    }
  }, [isMainPlaying, sampleActive, audible]);

  const ensureAudioGraph = () => {
    const audioEl = audioRef.current;
    if (!audioEl) return null;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -18;

      const gainNode = ctx.createGain();
      gainNode.gain.value = audible ? 0.7 : 0;

      const source = ctx.createMediaElementSource(audioEl);
      source.connect(analyser);
      analyser.connect(gainNode);
      gainNode.connect(ctx.destination);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      gainNodeRef.current = gainNode;
      sourceNodeRef.current = source;
    }
    return { ctx: audioCtxRef.current, analyser: analyserRef.current! };
  };

  const toggleAnalysis = async () => {
    if (!previewUrl || !audioRef.current) return;
    setErrorMsg(null);
    if (sampleActive) {
      audioRef.current.pause();
      setSampleActive(false);
      return;
    }
    try {
      const graph = ensureAudioGraph();
      if (!graph) return;
      if (graph.ctx.state === 'suspended') {
        await graph.ctx.resume();
      }
      await audioRef.current.play();
      setSampleActive(true);
    } catch {
      setErrorMsg('Browser blocked audio analysis playback. Click again to start.');
      setSampleActive(false);
    }
  };

  // Real-time canvas bar spectrum driven exclusively by Web Audio AnalyserNode FFT
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = 48;
    const peaks = new Float32Array(barCount);

    const drawFrame = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(100, Math.floor(rect.width * dpr));
      const targetH = Math.max(48, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const gap = Math.max(2 * dpr, Math.floor(w * 0.005));
      const barW = Math.max(2 * dpr, (w - gap * (barCount - 1)) / barCount);

      const analyser = analyserRef.current;
      let bins: Uint8Array<ArrayBuffer> | null = null;
      if (analyser && sampleActive) {
        bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        analyser.getByteFrequencyData(bins);
      }

      for (let i = 0; i < barCount; i++) {
        let level = 0;
        if (bins) {
          // Focus on musical frequency range (skip extreme ultrasonic dead bins)
          const idx = Math.min(bins.length - 1, Math.floor((i / barCount) * (bins.length * 0.82)));
          level = bins[idx] / 255;
        }

        if (level > peaks[i]) {
          peaks[i] = level;
        } else {
          peaks[i] = Math.max(0, peaks[i] - 0.014);
        }

        const x = i * (barW + gap);
        const minBar = 3 * dpr;
        const barH = Math.max(minBar, level * (h - 10 * dpr));
        const y = h - barH;

        const grad = ctx.createLinearGradient(0, h, 0, y);
        grad.addColorStop(0, 'rgba(184, 107, 133, 0.28)');
        grad.addColorStop(0.55, 'rgba(242, 143, 176, 0.82)');
        grad.addColorStop(1, 'rgba(255, 224, 235, 0.98)');

        ctx.fillStyle = bins ? grad : 'rgba(255, 255, 255, 0.14)';
        ctx.beginPath();
        const radius = Math.min(barW / 2, 3 * dpr);
        ctx.roundRect(x, y, barW, barH, [radius, radius, 0, 0]);
        ctx.fill();

        if (peaks[i] > 0.05) {
          const peakY = Math.max(2 * dpr, h - peaks[i] * (h - 10 * dpr) - 3 * dpr);
          ctx.fillStyle = 'rgba(255, 214, 228, 0.72)';
          ctx.fillRect(x, peakY, barW, Math.max(1.5 * dpr, 2 * dpr));
        }
      }

      if (sampleActive) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [sampleActive, status, previewUrl]);

  // Cleanup audio resources on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      try {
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

  return (
    <div
      className={`rounded-2xl border border-white/10 bg-[#241814]/82 px-4 py-3 backdrop-blur-2xl shadow-2xl ${className}`}
    >
      {previewUrl && (
        <audio
          ref={audioRef}
          src={previewUrl}
          crossOrigin="anonymous"
          loop
          preload="metadata"
          onEnded={() => setSampleActive(false)}
        />
      )}

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AudioLines className="h-3.5 w-3.5 shrink-0 text-[#F28FB0]" />
          <span className="text-[11px] font-medium tracking-[0.14em] uppercase text-white/80">
            Studio Spectrum
          </span>
          <span className="text-[11px] text-white/45 truncate">
            {status === 'loading'
              ? 'Loading 30s studio sample…'
              : status === 'unavailable'
                ? 'No studio preview available'
                : `Deezer 30s preview · real FFT${bpm ? ` · ${bpm} BPM` : ''}`}
          </span>
        </div>

        {status === 'ready' && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleAnalysis}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F28FB0]/35 bg-[#F28FB0]/14 px-2.5 py-1 text-[11px] font-medium text-[#FFD1E0] hover:bg-[#F28FB0]/24 transition-colors"
            >
              {sampleActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              {sampleActive ? 'Stop FFT' : 'Analyze Sample'}
            </button>
            <button
              type="button"
              onClick={() => setAudible((v) => !v)}
              title={audible ? 'Mute preview audio (analyze silently)' : 'Unmute 30s preview audio'}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] transition-colors ${
                audible
                  ? 'border-[#F28FB0]/45 bg-[#F28FB0]/20 text-[#FFD6E4]'
                  : 'border-white/12 bg-white/5 text-white/60 hover:text-white'
              }`}
            >
              {audible ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              {audible ? 'Audio On' : 'Silent'}
            </button>
          </div>
        )}
      </div>

      <canvas
        ref={canvasRef}
        className="block h-20 w-full rounded-lg bg-black/30"
        aria-label="Real-time frequency spectrum analyzer driven by studio 30-second audio preview"
      />

      <p className="mt-1.5 text-[10.5px] leading-snug text-white/40">
        {errorMsg ||
          'YouTube streams block cross-origin audio sampling, so this spectrum analyzes the real 30-second studio MP3 preview when enabled.'}
      </p>
    </div>
  );
};
