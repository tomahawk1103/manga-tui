import { useEffect, useRef, useState } from "react";
import { ChevronDown, CloudRain, Headphones, Pause, Play, Radio, Volume2, VolumeX } from "lucide-react";
import { LOFI_STATIONS } from "../lib/lofiEngine";
import type { UiLanguage } from "../types/mangora";
import { useMangaLofi } from "./MangaLofiContext";

interface MangaLofiControlProps {
  uiLanguage: UiLanguage;
  variant?: "topbar" | "reader";
  onOpenChange?: (open: boolean) => void;
}

export function MangaLofiControl({
  uiLanguage,
  variant = "topbar",
  onOpenChange,
}: MangaLofiControlProps) {
  const {
    isPlaying,
    station,
    volume,
    muted,
    rainBoost,
    togglePlay,
    selectStation,
    setVolume,
    toggleMute,
    toggleRainBoost,
  } = useMangaLofi();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isEn = uiLanguage === "en";
  const isReader = variant === "reader";

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
        onOpenChange?.(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        onOpenChange?.(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onOpenChange]);

  const activeSpec = LOFI_STATIONS.find((s) => s.id === station) ?? LOFI_STATIONS[0];
  const volumePercent = Math.round((muted ? 0 : volume) * 100);

  const wrapperClass = isReader
    ? "inline-flex border-2 border-[var(--bar-fg)]"
    : "inline-flex border border-[#55554f]";

  const playBtnClass = isReader
    ? `inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold transition-colors ${
        isPlaying
          ? "bg-[var(--red)] text-[var(--button-fg,#ffffff)]"
          : "bg-transparent text-[var(--bar-fg)] hover:bg-[var(--bar-fg)] hover:text-[var(--bar-bg)]"
      }`
    : `inline-flex min-h-[36px] cursor-pointer touch-manipulation items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold transition-colors ${
        isPlaying
          ? "bg-[var(--red)] text-[var(--button-fg,#ffffff)]"
          : "bg-transparent text-[#f8f7f1] hover:bg-[#2d2d2a]"
      }`;

  const chevronBtnClass = isReader
    ? `inline-flex min-h-[40px] cursor-pointer touch-manipulation items-center justify-center border-l-2 border-[var(--bar-fg)] px-2 py-1.5 transition-colors ${
        open
          ? "bg-[var(--bar-fg)] text-[var(--bar-bg)]"
          : "bg-transparent text-[var(--bar-fg)] hover:bg-[var(--bar-fg)] hover:text-[var(--bar-bg)]"
      }`
    : `inline-flex min-h-[36px] cursor-pointer touch-manipulation items-center justify-center border-l border-[#55554f] px-1.5 py-1 transition-colors ${
        open
          ? "bg-[#f8f7f1] text-[#191918]"
          : "bg-transparent text-[#f8f7f1] hover:bg-[#2d2d2a]"
      }`;

  const labelVisibilityClass = isReader ? "hidden md:inline" : "hidden lg:inline";
  const playTitle = isPlaying
    ? isEn
      ? `Pause Lo-Fi (${activeSpec.nameEn})`
      : `Pausar Lo-Fi (${activeSpec.nameEs})`
    : isEn
      ? `Play Lo-Fi (${activeSpec.nameEn})`
      : `Reproducir Lo-Fi (${activeSpec.nameEs})`;

  return (
    <div ref={containerRef} className="relative inline-flex">
      <div className={wrapperClass} role="group" aria-label={isEn ? "Lo-Fi Radio" : "Radio Lo-Fi"}>
        <button
          type="button"
          onClick={() => void togglePlay()}
          title={playTitle}
          aria-pressed={isPlaying}
          className={playBtnClass}
        >
          {isPlaying && !muted ? (
            <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
              <span
                className="lofi-eq-bar h-3 w-[2px] bg-current"
                style={{ animationDelay: "0s" }}
              />
              <span
                className="lofi-eq-bar h-3 w-[2px] bg-current"
                style={{ animationDelay: "-0.28s" }}
              />
              <span
                className="lofi-eq-bar h-3 w-[2px] bg-current"
                style={{ animationDelay: "-0.52s" }}
              />
            </span>
          ) : (
            <Headphones className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className={labelVisibilityClass}>Lo-Fi</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen(!open)}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={isEn ? "Open Lo-Fi radio settings" : "Abrir ajustes de radio Lo-Fi"}
          title={isEn ? "Stations & volume" : "Emisoras y volumen"}
          className={chevronBtnClass}
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label={isEn ? "Lo-Fi Radio Deck" : "Reproductor Lo-Fi"}
          className="z-50 border-2 border-[var(--ink)] bg-[var(--paper)] p-4 text-[var(--ink)] shadow-[6px_6px_0_var(--shadow-color)] max-sm:fixed max-sm:top-[calc(3.5rem+var(--safe-top))] max-sm:right-3 max-sm:left-3 sm:absolute sm:top-full sm:right-0 sm:mt-2 sm:w-80"
        >
          {/* Header */}
          <div className="mb-3 flex items-center justify-between gap-2 border-b-2 border-[var(--ink)] pb-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono-editorial text-[11px] font-bold tracking-wider text-[var(--red-text)] uppercase">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "LO-FI RADIO · MANGA MODE" : "RADIO LO-FI · MODO MANGA"}</span>
            </span>

            <button
              type="button"
              onClick={() => void togglePlay()}
              className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 border-2 border-[var(--ink)] bg-[var(--red)] px-2.5 py-1 font-mono-editorial text-[11px] font-bold text-[var(--button-fg,#ffffff)] shadow-[2px_2px_0_var(--shadow-color)] transition-colors hover:bg-[var(--red-hover)]"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3 w-3" aria-hidden="true" />
                  <span>{isEn ? "Playing" : "En reproducción"}</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" aria-hidden="true" />
                  <span>{isEn ? "Play" : "Reproducir"}</span>
                </>
              )}
            </button>
          </div>

          {/* Station list */}
          <div className="space-y-2">
            {LOFI_STATIONS.map((item) => {
              const active = item.id === station;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void selectStation(item.id)}
                  aria-pressed={active}
                  className={`w-full cursor-pointer border-2 border-[var(--ink)] p-2.5 text-left transition-colors ${
                    active
                      ? "bg-[var(--ink)] text-[var(--paper)] shadow-[3px_3px_0_var(--red)]"
                      : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{isEn ? item.nameEn : item.nameEs}</span>
                    <span
                      className={`font-mono-editorial text-[10px] font-bold ${
                        active ? "text-[var(--paper)] opacity-85" : "text-[var(--muted)]"
                      }`}
                    >
                      {item.bpm} BPM
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 text-[11px] leading-snug ${
                      active ? "text-[var(--paper)] opacity-85" : "text-[var(--muted)]"
                    }`}
                  >
                    {isEn ? item.descEn : item.descEs}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Window rain toggle */}
          <button
            type="button"
            onClick={toggleRainBoost}
            aria-pressed={rainBoost}
            className={`mt-3 flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 border-2 border-[var(--ink)] px-3 py-1.5 text-xs font-bold transition-colors ${
              rainBoost
                ? "bg-[var(--ink)] text-[var(--paper)]"
                : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--paper)]"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <CloudRain className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isEn ? "Window rain" : "Lluvia tras la ventana"}</span>
            </span>
            <span className="font-mono-editorial text-[10px] uppercase">
              {rainBoost ? (isEn ? "ON" : "ACTIVA") : isEn ? "SOFT" : "SUAVE"}
            </span>
          </button>

          {/* Volume slider */}
          <div className="mt-3 flex items-center gap-2.5 border-t border-[var(--line)] pt-3">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? (isEn ? "Unmute" : "Activar sonido") : isEn ? "Mute" : "Silenciar"}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center border border-[var(--ink)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              value={volumePercent}
              aria-label={isEn ? "Lo-Fi volume" : "Volumen Lo-Fi"}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
              className="h-2 flex-1 cursor-pointer accent-[var(--red)]"
            />

            <span className="w-10 text-right font-mono-editorial text-[11px] font-bold text-[var(--muted)]">
              {volumePercent}%
            </span>
          </div>

          <p className="mt-2.5 font-mono-editorial text-[10px] text-[var(--muted)]">
            {isEn ? "100% local Web Audio · works offline" : "Síntesis 100 % local · funciona sin conexión"}
          </p>
        </div>
      )}
    </div>
  );
}
