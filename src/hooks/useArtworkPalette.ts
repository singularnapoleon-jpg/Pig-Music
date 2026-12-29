import { useEffect, useState } from 'react';

export interface ArtworkPalette {
  primaryRgb: string;
  primaryShare: number;
  secondaryRgb: string;
  secondaryShare: number;
  hasColor: boolean;
}

const DEFAULT_PALETTE: ArtworkPalette = {
  primaryRgb: '255, 212, 0',
  primaryShare: 0,
  secondaryRgb: '255, 255, 255',
  secondaryShare: 0,
  hasColor: false,
};

const paletteCache = new Map<string, ArtworkPalette>();

function rgbDistance(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function rgbLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function rgbSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

/**
 * Make sure extracted album colors stay vivid and mirror the cover while
 * keeping white text effortlessly legible on top of the ambient backdrop.
 */
function tuneForBackdrop(rgb: [number, number, number]): [number, number, number] {
  const lum = rgbLuminance(rgb[0], rgb[1], rgb[2]);
  const sat = rgbSaturation(rgb[0], rgb[1], rgb[2]);
  // Slightly tame pure white / ultra-bright regions so UI text stays razor-crisp
  if (lum > 0.78 && sat < 0.22) {
    return [Math.round(rgb[0] * 0.78), Math.round(rgb[1] * 0.78), Math.round(rgb[2] * 0.78)];
  }
  // Slightly lift near-black tones only if saturated so deep reds/blues still read clearly
  if (lum < 0.14 && sat > 0.35) {
    const boost = 1.65;
    return [
      Math.min(255, Math.round(rgb[0] * boost)),
      Math.min(255, Math.round(rgb[1] * boost)),
      Math.min(255, Math.round(rgb[2] * boost)),
    ];
  }
  return rgb;
}

function extractPaletteFromImage(img: HTMLImageElement): ArtworkPalette {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return DEFAULT_PALETTE;

  ctx.drawImage(img, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;

  interface Cluster {
    sumR: number;
    sumG: number;
    sumB: number;
    count: number;
    avg: [number, number, number];
  }

  const clusters: Cluster[] = [];
  let totalValid = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    totalValid += 1;

    // Group nearby pixels together so dominant areas (e.g. 80% red, 20% white) stay accurate
    let matched: Cluster | null = null;
    for (const c of clusters) {
      if (rgbDistance(c.avg, [r, g, b]) <= 46) {
        matched = c;
        break;
      }
    }
    if (matched) {
      matched.sumR += r;
      matched.sumG += g;
      matched.sumB += b;
      matched.count += 1;
      matched.avg = [
        matched.sumR / matched.count,
        matched.sumG / matched.count,
        matched.sumB / matched.count,
      ];
    } else if (clusters.length < 28) {
      clusters.push({ sumR: r, sumG: g, sumB: b, count: 1, avg: [r, g, b] });
    }
  }

  if (totalValid === 0 || clusters.length === 0) return DEFAULT_PALETTE;

  // Sort by true pixel proportion first, lightly skipping pure black if a rich cover color exists
  const sorted = clusters
    .map((c) => {
      const lum = rgbLuminance(c.avg[0], c.avg[1], c.avg[2]);
      const sat = rgbSaturation(c.avg[0], c.avg[1], c.avg[2]);
      const share = c.count / totalValid;
      return { avg: c.avg, share, lum, sat };
    })
    .sort((a, b) => b.share - a.share);

  // Pick the most dominant non-pure-black color (so black borders/shadows don't hide an 80% red cover)
  const dominantNonBlack =
    sorted.find((c) => c.lum > 0.08 && c.share >= 0.08) || sorted[0];

  // If the entire cover is nearly pure black, stay crisp black with subtle electric-yellow glow
  if (dominantNonBlack.lum <= 0.06 && dominantNonBlack.sat < 0.2) {
    return DEFAULT_PALETTE;
  }

  // Pick a distinct secondary color (e.g. the 20% white in an 80% red / 20% white album)
  const secondary =
    sorted.find(
      (c) =>
        c !== dominantNonBlack &&
        c.share >= 0.06 &&
        rgbDistance(
          [c.avg[0], c.avg[1], c.avg[2]],
          [dominantNonBlack.avg[0], dominantNonBlack.avg[1], dominantNonBlack.avg[2]],
        ) >= 48,
    ) || dominantNonBlack;

  const pRgb = tuneForBackdrop([
    Math.round(dominantNonBlack.avg[0]),
    Math.round(dominantNonBlack.avg[1]),
    Math.round(dominantNonBlack.avg[2]),
  ]);
  const sRgb = tuneForBackdrop([
    Math.round(secondary.avg[0]),
    Math.round(secondary.avg[1]),
    Math.round(secondary.avg[2]),
  ]);

  const rawPrimaryShare = dominantNonBlack.share;
  const rawSecondaryShare = secondary === dominantNonBlack ? 0 : secondary.share;
  const sum = Math.max(0.01, rawPrimaryShare + rawSecondaryShare);

  return {
    primaryRgb: `${pRgb[0]}, ${pRgb[1]}, ${pRgb[2]}`,
    primaryShare: Math.min(0.92, Math.max(0.35, rawPrimaryShare / sum)),
    secondaryRgb: `${sRgb[0]}, ${sRgb[1]}, ${sRgb[2]}`,
    secondaryShare: Math.min(0.55, Math.max(0, rawSecondaryShare / sum)),
    hasColor: true,
  };
}

/**
 * Extracts proportional dominant colors from an album/track cover using
 * the CORS-safe server artwork proxy.
 */
export function useArtworkPalette(artworkUrl?: string | null): ArtworkPalette {
  const [palette, setPalette] = useState<ArtworkPalette>(() =>
    artworkUrl && paletteCache.has(artworkUrl)
      ? paletteCache.get(artworkUrl)!
      : DEFAULT_PALETTE,
  );

  useEffect(() => {
    const cleanUrl = artworkUrl?.trim();
    if (!cleanUrl) {
      setPalette(DEFAULT_PALETTE);
      return;
    }

    const cached = paletteCache.get(cleanUrl);
    if (cached) {
      setPalette(cached);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const useProxy = cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://');
    img.src = useProxy
      ? `/api/artwork-proxy?url=${encodeURIComponent(cleanUrl)}`
      : cleanUrl;

    img.onload = () => {
      if (cancelled) return;
      try {
        const extracted = extractPaletteFromImage(img);
        paletteCache.set(cleanUrl, extracted);
        setPalette(extracted);
      } catch {
        setPalette(DEFAULT_PALETTE);
      }
    };

    img.onerror = () => {
      if (!cancelled) setPalette(DEFAULT_PALETTE);
    };

    return () => {
      cancelled = true;
    };
  }, [artworkUrl]);

  return palette;
}
