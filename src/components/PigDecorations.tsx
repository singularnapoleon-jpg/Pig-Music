interface PigSvgProps {
  size?: number;
  className?: string;
}

/**
 * Tiny blush-pink pig ears peeking snugly from the top rim of a play button.
 */
export function PigButtonEars({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute -top-[5px] left-1/2 flex w-[76%] -translate-x-1/2 justify-between transition-transform duration-150 group-hover/pig:-translate-y-[0.5px] group-hover/pig:scale-105 ${className}`}
    >
      {/* Left ear */}
      <svg
        width="9"
        height="9"
        viewBox="0 0 16 16"
        fill="none"
        className="-rotate-[16deg]"
      >
        <path
          d="M2.5 14C1.2 9.5 2.4 3.5 5.4 2.2C8.4 0.9 12.6 5.2 13.8 11.4L2.5 14Z"
          fill="#F596B7"
          stroke="#E0759A"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M4.8 11.8C4.1 9 4.7 5.5 6.3 4.8C7.8 4.2 10.1 6.7 10.8 10.4L4.8 11.8Z"
          fill="#FCD5E2"
        />
      </svg>
      {/* Right ear */}
      <svg
        width="9"
        height="9"
        viewBox="0 0 16 16"
        fill="none"
        className="rotate-[16deg]"
      >
        <path
          d="M13.5 14C14.8 9.5 13.6 3.5 10.6 2.2C7.6 0.9 3.4 5.2 2.2 11.4L13.5 14Z"
          fill="#F596B7"
          stroke="#E0759A"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <path
          d="M11.2 11.8C11.9 9 11.3 5.5 9.7 4.8C8.2 4.2 5.9 6.7 5.2 10.4L11.2 11.8Z"
          fill="#FCD5E2"
        />
      </svg>
    </span>
  );
}

/**
 * Circular pig vinyl record grooves + tiny orbiting pig face accent that spins smoothly
 * inside the solid pink play button while music is playing (pauses in place without snapping).
 */
export function PigRecordSpinner({ spinning }: { spinning: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-full pig-record-spin ${
        spinning ? '' : 'pig-record-paused opacity-70'
      }`}
    >
      <svg
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        {/* Subtle espresso vinyl grooves carved across the pink disc */}
        <circle cx="20" cy="20" r="17.2" stroke="#3A1D23" strokeOpacity="0.34" strokeWidth="1.2" />
        <circle cx="20" cy="20" r="14.3" stroke="#3A1D23" strokeOpacity="0.22" strokeWidth="0.9" strokeDasharray="18 7" />
        <circle cx="20" cy="20" r="11.6" stroke="#FCD5E2" strokeOpacity="0.55" strokeWidth="0.9" strokeDasharray="12 10" />
        {/* Soft vinyl sheen arcs */}
        <path
          d="M8.5 13A13.5 13.5 0 0 1 16 7.4"
          stroke="#FFE8F0"
          strokeOpacity="0.7"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <path
          d="M31.5 27A13.5 13.5 0 0 1 24 32.6"
          stroke="#FFE8F0"
          strokeOpacity="0.55"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        {/* Tiny orbiting pig snout badge along the vinyl rim so the spin is unmistakable */}
        <ellipse cx="20" cy="5.6" rx="3.4" ry="2.3" fill="#FCD5E2" stroke="#4A252B" strokeWidth="0.7" />
        <circle cx="18.9" cy="5.6" r="0.55" fill="#4A252B" />
        <circle cx="21.1" cy="5.6" r="0.55" fill="#4A252B" />
        {/* Tiny opposite hoof/heart notch for balanced vinyl rotation */}
        <circle cx="20" cy="34.4" r="1.4" fill="#4A252B" fillOpacity="0.55" />
      </svg>
    </span>
  );
}

/**
 * Clean, earless pig-themed Previous / Replay icon (soft rounded arrow + bar with tiny pink snout accent).
 */
export function PigSkipBackIcon({ size = 20, className = '' }: PigSvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Vertical skip bar */}
      <rect x="4.5" y="5.5" width="2.4" height="13" rx="1.2" fill="currentColor" />
      {/* Soft rounded back arrow */}
      <path
        d="M8.6 11.25C7.95 11.62 7.95 12.55 8.6 12.92L17.4 18C18.35 18.54 19.55 17.86 19.55 16.75V7.42C19.55 6.31 18.35 5.63 17.4 6.17L8.6 11.25Z"
        fill="currentColor"
      />
      {/* Clean blush-pink snout pill + subtle nostrils */}
      <ellipse cx="15.35" cy="12.1" rx="2.35" ry="1.65" fill="#F596B7" />
      <circle cx="14.55" cy="12.1" r="0.45" fill="#2A1614" />
      <circle cx="16.15" cy="12.1" r="0.45" fill="#2A1614" />
    </svg>
  );
}

/**
 * Clean, earless pig-themed Next / Skip icon (soft rounded arrow + bar with tiny pink snout accent).
 */
export function PigSkipForwardIcon({ size = 20, className = '' }: PigSvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Vertical skip bar */}
      <rect x="17.1" y="5.5" width="2.4" height="13" rx="1.2" fill="currentColor" />
      {/* Soft rounded forward arrow */}
      <path
        d="M15.4 11.25C16.05 11.62 16.05 12.55 15.4 12.92L6.6 18C5.65 18.54 4.45 17.86 4.45 16.75V7.42C4.45 6.31 5.65 5.63 6.6 6.17L15.4 11.25Z"
        fill="currentColor"
      />
      {/* Clean blush-pink snout pill + subtle nostrils */}
      <ellipse cx="8.65" cy="12.1" rx="2.35" ry="1.65" fill="#F596B7" />
      <circle cx="7.85" cy="12.1" r="0.45" fill="#2A1614" />
      <circle cx="9.45" cy="12.1" r="0.45" fill="#2A1614" />
    </svg>
  );
}

/**
 * Charming studio pig wearing warm cocoa-bronze headphones.
 */
export function PigHeadphones({ size = 64, className = '' }: PigSvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Headphone arc */}
      <path
        d="M21 50C21 29 33 17 48 17C63 17 75 29 75 50"
        stroke="#8C624F"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M24 47C24 30 34.5 20 48 20C61.5 20 72 30 72 47"
        stroke="#B68771"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Ears */}
      <path
        d="M28 40L21 23L39 30"
        fill="#E07B9D"
        stroke="#2E1B16"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M29 36L25 27L35 31" fill="#F9C4D6" />
      <path
        d="M68 40L75 23L57 30"
        fill="#E07B9D"
        stroke="#2E1B16"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M67 36L71 27L61 31" fill="#F9C4D6" />
      {/* Round chubby face */}
      <ellipse cx="48" cy="54" rx="26" ry="23" fill="#F28FB0" stroke="#2E1B16" strokeWidth="2" />
      {/* Rosy cheeks */}
      <ellipse cx="32" cy="59" rx="4.8" ry="3" fill="#FFABC7" opacity="0.7" />
      <ellipse cx="64" cy="59" rx="4.8" ry="3" fill="#FFABC7" opacity="0.7" />
      {/* Happy curved eyes */}
      <path
        d="M35.5 47.5C36.8 44.5 40.2 44.5 41.5 47.5"
        stroke="#2A1814"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M54.5 47.5C55.8 44.5 59.2 44.5 60.5 47.5"
        stroke="#2A1814"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Iconic oval snout */}
      <ellipse cx="48" cy="59.5" rx="11.5" ry="8" fill="#FBD0DE" stroke="#D97C9C" strokeWidth="1.4" />
      <ellipse cx="43.8" cy="59.5" rx="2.2" ry="3.2" fill="#4A252B" />
      <ellipse cx="52.2" cy="59.5" rx="2.2" ry="3.2" fill="#4A252B" />
      {/* Headphone ear cups */}
      <rect x="14" y="46" width="12" height="22" rx="6" fill="#4A3229" stroke="#241511" strokeWidth="2" />
      <rect x="17" y="50" width="4" height="14" rx="2" fill="#B68771" opacity="0.7" />
      <rect x="70" y="46" width="12" height="22" rx="6" fill="#4A3229" stroke="#241511" strokeWidth="2" />
      <rect x="75" y="50" width="4" height="14" rx="2" fill="#B68771" opacity="0.7" />
      {/* Little floating music note */}
      <path
        d="M78 24V13L87 10V21"
        stroke="#F9C4D6"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="75.5" cy="24.5" r="2.8" fill="#F28FB0" />
      <circle cx="84.5" cy="21.5" r="2.8" fill="#F28FB0" />
    </svg>
  );
}

/**
 * Little blush pig peeking above a vinyl record (great for History, Empty states, and Player dock).
 */
export function PigVinyl({ size = 56, className = '' }: PigSvgProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Peeking ears */}
      <path d="M27 28L22 14L35 20" fill="#E07B9D" stroke="#2A1814" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M53 28L58 14L45 20" fill="#E07B9D" stroke="#2A1814" strokeWidth="1.6" strokeLinejoin="round" />
      {/* Peeking head */}
      <ellipse cx="40" cy="34" rx="17" ry="14" fill="#F28FB0" stroke="#2A1814" strokeWidth="1.6" />
      <circle cx="33.5" cy="30" r="1.9" fill="#2A1814" />
      <circle cx="46.5" cy="30" r="1.9" fill="#2A1814" />
      <ellipse cx="40" cy="35.5" rx="7.2" ry="4.8" fill="#FBD0DE" />
      <ellipse cx="37.4" cy="35.5" rx="1.4" ry="2" fill="#4A252B" />
      <ellipse cx="42.6" cy="35.5" rx="1.4" ry="2" fill="#4A252B" />
      {/* Espresso vinyl record foreground */}
      <circle cx="40" cy="54" r="22" fill="#2D1D18" stroke="#F28FB0" strokeOpacity="0.45" strokeWidth="1.6" />
      <circle cx="40" cy="54" r="16" stroke="#4D332B" strokeWidth="1.2" />
      <circle cx="40" cy="54" r="11.5" stroke="#4D332B" strokeWidth="1" />
      <circle cx="40" cy="54" r="7.5" fill="#F28FB0" />
      <circle cx="40" cy="54" r="2.2" fill="#241612" />
      {/* Little hooves resting on record edge */}
      <ellipse cx="27" cy="40" rx="4.2" ry="3.2" fill="#F9C4D6" stroke="#2A1814" strokeWidth="1.4" />
      <ellipse cx="53" cy="40" rx="4.2" ry="3.2" fill="#F9C4D6" stroke="#2A1814" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * Tiny peeking pig with curly tail sitting cleanly on a section divider or shelf.
 */
export function PigSilhouetteTiny({ size = 34, className = '' }: PigSvgProps) {
  return (
    <svg
      width={size}
      height={Math.round(size * 0.72)}
      viewBox="0 0 50 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Curly tail */}
      <path
        d="M9 19C5 18 4 13 7 12C9.5 11 10.5 14.5 8 16"
        stroke="#F28FB0"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Chubby body */}
      <ellipse cx="25" cy="21" rx="16" ry="11.5" fill="#F28FB0" />
      {/* Ears */}
      <path d="M31 12L34 5L38 11" fill="#E07B9D" />
      <path d="M35 12L40 6L41 13" fill="#F9C4D6" />
      {/* Snout */}
      <ellipse cx="42" cy="21.5" rx="4.2" ry="3.6" fill="#FBD0DE" />
      <circle cx="41" cy="21.2" r="0.85" fill="#4A252B" />
      <circle cx="43.2" cy="21.2" r="0.85" fill="#4A252B" />
      {/* Eye */}
      <circle cx="35.5" cy="17.5" r="1.4" fill="#2A1814" />
      {/* Tiny hooves */}
      <rect x="16" y="29" width="4.5" height="5" rx="2" fill="#4A2C24" />
      <rect x="29" y="29" width="4.5" height="5" rx="2" fill="#4A2C24" />
    </svg>
  );
}

/**
 * Tiny piglet peeking up over the top border of a bar or panel.
 */
export function PigPeeker({ className = '' }: { className?: string }) {
  return (
    <svg
      width="44"
      height="24"
      viewBox="0 0 44 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M11 12L8 3L17 7.5" fill="#E07B9D" stroke="#231316" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M33 12L36 3L27 7.5" fill="#E07B9D" stroke="#231316" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M9 24C9 14.5 14.5 9 22 9C29.5 9 35 14.5 35 24Z" fill="#F28FB0" stroke="#231316" strokeWidth="1.2" />
      <circle cx="17.5" cy="15.5" r="1.5" fill="#2A1814" />
      <circle cx="26.5" cy="15.5" r="1.5" fill="#2A1814" />
      <ellipse cx="22" cy="19.5" rx="5" ry="3.2" fill="#FBD0DE" />
      <ellipse cx="20.2" cy="19.5" rx="0.95" ry="1.35" fill="#4A252B" />
      <ellipse cx="23.8" cy="19.5" rx="0.95" ry="1.35" fill="#4A252B" />
      {/* Tiny paws */}
      <ellipse cx="9" cy="22.5" rx="3.5" ry="2.4" fill="#F9C4D6" stroke="#231316" strokeWidth="1" />
      <ellipse cx="35" cy="22.5" rx="3.5" ry="2.4" fill="#F9C4D6" stroke="#231316" strokeWidth="1" />
    </svg>
  );
}

/**
 * Waving pirate flag symbol (no pole) bearing a blush-pink pig skull with an eyepatch and crossed bones.
 */
export function PigPirateFlag({ size = 24, className = '' }: PigSvgProps) {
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
      {/* Waving espresso-black Jolly Roger flag */}
      <path
        d="M3 8.2C9.2 6 16.4 10.6 22.8 8.6C25.9 7.6 27.9 8.1 29.2 9.1V24.6C27.2 23.5 24.9 23.2 22.1 24.2C16.2 26.3 9.4 21.8 3 23.8V8.2Z"
        fill="#1F120F"
        stroke="#F28FB0"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Crossed bones behind the pig head */}
      <path
        d="M10.2 12.6L22.2 20M22.2 12.6L10.2 20"
        stroke="#F5DDE4"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="9.9" cy="12.4" r="1.15" fill="#F5DDE4" />
      <circle cx="22.5" cy="20.2" r="1.15" fill="#F5DDE4" />
      <circle cx="22.5" cy="12.4" r="1.15" fill="#F5DDE4" />
      <circle cx="9.9" cy="20.2" r="1.15" fill="#F5DDE4" />
      {/* Pig skull ears */}
      <path d="M12.2 14.3L11.1 11.1L14.4 12.8" fill="#E07B9D" stroke="#1F120F" strokeWidth="0.65" strokeLinejoin="round" />
      <path d="M20.2 14.3L21.3 11.1L18 12.8" fill="#E07B9D" stroke="#1F120F" strokeWidth="0.65" strokeLinejoin="round" />
      {/* Pig head */}
      <ellipse cx="16.2" cy="16.2" rx="4.8" ry="4" fill="#F28FB0" stroke="#1F120F" strokeWidth="0.75" />
      {/* Eyepatch strap + patch */}
      <path d="M11.8 14.4L20.6 15.9" stroke="#1F120F" strokeWidth="1.1" strokeLinecap="round" />
      <ellipse cx="14.1" cy="14.9" rx="1.4" ry="1.25" fill="#1F120F" />
      {/* Right eye */}
      <circle cx="18.4" cy="15.3" r="0.8" fill="#1F120F" />
      {/* Snout */}
      <ellipse cx="16.2" cy="17.5" rx="2.2" ry="1.45" fill="#FBD0DE" />
      <circle cx="15.5" cy="17.5" r="0.42" fill="#4A252B" />
      <circle cx="16.9" cy="17.5" r="0.42" fill="#4A252B" />
    </svg>
  );
}

/**
 * Cozy pair of brown and pink pigs sitting side by side for the bottom-left sidebar.
 */
export function BrownAndPinkPigs({
  width = 112,
  className = '',
}: {
  width?: number;
  className?: string;
}) {
  const height = Math.round(width * 0.54);
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 124 66"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Subtle ground shadow */}
      <ellipse cx="62" cy="60.5" rx="50" ry="3.5" fill="#120B09" opacity="0.5" />

      {/* === LEFT: Chocolate-Brown Pig === */}
      {/* Curly tail */}
      <path
        d="M13 42C7.5 41 6.5 34.5 10.5 33.5C13.5 32.8 14.2 36.8 11.2 38"
        stroke="#8C5944"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Back ear */}
      <path d="M26 26L21 12L35 19" fill="#5D3729" stroke="#241410" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M26.5 22.5L23.8 15.8L31.5 19.8" fill="#B97C6A" />
      {/* Front ear */}
      <path d="M47 26L53 12L39 19" fill="#5D3729" stroke="#241410" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M46.5 22.5L49.2 15.8L41.5 19.8" fill="#B97C6A" />
      {/* Chubby brown body */}
      <ellipse cx="36" cy="40" rx="22" ry="18" fill="#7D4F3C" stroke="#241410" strokeWidth="1.9" />
      {/* Soft warm tummy highlight */}
      <ellipse cx="36" cy="47" rx="13" ry="8" fill="#8E5D48" opacity="0.55" />
      {/* Tiny brown hooves */}
      <rect x="24" y="53" width="7" height="7" rx="3.5" fill="#46281E" stroke="#241410" strokeWidth="1.3" />
      <rect x="41" y="53" width="7" height="7" rx="3.5" fill="#46281E" stroke="#241410" strokeWidth="1.3" />
      {/* Rosy cheeks */}
      <ellipse cx="24" cy="40" rx="3.8" ry="2.2" fill="#E692A8" opacity="0.5" />
      <ellipse cx="48" cy="40" rx="3.8" ry="2.2" fill="#E692A8" opacity="0.5" />
      {/* Happy eyes */}
      <circle cx="28" cy="33.5" r="2.2" fill="#231310" />
      <circle cx="28.7" cy="32.7" r="0.7" fill="#FBF0F2" />
      <circle cx="44" cy="33.5" r="2.2" fill="#231310" />
      <circle cx="44.7" cy="32.7" r="0.7" fill="#FBF0F2" />
      {/* Snout */}
      <ellipse cx="36" cy="40.5" rx="8.6" ry="5.8" fill="#B87E6B" stroke="#5A3427" strokeWidth="1.3" />
      <ellipse cx="32.8" cy="40.5" rx="1.6" ry="2.3" fill="#3B1E17" />
      <ellipse cx="39.2" cy="40.5" rx="1.6" ry="2.3" fill="#3B1E17" />

      {/* === RIGHT: Blush-Pink Pig === */}
      {/* Curly tail */}
      <path
        d="M111 42C116.5 41 117.5 34.5 113.5 33.5C110.5 32.8 109.8 36.8 112.8 38"
        stroke="#F596B7"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Left ear */}
      <path d="M77 26L71 12L85 19" fill="#E07B9D" stroke="#241410" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M77.5 22.5L74.8 15.8L82.5 19.8" fill="#FCD5E2" />
      {/* Right ear */}
      <path d="M98 26L103 12L89 19" fill="#E07B9D" stroke="#241410" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M97.5 22.5L100.2 15.8L92.5 19.8" fill="#FCD5E2" />
      {/* Chubby pink body */}
      <ellipse cx="88" cy="40" rx="22" ry="18" fill="#F596B7" stroke="#241410" strokeWidth="1.9" />
      {/* Soft cream-pink tummy highlight */}
      <ellipse cx="88" cy="47" rx="13" ry="8" fill="#FFB8D0" opacity="0.5" />
      {/* Tiny hooves */}
      <rect x="76" y="53" width="7" height="7" rx="3.5" fill="#7D493D" stroke="#241410" strokeWidth="1.3" />
      <rect x="93" y="53" width="7" height="7" rx="3.5" fill="#7D493D" stroke="#241410" strokeWidth="1.3" />
      {/* Rosy cheeks */}
      <ellipse cx="76" cy="40" rx="3.8" ry="2.2" fill="#FF7EA9" opacity="0.45" />
      <ellipse cx="100" cy="40" rx="3.8" ry="2.2" fill="#FF7EA9" opacity="0.45" />
      {/* Happy curved eyes */}
      <path d="M78 33.8C79.2 31.2 82.2 31.2 83.4 33.8" stroke="#231316" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M92.6 33.8C93.8 31.2 96.8 31.2 98 33.8" stroke="#231316" strokeWidth="2.2" strokeLinecap="round" />
      {/* Snout */}
      <ellipse cx="88" cy="40.5" rx="8.6" ry="5.8" fill="#FCD5E2" stroke="#D97598" strokeWidth="1.3" />
      <ellipse cx="84.8" cy="40.5" rx="1.6" ry="2.3" fill="#4A252B" />
      <ellipse cx="91.2" cy="40.5" rx="1.6" ry="2.3" fill="#4A252B" />

      {/* Little heart floating softly between the two pigs */}
      <path
        d="M62 21.5C62 19.6 60.4 18.2 58.7 18.2C57.5 18.2 56.5 18.9 56 19.8C55.5 18.9 54.5 18.2 53.3 18.2C51.6 18.2 50 19.6 50 21.5C50 24.4 53.6 26.8 56 28.8C58.4 26.8 62 24.4 62 21.5Z"
        transform="translate(6 -2)"
        fill="#F596B7"
        opacity="0.92"
      />
    </svg>
  );
}

