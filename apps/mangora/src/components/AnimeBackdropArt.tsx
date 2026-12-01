import type { AnimeTheme } from "../types/mangora";

interface AnimeBackdropArtProps {
  theme: AnimeTheme;
  className?: string;
  animated?: boolean;
}

type Tone = "cyan" | "magenta" | "yellow";

const CYBER_TONES: Record<Tone, string> = {
  cyan: "#2de2e6",
  magenta: "#ff2e88",
  yellow: "#fcee0a",
};

const PETAL_PATH =
  "M0 -4.2 C0.9 -5.6 2 -6.4 3 -6.2 C5.6 -5.6 6.2 -1.2 4.6 2.2 C3.4 4.7 1.4 6.2 0 6.8 C-1.4 6.2 -3.4 4.7 -4.6 2.2 C-6.2 -1.2 -5.6 -5.6 -3 -6.2 C-2 -6.4 -0.9 -5.6 0 -4.2 Z";

interface Petal {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  dur: number;
  delay: number;
  deep: boolean;
}

const SAKURA_PETALS: Petal[] = [
  { x: 120, y: -10, scale: 1.0, rotate: -20, dur: 13, delay: -2, deep: false },
  { x: 240, y: 30, scale: 0.8, rotate: 15, dur: 11, delay: -7, deep: true },
  { x: 360, y: -20, scale: 1.15, rotate: 40, dur: 15, delay: -4, deep: false },
  { x: 480, y: 60, scale: 0.7, rotate: -35, dur: 10, delay: -9, deep: true },
  { x: 590, y: 0, scale: 0.95, rotate: 10, dur: 14, delay: -1, deep: false },
  { x: 700, y: 40, scale: 0.75, rotate: -10, dur: 12, delay: -11, deep: true },
  { x: 820, y: -15, scale: 1.1, rotate: 25, dur: 16, delay: -6, deep: false },
  { x: 930, y: 20, scale: 0.85, rotate: -45, dur: 11.5, delay: -3, deep: true },
  { x: 1040, y: -5, scale: 1.0, rotate: 30, dur: 13.5, delay: -8, deep: false },
  { x: 1150, y: 50, scale: 0.7, rotate: -25, dur: 10.5, delay: -5, deep: true },
  { x: 300, y: 90, scale: 0.6, rotate: 5, dur: 12.5, delay: -10, deep: true },
  { x: 1000, y: 100, scale: 0.65, rotate: -15, dur: 14.5, delay: -12, deep: false },
  { x: 60, y: 20, scale: 0.9, rotate: 50, dur: 15.5, delay: -13, deep: false },
  { x: 650, y: 110, scale: 0.55, rotate: -30, dur: 11, delay: -4.5, deep: true },
];

interface RainDrop {
  x: number;
  len: number;
  dur: number;
  delay: number;
  tone: Tone;
}

const CYBER_RAIN: RainDrop[] = [
  { x: 20, len: 30, dur: 2.2, delay: -0.4, tone: "cyan" },
  { x: 60, len: 22, dur: 1.8, delay: -1.3, tone: "cyan" },
  { x: 130, len: 38, dur: 2.9, delay: -2.1, tone: "magenta" },
  { x: 205, len: 26, dur: 2.0, delay: -0.9, tone: "cyan" },
  { x: 270, len: 34, dur: 2.6, delay: -1.7, tone: "cyan" },
  { x: 340, len: 20, dur: 1.6, delay: -0.2, tone: "yellow" },
  { x: 410, len: 40, dur: 3.1, delay: -2.6, tone: "cyan" },
  { x: 470, len: 24, dur: 1.9, delay: -1.1, tone: "magenta" },
  { x: 520, len: 30, dur: 2.4, delay: -0.6, tone: "cyan" },
  { x: 545, len: 18, dur: 1.5, delay: -1.4, tone: "cyan" },
  { x: 610, len: 36, dur: 2.8, delay: -2.3, tone: "magenta" },
  { x: 680, len: 28, dur: 2.1, delay: -0.3, tone: "cyan" },
  { x: 745, len: 42, dur: 3.2, delay: -1.9, tone: "cyan" },
  { x: 800, len: 22, dur: 1.7, delay: -0.8, tone: "yellow" },
  { x: 860, len: 32, dur: 2.5, delay: -2.0, tone: "magenta" },
  { x: 925, len: 26, dur: 2.0, delay: -1.5, tone: "cyan" },
  { x: 985, len: 38, dur: 2.9, delay: -0.5, tone: "cyan" },
  { x: 1040, len: 20, dur: 1.6, delay: -1.2, tone: "magenta" },
  { x: 1100, len: 34, dur: 2.7, delay: -2.4, tone: "cyan" },
  { x: 1160, len: 24, dur: 1.9, delay: -0.7, tone: "cyan" },
  { x: 1210, len: 28, dur: 2.3, delay: -1.6, tone: "cyan" },
  { x: 1250, len: 36, dur: 2.8, delay: -0.1, tone: "magenta" },
];

interface Mote {
  x: number;
  y: number;
  size: number;
  dur: number;
  delay: number;
  tone: Tone;
}

const CYBER_MOTES: Mote[] = [
  { x: 90, y: 400, size: 3, dur: 9, delay: -1, tone: "cyan" },
  { x: 180, y: 360, size: 4, dur: 11, delay: -6, tone: "magenta" },
  { x: 300, y: 420, size: 2.5, dur: 8, delay: -3, tone: "yellow" },
  { x: 420, y: 380, size: 3.5, dur: 10, delay: -8, tone: "cyan" },
  { x: 520, y: 410, size: 3, dur: 12, delay: -2, tone: "magenta" },
  { x: 640, y: 350, size: 4.5, dur: 9.5, delay: -5, tone: "cyan" },
  { x: 700, y: 400, size: 2.5, dur: 7.5, delay: -4, tone: "yellow" },
  { x: 780, y: 370, size: 3.5, dur: 10.5, delay: -9, tone: "magenta" },
  { x: 880, y: 420, size: 3, dur: 8.5, delay: -7, tone: "cyan" },
  { x: 960, y: 390, size: 4, dur: 11.5, delay: -1.5, tone: "yellow" },
  { x: 1060, y: 360, size: 3, dur: 9, delay: -10, tone: "magenta" },
  { x: 1140, y: 410, size: 3.5, dur: 12, delay: -3.5, tone: "cyan" },
];

interface CyberWindow {
  x: number;
  y: number;
  tone: Tone;
  dur: number;
  delay: number;
}

const CYBER_WINDOWS: CyberWindow[] = [
  { x: 652, y: 236, tone: "yellow", dur: 7, delay: -1 },
  { x: 670, y: 268, tone: "cyan", dur: 9, delay: -4 },
  { x: 724, y: 200, tone: "magenta", dur: 8, delay: -2.5 },
  { x: 746, y: 236, tone: "yellow", dur: 11, delay: -6 },
  { x: 794, y: 214, tone: "cyan", dur: 6.5, delay: -3 },
  { x: 862, y: 172, tone: "yellow", dur: 10, delay: -7 },
  { x: 886, y: 204, tone: "magenta", dur: 7.5, delay: -0.5 },
  { x: 902, y: 246, tone: "cyan", dur: 9.5, delay: -5 },
  { x: 946, y: 198, tone: "yellow", dur: 8.5, delay: -2 },
  { x: 964, y: 232, tone: "cyan", dur: 12, delay: -8 },
  { x: 1032, y: 196, tone: "magenta", dur: 7, delay: -4.5 },
  { x: 1102, y: 222, tone: "yellow", dur: 10.5, delay: -1.5 },
  { x: 1122, y: 254, tone: "cyan", dur: 8, delay: -6.5 },
];

export function AnimeBackdropArt({
  theme,
  className = "",
  animated = true,
}: AnimeBackdropArtProps) {
  const rootClass = `pointer-events-none absolute inset-0 overflow-hidden select-none ${animated ? "" : "anime-backdrop--still"} ${className}`;

  if (theme === "sakura") {
    return (
      <div aria-hidden="true" className={rootClass}>
        <svg
          viewBox="0 0 1200 420"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          <defs>
            <linearGradient id="sakuraSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fdf6f4" />
              <stop offset="55%" stopColor="#fbe9ea" />
              <stop offset="100%" stopColor="#f6dde3" />
            </linearGradient>
            <radialGradient id="sakuraSun" cx="68%" cy="42%" r="36%">
              <stop offset="0%" stopColor="#f4a3b5" stopOpacity="0.5" />
              <stop offset="60%" stopColor="#e8879f" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#e8879f" stopOpacity="0" />
            </radialGradient>
          </defs>

          <rect width="1200" height="420" fill="url(#sakuraSky)" />
          <circle cx="820" cy="175" r="220" fill="url(#sakuraSun)" />
          <circle
            cx="820"
            cy="170"
            r="68"
            fill="#f08ca4"
            fillOpacity="0.24"
            stroke="#b83b62"
            strokeOpacity="0.2"
            strokeWidth="1.5"
          />

          {/* Distant Mount Fuji */}
          <path
            d="M470 420 Q670 325 775 205 Q805 182 820 185 Q835 182 865 205 Q970 325 1170 420 Z"
            fill="#7a5c99"
            fillOpacity="0.14"
          />
          <path
            d="M777 205 Q805 182 820 185 Q835 182 863 205 L848 218 L830 208 L820 222 L810 208 L792 218 Z"
            fill="#ffffff"
            fillOpacity="0.75"
          />

          {/* Matcha hill */}
          <path
            d="M0 360 Q300 300 620 352 Q900 395 1200 330 L1200 420 L0 420 Z"
            fill="#8fa876"
            fillOpacity="0.1"
          />

          {/* Soft hills */}
          <path
            d="M0 375 Q260 315 540 375 Q820 420 1200 350 L1200 420 L0 420 Z"
            fill="#b83b62"
            fillOpacity="0.08"
          />

          {/* Right Torii gate silhouette */}
          <g fill="#c4473a" fillOpacity="0.3">
            <path d="M982 246 Q1040 258 1098 246 L1094 256 Q1040 264 986 256 Z" />
            <rect x="992" y="260" width="96" height="7" rx="2" />
            <rect x="1002" y="276" width="76" height="5" rx="1" />
            <rect x="1008" y="255" width="9" height="125" />
            <rect x="1063" y="255" width="9" height="125" />
            <rect x="1037" y="265" width="6" height="14" />
          </g>

          {/* Left sakura branch silhouette */}
          <g fill="#2b1d24" fillOpacity="0.22">
            <path d="M0 78 Q95 92 175 56 Q135 88 96 102 Q145 112 192 106 Q125 126 0 116 Z" />
          </g>

          {/* Cherry blossom clusters */}
          <g fill="#f0a7bd" fillOpacity="0.55">
            <circle cx="72" cy="54" r="14" />
            <circle cx="105" cy="70" r="18" />
            <circle cx="145" cy="52" r="12" />
            <circle cx="176" cy="76" r="11" />
            <circle cx="52" cy="88" r="13" />
            <circle cx="1110" cy="48" r="14" />
            <circle cx="1146" cy="64" r="16" />
          </g>
          <g fill="#fde4ec" fillOpacity="0.85">
            <circle cx="88" cy="62" r="8" />
            <circle cx="128" cy="64" r="9" />
            <circle cx="164" cy="60" r="7" />
            <circle cx="1128" cy="54" r="8" />
          </g>

          {/* Individually falling and tumbling petals */}
          <g>
            {SAKURA_PETALS.map((p, i) => (
              <g key={i} transform={`translate(${p.x} ${p.y})`}>
                <g
                  className="sakura-petal-fall"
                  style={{ animationDuration: `${p.dur}s`, animationDelay: `${p.delay}s` }}
                >
                  <g
                    className="sakura-petal-tumble"
                    style={{
                      animationDuration: `${(p.dur / 3).toFixed(2)}s`,
                      animationDelay: `${p.delay}s`,
                    }}
                  >
                    <path
                      d={PETAL_PATH}
                      transform={`rotate(${p.rotate}) scale(${(p.scale * 1.25).toFixed(3)})`}
                      fill={p.deep ? "#e88aa5" : "#f4b6c8"}
                      fillOpacity={p.deep ? 0.72 : 0.88}
                    />
                  </g>
                </g>
              </g>
            ))}
          </g>
        </svg>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={rootClass}>
      <svg
        viewBox="0 0 1200 420"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <linearGradient id="cyberSky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0b0912" />
            <stop offset="55%" stopColor="#160f2a" />
            <stop offset="100%" stopColor="#2a0f2e" />
          </linearGradient>
          <radialGradient id="cyberGlow" cx="76%" cy="32%" r="48%">
            <stop offset="0%" stopColor="#ff2e88" stopOpacity="0.3" />
            <stop offset="48%" stopColor="#2de2e6" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#0b0912" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="cyberMoonGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e9e3ff" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#e9e3ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="cyberTrailYellow" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fcee0a" stopOpacity="0" />
            <stop offset="100%" stopColor="#fcee0a" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="cyberTrailCyan" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#2de2e6" stopOpacity="0" />
            <stop offset="100%" stopColor="#2de2e6" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="cyberScan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2de2e6" stopOpacity="0" />
            <stop offset="50%" stopColor="#2de2e6" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#2de2e6" stopOpacity="0" />
          </linearGradient>
          <pattern id="cyberGrid" width="44" height="44" patternUnits="userSpaceOnUse">
            <path
              d="M 44 0 L 0 0 0 44"
              fill="none"
              stroke="#2de2e6"
              strokeWidth="0.8"
              strokeOpacity="0.1"
            />
          </pattern>
        </defs>

        <rect width="1200" height="420" fill="url(#cyberSky)" />
        <rect width="1200" height="420" fill="url(#cyberGrid)" />
        <rect width="1200" height="420" fill="url(#cyberGlow)" />

        {/* Lucy's moon */}
        <circle className="cyber-moon-glow" cx="610" cy="92" r="120" fill="url(#cyberMoonGlow)" />
        <circle
          cx="610"
          cy="92"
          r="44"
          fill="#efeaff"
          fillOpacity="0.14"
          stroke="#efeaff"
          strokeOpacity="0.3"
          strokeWidth="1"
        />

        {/* AV trails crossing the skyline */}
        <g className="cyber-av" style={{ animationDuration: "11s", animationDelay: "-2s" }}>
          <rect x="-180" y="118" width="180" height="1.6" fill="url(#cyberTrailYellow)" />
          <circle cx="0" cy="118.8" r="2.2" fill="#fcee0a" />
        </g>
        <g className="cyber-av" style={{ animationDuration: "15s", animationDelay: "-8s" }}>
          <rect x="-140" y="62" width="140" height="1.2" fill="url(#cyberTrailCyan)" />
          <circle cx="0" cy="62.6" r="1.8" fill="#2de2e6" />
        </g>

        {/* Diagonal Edgerunners slash accent */}
        <polygon points="880,0 920,0 760,420 720,420" fill="#fcee0a" fillOpacity="0.08" />
        <polygon points="935,0 950,0 790,420 775,420" fill="#2de2e6" fillOpacity="0.12" />

        {/* Night City skyline silhouettes */}
        <g fill="#05040a" fillOpacity="0.88">
          <rect x="640" y="210" width="54" height="210" />
          <rect x="704" y="150" width="68" height="270" />
          <rect x="782" y="185" width="46" height="235" />
          <rect x="838" y="110" width="84" height="310" />
          <rect x="932" y="168" width="58" height="252" />
          <rect x="1000" y="128" width="76" height="292" />
          <rect x="1086" y="192" width="62" height="228" />
        </g>

        {/* Flickering skyscraper windows */}
        <g>
          {CYBER_WINDOWS.map((w, i) => (
            <rect
              key={i}
              className="cyber-flicker"
              x={w.x}
              y={w.y}
              width="7"
              height="3"
              fill={CYBER_TONES[w.tone]}
              fillOpacity="0.5"
              style={{ animationDuration: `${w.dur}s`, animationDelay: `${w.delay}s` }}
            />
          ))}
        </g>

        {/* Neon building strips */}
        <g>
          <rect
            className="cyber-flicker"
            x="712"
            y="164"
            width="6"
            height="90"
            fill="#2de2e6"
            fillOpacity="0.6"
            style={{ animationDelay: "-1.2s" }}
          />
          <rect
            className="cyber-flicker"
            x="848"
            y="126"
            width="64"
            height="4"
            fill="#fcee0a"
            fillOpacity="0.75"
            style={{ animationDuration: "7s", animationDelay: "-3s" }}
          />
          <rect x="848" y="142" width="42" height="4" fill="#ff2e88" fillOpacity="0.75" />
          <rect
            className="cyber-flicker"
            x="1012"
            y="144"
            width="8"
            height="120"
            fill="#ff2e88"
            fillOpacity="0.65"
            style={{ animationDuration: "4.5s", animationDelay: "-2s" }}
          />
          <rect x="1044" y="164" width="18" height="4" fill="#2de2e6" fillOpacity="0.7" />
        </g>

        {/* Slanted neon rain */}
        <g transform="skewX(-14)">
          {CYBER_RAIN.map((d, i) => (
            <rect
              key={i}
              className="cyber-rain"
              x={d.x}
              y={-d.len}
              width="1.4"
              height={d.len}
              fill={CYBER_TONES[d.tone]}
              fillOpacity="0.55"
              style={{ animationDuration: `${d.dur}s`, animationDelay: `${d.delay}s` }}
            />
          ))}
        </g>

        {/* Rising cyber sparks / motes */}
        <g>
          {CYBER_MOTES.map((m, i) => {
            const tone = CYBER_TONES[m.tone];
            return (
              <g key={i} transform={`translate(${m.x} ${m.y})`}>
                <g
                  className="cyber-mote"
                  style={{ animationDuration: `${m.dur}s`, animationDelay: `${m.delay}s` }}
                >
                  <rect
                    x={-m.size * 1.3}
                    y={-m.size * 1.3}
                    width={m.size * 2.6}
                    height={m.size * 2.6}
                    transform="rotate(45)"
                    fill={tone}
                    fillOpacity={0.18}
                  />
                  <rect
                    x={-m.size / 2}
                    y={-m.size / 2}
                    width={m.size}
                    height={m.size}
                    transform="rotate(45)"
                    fill={tone}
                    fillOpacity={0.9}
                  />
                </g>
              </g>
            );
          })}
        </g>

        {/* HUD crosshair */}
        <g stroke="#fcee0a" strokeOpacity="0.4" strokeWidth="1.5" fill="none">
          <circle
            className="cyber-hud-spin"
            cx="1038"
            cy="82"
            r="24"
            strokeDasharray="10 6"
          />
          <line x1="1004" y1="82" x2="1072" y2="82" />
          <line x1="1038" y1="48" x2="1038" y2="116" />
          <circle
            className="cyber-hud-pulse"
            cx="1038"
            cy="82"
            r="3"
            fill="#fcee0a"
            stroke="none"
          />
        </g>

        {/* Vertical scanner sweep */}
        <rect className="cyber-scan" x="0" y="-60" width="1200" height="60" fill="url(#cyberScan)" />
      </svg>
    </div>
  );
}
