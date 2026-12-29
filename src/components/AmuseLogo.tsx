interface CantoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Ultra-sleek CANTO geometric brand mark:
 * A precision flat-cut monochrome "C" aperture paired with a single
 * electric-yellow sound bar — minimal, balanced, and sharp at any scale.
 */
export function CantoMark({ size = 20, className = '' }: CantoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Crisp flat-terminal geometric open "C" arc */}
      <path
        d="M 21.8 9.2 A 9.2 9.2 0 1 0 21.8 22.8"
        stroke="#FAFAFA"
        strokeWidth="2.6"
        strokeLinecap="butt"
      />
      {/* Single precision electric-yellow vertical tone bar in the aperture */}
      <rect x="21.2" y="12.2" width="2.6" height="7.6" rx="0.5" fill="#FFD400" />
    </svg>
  );
}

interface CantoLogoProps {
  showWordmark?: boolean;
  iconBoxSize?: number;
}

export function CantoLogo({ showWordmark = true, iconBoxSize = 30 }: CantoLogoProps) {
  const markSize = Math.round(iconBoxSize * 0.72);
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        style={{ width: iconBoxSize, height: iconBoxSize }}
        className="relative flex shrink-0 items-center justify-center rounded-[7px] border border-white/[0.16] bg-[#070709]"
      >
        <CantoMark size={markSize} />
      </span>
      {showWordmark && (
        <span className="hidden font-display text-[13px] font-semibold tracking-[0.32em] text-white sm:inline">
          CANTO
        </span>
      )}
    </span>
  );
}

// Legacy alias kept to avoid breaking any external imports
export const AmusePrismMark = CantoMark;
export const AmuseLogo = CantoLogo;
