import { useEffect, useRef } from 'react';

interface InlineSpectrumCanvasProps {
  readBins: () => Uint8Array<ArrayBuffer> | null;
  isAnalyzing: boolean;
  progressPct: number;
  isLive?: boolean;
  barCount?: number;
  heightClassName?: string;
  align?: 'center' | 'bottom';
  className?: string;
}

/**
 * Renders live FFT frequency bars directly inside the bottom music length/seek bar.
 * Bars to the left of the playback position render in electric yellow (#FFD400);
 * bars to the right render in crisp translucent white. Zero fake oscillation when idle.
 */
export function InlineSpectrumCanvas({
  readBins,
  isAnalyzing,
  progressPct,
  isLive = false,
  barCount = 56,
  heightClassName = 'h-[22px]',
  align = 'center',
  className = '',
}: InlineSpectrumCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressRef = useRef(isLive ? 100 : progressPct);
  const smoothedRef = useRef<Float32Array | null>(null);

  const drawRef = useRef<(() => void) | null>(null);
  progressRef.current = isLive ? 100 : Math.min(100, Math.max(0, progressPct));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!smoothedRef.current || smoothedRef.current.length !== barCount) {
      smoothedRef.current = new Float32Array(barCount);
    }
    const smoothed = smoothedRef.current;
    let rafId: number | null = null;

    const paint = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(40, Math.floor(rect.width * dpr));
      const h = Math.max(8, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);

      const gap = Math.max(1.5 * dpr, Math.floor(w * 0.0045));
      const barW = Math.max(1.5 * dpr, (w - gap * (barCount - 1)) / barCount);
      const minBarH = Math.max(2.5 * dpr, h * 0.14);
      const bins = readBins();
      const pct = progressRef.current / 100;
      const playheadX = w * pct;

      for (let i = 0; i < barCount; i++) {
        let target = 0;
        if (bins) {
          const idx = Math.min(
            bins.length - 1,
            Math.floor((i / barCount) * (bins.length * 0.8)),
          );
          target = bins[idx] / 255;
        }

        if (target > smoothed[i]) {
          smoothed[i] = smoothed[i] + (target - smoothed[i]) * 0.55;
        } else {
          smoothed[i] = smoothed[i] * 0.86;
        }
        const level = smoothed[i] < 0.01 ? 0 : smoothed[i];

        const x = i * (barW + gap);
        const barH = Math.max(minBarH, level * (h - 2 * dpr));
        const y = align === 'center' ? (h - barH) / 2 : h - barH;
        const isElapsed = x + barW * 0.5 <= playheadX;

        ctx.fillStyle = isElapsed
          ? '#FFD400'
          : level > 0
            ? 'rgba(255, 255, 255, 0.28)'
            : 'rgba(255, 255, 255, 0.16)';

        const r = Math.min(barW / 2, 1.5 * dpr);
        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, r);
        ctx.fill();
      }

      if (align === 'center' && pct > 0.005 && pct < 0.995) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(Math.round(playheadX - 0.75 * dpr), 0, Math.max(1.5 * dpr, 1), h);
      }
    };

    drawRef.current = paint;

    const tick = () => {
      paint();
      if (isAnalyzing) {
        rafId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      drawRef.current = null;
    };
  }, [readBins, isAnalyzing, barCount, align]);

  useEffect(() => {
    if (!isAnalyzing) {
      drawRef.current?.();
    }
  }, [isAnalyzing, progressPct, isLive]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block w-full ${heightClassName} ${className}`}
    />
  );
}
