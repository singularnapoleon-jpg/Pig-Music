import { useEffect, useMemo, useRef } from 'react';

interface AudioVisualizerProps {
  seedKey: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  genre?: string;
  bpm?: number;
  onSeek?: (seconds: number) => void;
  variant?: 'stage' | 'compact';
  className?: string;
}

// Deterministic hash (FNV-1a) so every song produces its own unique contour
function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inferGenreProfile(genre?: string, explicitBpm?: number) {
  const g = (genre || '').toLowerCase();
  let energy = 0.58;
  let smoothness = 0.52;
  let defaultBpm = 104;

  if (g.includes('classical') || g.includes('ambient') || g.includes('acoustic')) {
    energy = 0.42;
    smoothness = 0.78;
    defaultBpm = 78;
  } else if (g.includes('jazz') || g.includes('soul') || g.includes('r&b') || g.includes('rnb')) {
    energy = 0.5;
    smoothness = 0.68;
    defaultBpm = 90;
  } else if (g.includes('metal') || g.includes('rock') || g.includes('punk')) {
    energy = 0.84;
    smoothness = 0.34;
    defaultBpm = 128;
  } else if (
    g.includes('electronic') ||
    g.includes('dance') ||
    g.includes('house') ||
    g.includes('k-pop') ||
    g.includes('hip-hop') ||
    g.includes('rap')
  ) {
    energy = 0.76;
    smoothness = 0.42;
    defaultBpm = 122;
  } else if (g.includes('pop') || g.includes('indie') || g.includes('latin')) {
    energy = 0.66;
    smoothness = 0.5;
    defaultBpm = 114;
  }

  return {
    energy,
    smoothness,
    bpm: explicitBpm && explicitBpm >= 55 && explicitBpm <= 210 ? explicitBpm : defaultBpm,
  };
}

export function AudioVisualizer({
  seedKey,
  currentTime,
  duration,
  isPlaying,
  genre,
  bpm,
  onSeek,
  variant = 'stage',
  className = '',
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef(0);
  const stateRef = useRef({ currentTime, duration, isPlaying });
  stateRef.current = { currentTime, duration, isPlaying };

  const sampleCount = variant === 'stage' ? 96 : 64;

  // Song-specific harmonic envelope generated once per track
  const { envelope, profile } = useMemo(() => {
    const prof = inferGenreProfile(genre, bpm);
    const rand = mulberry32(hashSeed(`${seedKey}|${genre || ''}|${prof.bpm}`));

    const raw: number[] = [];
    // Multi-phrase musical arc: intro -> verse -> lift -> bridge -> peak -> outro
    const peakPos = 0.62 + rand() * 0.16;
    const bridgePos = 0.44 + rand() * 0.1;
    const harmonicA = 2.2 + rand() * 2.8;
    const harmonicB = 6 + rand() * 6;
    const phaseA = rand() * Math.PI * 2;
    const phaseB = rand() * Math.PI * 2;

    for (let i = 0; i < sampleCount; i++) {
      const t = i / Math.max(1, sampleCount - 1);
      const introFade = Math.min(1, t / 0.1);
      const outroFade = Math.min(1, (1 - t) / 0.11);
      const edgeEnv = Math.pow(introFade * outroFade, 0.55);

      const bridgeDip = 1 - 0.34 * Math.exp(-Math.pow((t - bridgePos) / 0.085, 2));
      const chorusLift = 0.28 * Math.exp(-Math.pow((t - peakPos) / 0.16, 2));
      const phrase = 0.5 + 0.22 * Math.sin(t * Math.PI * harmonicA + phaseA);
      const detail = (0.18 + (1 - prof.smoothness) * 0.16) * Math.sin(t * Math.PI * harmonicB + phaseB);
      const micro = (rand() - 0.5) * (0.16 + (1 - prof.smoothness) * 0.22);

      const v = (phrase + chorusLift + detail + micro) * bridgeDip * (0.52 + prof.energy * 0.52);
      raw.push(Math.max(0.08, Math.min(1, v * edgeEnv + 0.08)));
    }

    // Light smoothing pass so contours look sculptural and refined
    const smoothed = raw.map((val, i) => {
      const prev = raw[Math.max(0, i - 1)];
      const next = raw[Math.min(raw.length - 1, i + 1)];
      return prev * 0.24 + val * 0.52 + next * 0.24;
    });

    return { envelope: smoothed, profile: prof };
  }, [seedKey, genre, bpm, sampleCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;

    const draw = (nowMs: number) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const { currentTime: ct, duration: dur, isPlaying: playing } = stateRef.current;
      const targetProgress = dur > 0 ? Math.max(0, Math.min(1, ct / dur)) : 0;
      progressRef.current += (targetProgress - progressRef.current) * (playing ? 0.22 : 0.35);
      const progress = progressRef.current;

      const midY = rect.height * 0.5;
      const maxAmp = rect.height * (variant === 'stage' ? 0.38 : 0.36);
      const barGap = rect.width / sampleCount;
      const barWidth = Math.max(1.5, Math.min(variant === 'stage' ? 3 : 2.2, barGap * 0.48));
      const playX = rect.width * progress;

      // Subtle center horizon line
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(0, midY - 0.5, rect.width, 1);

      // Gentle tempo-synced breathing factor when actively playing (paused => perfectly still)
      const beatHz = profile.bpm / 60;
      const timeSec = nowMs / 1000;
      const breatheActive = playing && !prefersReducedMotion;

      for (let i = 0; i < sampleCount; i++) {
        const frac = i / Math.max(1, sampleCount - 1);
        const x = frac * (rect.width - barWidth);
        const isPast = frac <= progress;
        const distFromHead = Math.abs(frac - progress);

        let amp = envelope[i] * maxAmp;
        if (breatheActive) {
          // Very restrained local resonance right around the playhead
          const proximity = Math.exp(-Math.pow(distFromHead / 0.085, 2));
          const wave = Math.sin(timeSec * Math.PI * beatHz - i * 0.22);
          amp *= 1 + proximity * 0.14 * wave;
        }

        const halfH = Math.max(1.5, amp);

        if (isPast) {
          const headGlow = Math.exp(-Math.pow(distFromHead / 0.06, 2));
          if (headGlow > 0.2) {
            ctx.fillStyle = `rgba(249, 174, 200, ${0.72 + headGlow * 0.28})`;
          } else {
            ctx.fillStyle = 'rgba(242, 143, 176, 0.65)';
          }
        } else {
          ctx.fillStyle = 'rgba(220, 190, 198, 0.18)';
        }

        const r = Math.min(barWidth / 2, halfH);
        const y = midY - halfH;
        const h = halfH * 2;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, h, r);
        ctx.fill();
      }

      // Precision vertical playhead needle
      if (dur > 0) {
        const grad = ctx.createLinearGradient(playX, midY - maxAmp * 1.15, playX, midY + maxAmp * 1.15);
        grad.addColorStop(0, 'rgba(242, 143, 176, 0)');
        grad.addColorStop(0.5, 'rgba(255, 200, 220, 0.96)');
        grad.addColorStop(1, 'rgba(242, 143, 176, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(Math.max(0, Math.min(rect.width - 1.5, playX - 0.75)), midY - maxAmp * 1.15, 1.5, maxAmp * 2.3);
      }

      if (playing && !prefersReducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [envelope, profile.bpm, sampleCount, variant, isPlaying, currentTime, duration]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onSeek || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(frac * duration);
  };

  const tooltip =
    'Song-specific playback contour synced to current position and estimated tempo. Live frequency analysis is restricted by YouTube cross-origin audio.';

  return (
    <canvas
      ref={canvasRef}
      title={tooltip}
      aria-label={tooltip}
      role={onSeek && duration > 0 ? 'slider' : 'img'}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration || 100)}
      aria-valuenow={Math.round(currentTime || 0)}
      onClick={handleClick}
      className={`block w-full select-none ${onSeek && duration > 0 ? 'cursor-pointer' : ''} ${
        variant === 'stage' ? 'h-14' : 'h-7'
      } ${className}`}
    />
  );
}
