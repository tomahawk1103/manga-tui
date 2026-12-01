import type { AnimeTheme } from "../types/mangora";

interface AnimeBackdropArtProps {
  theme: AnimeTheme;
  className?: string;
}

export function AnimeBackdropArt({ theme, className = "" }: AnimeBackdropArtProps) {
  if (theme === "sakura") {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
      >
        <svg
          viewBox="0 0 1200 420"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          <defs>
            <linearGradient id="sakuraSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff1f5" />
              <stop offset="55%" stopColor="#ffe4ec" />
              <stop offset="100%" stopColor="#fce7f3" />
            </linearGradient>
            <radialGradient id="sakuraSun" cx="68%" cy="42%" r="36%">
              <stop offset="0%" stopColor="#fda4af" stopOpacity="0.55" />
              <stop offset="60%" stopColor="#fb7185" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="1200" height="420" fill="url(#sakuraSky)" />
          <circle cx="820" cy="175" r="220" fill="url(#sakuraSun)" />
          <circle
            cx="820"
            cy="170"
            r="68"
            fill="#fb7185"
            fillOpacity="0.28"
            stroke="#db2777"
            strokeOpacity="0.25"
            strokeWidth="1.5"
          />

          {/* Distant Mount Fuji */}
          <path
            d="M470 420 Q670 325 775 205 Q805 182 820 185 Q835 182 865 205 Q970 325 1170 420 Z"
            fill="#9d174d"
            fillOpacity="0.14"
          />
          <path
            d="M777 205 Q805 182 820 185 Q835 182 863 205 L848 218 L830 208 L820 222 L810 208 L792 218 Z"
            fill="#ffffff"
            fillOpacity="0.72"
          />

          {/* Soft hills */}
          <path
            d="M0 375 Q260 315 540 375 Q820 420 1200 350 L1200 420 L0 420 Z"
            fill="#be185d"
            fillOpacity="0.1"
          />

          {/* Right Torii gate silhouette */}
          <g fill="#2a1521" fillOpacity="0.2">
            <path d="M982 246 Q1040 258 1098 246 L1094 256 Q1040 264 986 256 Z" />
            <rect x="992" y="260" width="96" height="7" rx="2" />
            <rect x="1002" y="276" width="76" height="5" rx="1" />
            <rect x="1008" y="255" width="9" height="125" />
            <rect x="1063" y="255" width="9" height="125" />
            <rect x="1037" y="265" width="6" height="14" />
          </g>

          {/* Left sakura branch silhouette */}
          <g fill="#2a1521" fillOpacity="0.2">
            <path d="M0 78 Q95 92 175 56 Q135 88 96 102 Q145 112 192 106 Q125 126 0 116 Z" />
          </g>

          {/* Cherry blossom clusters */}
          <g fill="#f472b6" fillOpacity="0.48">
            <circle cx="72" cy="54" r="14" />
            <circle cx="105" cy="70" r="18" />
            <circle cx="145" cy="52" r="12" />
            <circle cx="176" cy="76" r="11" />
            <circle cx="52" cy="88" r="13" />
            <circle cx="1110" cy="48" r="14" />
            <circle cx="1146" cy="64" r="16" />
          </g>
          <g fill="#fbcfe8" fillOpacity="0.78">
            <circle cx="88" cy="62" r="8" />
            <circle cx="128" cy="64" r="9" />
            <circle cx="164" cy="60" r="7" />
            <circle cx="1128" cy="54" r="8" />
          </g>

          {/* Floating petals */}
          <g className="sakura-petal-float" fill="#ec4899" fillOpacity="0.52">
            <ellipse cx="260" cy="74" rx="7" ry="3.8" transform="rotate(-24 260 74)" />
            <ellipse cx="420" cy="112" rx="6" ry="3.2" transform="rotate(18 420 112)" />
            <ellipse cx="610" cy="65" rx="6.5" ry="3.5" transform="rotate(-14 610 65)" />
            <ellipse cx="940" cy="88" rx="7" ry="3.8" transform="rotate(32 940 88)" />
            <ellipse cx="1040" cy="145" rx="5.5" ry="3" transform="rotate(-38 1040 145)" />
          </g>
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      <svg
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="cyberSky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#080910" />
            <stop offset="55%" stopColor="#121426" />
            <stop offset="100%" stopColor="#1c0d1f" />
          </linearGradient>
          <radialGradient id="cyberGlow" cx="76%" cy="32%" r="48%">
            <stop offset="0%" stopColor="#ff2a6d" stopOpacity="0.34" />
            <stop offset="48%" stopColor="#00f0ff" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#090a10" stopOpacity="0" />
          </radialGradient>
          <pattern id="cyberGrid" width="44" height="44" patternUnits="userSpaceOnUse">
            <path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke="#00f0ff"
              strokeWidth="0.8"
              strokeOpacity="0.12"
            />
          </pattern>
        </defs>

        <rect width="1200" height="420" fill="url(#cyberSky)" />
        <rect width="1200" height="420" fill="url(#cyberGrid)" />
        <rect width="1200" height="420" fill="url(#cyberGlow)" />

        {/* Diagonal Edgerunners slash accent */}
        <polygon points="880,0 920,0 760,420 720,420" fill="#fcee0a" fillOpacity="0.09" />
        <polygon points="935,0 950,0 790,420 775,420" fill="#00f0ff" fillOpacity="0.14" />

        {/* Night City skyline silhouettes */}
        <g fill="#05060b" fillOpacity="0.85">
          <rect x="640" y="210" width="54" height="210" />
          <rect x="704" y="150" width="68" height="270" />
          <rect x="782" y="185" width="46" height="235" />
          <rect x="838" y="110" width="84" height="310" />
          <rect x="932" y="168" width="58" height="252" />
          <rect x="1000" y="128" width="76" height="292" />
          <rect x="1086" y="192" width="62" height="228" />
        </g>

        {/* Neon building strips */}
        <g>
          <rect x="712" y="164" width="6" height="90" fill="#00f0ff" fillOpacity="0.55" />
          <rect x="848" y="126" width="64" height="4" fill="#fcee0a" fillOpacity="0.7" />
          <rect x="848" y="142" width="42" height="4" fill="#ff2a6d" fillOpacity="0.7" />
          <rect x="1012" y="144" width="8" height="120" fill="#ff2a6d" fillOpacity="0.6" />
          <rect x="1044" y="164" width="18" height="4" fill="#00f0ff" fillOpacity="0.65" />
        </g>

        {/* HUD crosshair */}
        <g stroke="#fcee0a" strokeOpacity="0.35" strokeWidth="1.5" fill="none">
          <circle cx="1038" cy="82" r="24" />
          <line x1="1004" y1="82" x2="1072" y2="82" />
          <line x1="1038" y1="48" x2="1038" y2="116" />
        </g>
      </svg>
    </div>
  );
}
