import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

const FALLBACK_COVER = '/src/assets/images/pig_cover_fallback_1798554818059.jpg';

interface ArtworkImageProps {
  src?: string;
  alt: string;
  className?: string;
  accentColor?: string;
  cropScale?: boolean;
  iconSize?: number;
}

export function ArtworkImage({
  src,
  alt,
  className = '',
  accentColor = '#34221D',
  cropScale = false,
  iconSize = 22,
}: ArtworkImageProps) {
  const [failed, setFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    if (fallbackFailed) {
      return (
        <div
          className={`flex items-center justify-center overflow-hidden ${className}`}
          style={{
            background: `linear-gradient(135deg, ${accentColor} 0%, #221612 100%)`,
          }}
          role="img"
          aria-label={alt}
        >
          <Disc3 size={iconSize} className="text-[#EE8AAE]/65" aria-hidden="true" />
        </div>
      );
    }
    return (
      <div className={`relative overflow-hidden bg-[#281A16] ${className}`}>
        <img
          src={FALLBACK_COVER}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFallbackFailed(true)}
          className="h-full w-full object-cover opacity-90"
        />
        {accentColor && accentColor !== '#34221D' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 mix-blend-soft-light opacity-55"
            style={{
              background: `linear-gradient(135deg, ${accentColor} 0%, transparent 72%)`,
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#281A16] ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover transition-transform duration-300 ${
          cropScale ? 'scale-[1.1]' : ''
        }`}
      />
    </div>
  );
}

