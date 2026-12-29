interface CantoMarkProps {
  size?: number;
  className?: string;
}

/**
 * Stylized minimalist pig brand mark in warm blush-pink and roasted cocoa-brown.
 * Clean geometric silhouette with floppy ears and iconic two-nostril snout.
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
      {/* Left & right geometric ears */}
      <path d="M7.5 11.5L5.2 5.4L12.1 8.4" fill="#E07B9D" stroke="#231316" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M24.5 11.5L26.8 5.4L19.9 8.4" fill="#E07B9D" stroke="#231316" strokeWidth="1.2" strokeLinejoin="round" />
      {/* Soft blush head contour */}
      <ellipse cx="16" cy="17.5" rx="10.8" ry="9.4" fill="#F28FB0" />
      {/* Tiny expressive eyes */}
      <circle cx="11.6" cy="14.2" r="1.4" fill="#2A1814" />
      <circle cx="20.4" cy="14.2" r="1.4" fill="#2A1814" />
      {/* Iconic oval snout */}
      <ellipse cx="16" cy="19.9" rx="5.5" ry="3.7" fill="#FBD0DE" />
      <ellipse cx="14.0" cy="19.9" rx="1.1" ry="1.55" fill="#4A252B" />
      <ellipse cx="18.0" cy="19.9" rx="1.1" ry="1.55" fill="#4A252B" />
    </svg>
  );
}

interface CantoLogoProps {
  showWordmark?: boolean;
  iconBoxSize?: number;
}

export function CantoLogo({ showWordmark = true, iconBoxSize = 32 }: CantoLogoProps) {
  const markSize = Math.round(iconBoxSize * 0.8);
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        style={{ width: iconBoxSize, height: iconBoxSize }}
        className="relative flex shrink-0 items-center justify-center rounded-[10px] border border-[#F28FB0]/30 bg-[#2E1D17] shadow-inner"
      >
        <CantoMark size={markSize} />
      </span>
      {showWordmark && (
        <span className="hidden font-display text-[13px] font-bold tracking-[0.2em] text-[#FBF0F2] sm:inline">
          SWINESONG
        </span>
      )}
    </span>
  );
}

// Legacy alias kept to avoid breaking any external imports
export const AmusePrismMark = CantoMark;
export const AmuseLogo = CantoLogo;
