import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LofiSynthEngine, type LofiStationId } from "../lib/lofiEngine";
import type { MediaMode } from "../types/mangora";

const STORAGE_KEY = "mangora.lofi.prefs.v1";

interface StoredLofiPrefs {
  station: LofiStationId;
  volume: number;
  muted: boolean;
  rainBoost: boolean;
}

const DEFAULT_PREFS: StoredLofiPrefs = {
  station: "kissaten",
  volume: 0.45,
  muted: false,
  rainBoost: false,
};

function isValidStation(val: unknown): val is LofiStationId {
  return val === "kissaten" || val === "rainy_tokyo" || val === "kyoto_zen";
}

function loadPrefs(): StoredLofiPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredLofiPrefs>;
    return {
      station: isValidStation(parsed.station) ? parsed.station : DEFAULT_PREFS.station,
      volume:
        typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
          ? Math.max(0, Math.min(1, parsed.volume))
          : DEFAULT_PREFS.volume,
      muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_PREFS.muted,
      rainBoost: typeof parsed.rainBoost === "boolean" ? parsed.rainBoost : DEFAULT_PREFS.rainBoost,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(prefs: StoredLofiPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export interface MangaLofiContextValue {
  isPlaying: boolean;
  station: LofiStationId;
  volume: number;
  muted: boolean;
  rainBoost: boolean;
  togglePlay: () => Promise<void>;
  selectStation: (id: LofiStationId) => Promise<void>;
  setVolume: (value: number) => void;
  toggleMute: () => void;
  toggleRainBoost: () => void;
}

const NOOP_CONTEXT: MangaLofiContextValue = {
  isPlaying: false,
  station: DEFAULT_PREFS.station,
  volume: DEFAULT_PREFS.volume,
  muted: DEFAULT_PREFS.muted,
  rainBoost: DEFAULT_PREFS.rainBoost,
  togglePlay: async () => {},
  selectStation: async () => {},
  setVolume: () => {},
  toggleMute: () => {},
  toggleRainBoost: () => {},
};

const MangaLofiContext = createContext<MangaLofiContextValue>(NOOP_CONTEXT);

interface MangaLofiProviderProps {
  mediaMode: MediaMode;
  suspendPlayback?: boolean;
  children: ReactNode;
}

export function MangaLofiProvider({
  mediaMode,
  suspendPlayback = false,
  children,
}: MangaLofiProviderProps) {
  const [prefs, setPrefs] = useState<StoredLofiPrefs>(() => loadPrefs());
  const [isPlaying, setIsPlaying] = useState(false);

  const engineRef = useRef<LofiSynthEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new LofiSynthEngine();
  }

  const canPlay = mediaMode === "manga" && !suspendPlayback;

  // Sync preferences into engine and persist
  useEffect(() => {
    const engine = engineRef.current;
    if (engine) {
      engine.setStation(prefs.station);
      engine.setVolume(prefs.volume);
      engine.setMuted(prefs.muted);
      engine.setRainBoost(prefs.rainBoost);
    }
    savePrefs(prefs);
  }, [prefs]);

  // Dispose engine on unmount
  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  // Automatically pause with fade-out when switching to Anime mode or opening Anime player
  useEffect(() => {
    if (!canPlay && isPlaying) {
      engineRef.current?.pause();
      setIsPlaying(false);
    }
  }, [canPlay, isPlaying]);

  const togglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;

    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
      return;
    }

    if (!canPlay) return;
    await engine.play();
    setIsPlaying(true);
  }, [canPlay, isPlaying]);

  const selectStation = useCallback(
    async (id: LofiStationId) => {
      const engine = engineRef.current;
      setPrefs((prev) => ({
        ...prev,
        station: id,
        muted: !isPlaying ? false : prev.muted,
      }));
      if (!engine) return;
      engine.setStation(id);
      if (!isPlaying && canPlay) {
        engine.setMuted(false);
        await engine.play();
        setIsPlaying(true);
      }
    },
    [canPlay, isPlaying],
  );

  const setVolume = useCallback((value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setPrefs((prev) => ({
      ...prev,
      volume: clamped,
      muted: clamped > 0 ? false : prev.muted,
    }));
  }, []);

  const toggleMute = useCallback(() => {
    setPrefs((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const toggleRainBoost = useCallback(() => {
    setPrefs((prev) => ({ ...prev, rainBoost: !prev.rainBoost }));
  }, []);

  const value = useMemo<MangaLofiContextValue>(
    () => ({
      isPlaying,
      station: prefs.station,
      volume: prefs.volume,
      muted: prefs.muted,
      rainBoost: prefs.rainBoost,
      togglePlay,
      selectStation,
      setVolume,
      toggleMute,
      toggleRainBoost,
    }),
    [
      isPlaying,
      prefs.station,
      prefs.volume,
      prefs.muted,
      prefs.rainBoost,
      togglePlay,
      selectStation,
      setVolume,
      toggleMute,
      toggleRainBoost,
    ],
  );

  return <MangaLofiContext.Provider value={value}>{children}</MangaLofiContext.Provider>;
}

export function useMangaLofi(): MangaLofiContextValue {
  return useContext(MangaLofiContext);
}
