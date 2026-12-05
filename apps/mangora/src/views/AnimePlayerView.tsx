import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FastForward,
  Loader2,
  MonitorPlay,
  X,
} from "lucide-react";
import { AnimeBackdropArt } from "../components/AnimeBackdropArt";
import {
  isTauriRuntime,
  openAnimeExternalPlayer,
  saveAnimeProgress,
  startAnimePlayback,
  stopAnimePlayback,
  switchAnimeEpisode,
  switchAnimeMirror,
  toggleAnimeEpisodeWatched,
} from "../lib/tauri";
import type {
  AnimePlaybackSnapshotDto,
  AnimeTheme,
  StartAnimePlaybackRequest,
  UiLanguage,
} from "../types/mangora";

interface AnimePlayerViewProps {
  request: StartAnimePlaybackRequest;
  language: UiLanguage;
  animeTheme: AnimeTheme;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface HlsInstance {
  loadSource: (url: string) => void;
  attachMedia: (video: HTMLVideoElement) => void;
  once: (event: string, cb: () => void) => void;
  on: (event: string, cb: (_ev: unknown, data: { fatal?: boolean }) => void) => void;
  destroy: () => void;
}

interface HlsConstructor {
  new (config?: { enableWorker?: boolean }): HlsInstance;
  isSupported: () => boolean;
  Events: {
    MANIFEST_PARSED: string;
    ERROR: string;
  };
}

function getWindowHls(): HlsConstructor | undefined {
  return (window as unknown as { Hls?: HlsConstructor }).Hls;
}

function prefersNativeHls(video: HTMLVideoElement): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isAppleSafari =
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua);
  return isAppleSafari && video.canPlayType("application/vnd.apple.mpegurl") !== "";
}

function toggleVideoFullscreen(video: HTMLVideoElement): void {
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void>;
  };
  const v = video as HTMLVideoElement & {
    webkitEnterFullscreen?: () => void;
    webkitRequestFullscreen?: () => Promise<void>;
    webkitDisplayingFullscreen?: boolean;
  };
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    (document.exitFullscreen?.() ?? doc.webkitExitFullscreen?.())?.catch(() => {});
    return;
  }
  if (typeof v.requestFullscreen === "function") {
    v.requestFullscreen().catch(() => {
      v.webkitEnterFullscreen?.();
    });
    return;
  }
  if (typeof v.webkitEnterFullscreen === "function") {
    v.webkitEnterFullscreen();
  } else {
    v.webkitRequestFullscreen?.().catch(() => {});
  }
}

function loadHlsScript(scriptUrl: string): Promise<HlsConstructor | undefined> {
  const existing = getWindowHls();
  if (existing) return Promise.resolve(existing);
  if (!scriptUrl) return Promise.resolve(undefined);

  return new Promise((resolve) => {
    const existingTag = document.querySelector<HTMLScriptElement>(
      `script[data-mangora-hls="true"]`,
    );
    if (existingTag) {
      if (getWindowHls()) {
        resolve(getWindowHls());
        return;
      }
      existingTag.addEventListener("load", () => resolve(getWindowHls()), { once: true });
      existingTag.addEventListener("error", () => resolve(undefined), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = scriptUrl;
    script.async = true;
    script.dataset.mangoraHls = "true";
    script.onload = () => resolve(getWindowHls());
    script.onerror = () => resolve(undefined);
    document.head.appendChild(script);
  });
}

export function AnimePlayerView({
  request,
  language,
  animeTheme,
  onClose,
  onNotify,
}: AnimePlayerViewProps) {
  const isEn = language === "en";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsInstance | null>(null);
  const triedMirrorsRef = useRef<Set<number>>(new Set());
  const snapshotRef = useRef<AnimePlaybackSnapshotDto | null>(null);
  const readyRef = useRef(false);
  const markedWatchedRef = useRef<Set<string>>(new Set());
  const nativeHlsFallbackTriedRef = useRef<Set<number>>(new Set());
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;

  const [snapshot, setSnapshot] = useState<AnimePlaybackSnapshotDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState<string>("");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isCurrentWatched, setIsCurrentWatched] = useState(false);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    if (!snapshot) return;
    const watchedByProgress =
      snapshot.durationSeconds > 0 &&
      snapshot.positionSeconds / snapshot.durationSeconds >= 0.85;
    setIsCurrentWatched(
      markedWatchedRef.current.has(snapshot.episodeNumber) || watchedByProgress,
    );
  }, [snapshot?.generation, snapshot?.episodeNumber]);

  const setEpisodeWatched = useCallback(
    async (snap: AnimePlaybackSnapshotDto, watched: boolean) => {
      try {
        const res = await toggleAnimeEpisodeWatched({
          provider: snap.ownerProvider,
          slug: snap.slug,
          title: snap.title,
          coverUrl: snap.coverUrl,
          status: snap.status,
          episodeNumber: snap.episodeNumber,
          episodeId: snap.episodes[snap.episodeIndex]?.id ?? null,
          watched,
        });
        if (res.isWatched) {
          markedWatchedRef.current.add(snap.episodeNumber);
        } else {
          markedWatchedRef.current.delete(snap.episodeNumber);
        }
        if (snapshotRef.current?.episodeNumber === snap.episodeNumber) {
          setIsCurrentWatched(res.isWatched);
        }
        return res.isWatched;
      } catch {
        return null;
      }
    },
    [],
  );

  const persistProgressNow = useCallback(async (completed = false) => {
    const snap = snapshotRef.current;
    const video = videoRef.current;
    if (!snap || !video || !readyRef.current) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;

    const positionSeconds = completed
      ? video.duration
      : Math.min(video.currentTime, video.duration);

    try {
      await saveAnimeProgress({
        generation: snap.generation,
        episodeNumber: snap.episodeNumber,
        positionSeconds,
        durationSeconds: video.duration,
      });
      if (completed || positionSeconds / video.duration >= 0.85) {
        markedWatchedRef.current.add(snap.episodeNumber);
        setIsCurrentWatched(true);
      }
    } catch {
      // Non-fatal background progress save
    }
  }, []);

  const handleClose = useCallback(async () => {
    await persistProgressNow();
    hlsRef.current?.destroy();
    hlsRef.current = null;
    await stopAnimePlayback().catch(() => {});
    onClose();
  }, [onClose, persistProgressNow]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorText(null);
    setStatusText(isEn ? "Resolving stream & mirrors..." : "Resolviendo stream y servidores...");

    void startAnimePlayback(request)
      .then((snap) => {
        if (!active) return;
        triedMirrorsRef.current = new Set([snap.mirrorIndex]);
        setSnapshot(snap);
        setStatusText("");
        if (snap.sourceProvider !== snap.ownerProvider) {
          onNotifyRef.current(
            isEn
              ? `Fallback source active: ${snap.sourceProviderLabel}`
              : `Fuente de respaldo activa: ${snap.sourceProviderLabel}`,
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorText(err instanceof Error ? err.message : String(err));
        setStatusText("");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      hlsRef.current?.destroy();
      hlsRef.current = null;
      void stopAnimePlayback().catch(() => {});
    };
  }, [request, isEn]);

  const tryFallbackMirror = useCallback(async () => {
    const snap = snapshotRef.current;
    if (!snap || busy) return;

    const currentMirror = snap.mirrors[snap.mirrorIndex];
    const activeVariant = currentMirror?.variant ?? "SUB";
    const alternatives = snap.mirrors.filter(
      (m) => m.variant === activeVariant && !triedMirrorsRef.current.has(m.index),
    );
    if (alternatives.length === 0) {
      setStatusText(
        isEn
          ? "No remaining mirrors for this variant."
          : "No quedan servidores disponibles para esta variante.",
      );
      return;
    }

    setBusy(true);
    setStatusText(isEn ? "Trying another mirror..." : "Probando otro servidor...");
    try {
      for (const alt of alternatives) {
        triedMirrorsRef.current.add(alt.index);
        try {
          const updated = await switchAnimeMirror(snap.generation, alt.index);
          setSnapshot(updated);
          setStatusText("");
          return;
        } catch {
          // Try next mirror
        }
      }
      setStatusText(
        isEn
          ? "All mirrors failed for this episode."
          : "Ningún servidor respondió para este episodio.",
      );
    } finally {
      setBusy(false);
    }
  }, [busy, isEn]);

  useEffect(() => {
    if (!snapshot) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    readyRef.current = false;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    video.removeAttribute("src");
    video.load();

    const generation = snapshot.generation;
    const resumePos = snapshot.positionSeconds;

    video.onloadedmetadata = () => {
      if (cancelled || snapshotRef.current?.generation !== generation) return;
      if (resumePos > 0 && Number.isFinite(video.duration) && resumePos < video.duration - 4) {
        video.currentTime = resumePos;
      }
      readyRef.current = true;
      setStatusText("");
    };

    const attachMedia = async () => {
      if (snapshot.kind === "Hls") {
        if (prefersNativeHls(video)) {
          video.src = snapshot.streamUrl;
          video.play().catch(() => {});
          return;
        }
        const Hls = await loadHlsScript(snapshot.hlsScriptUrl);
        if (cancelled) return;
        if (Hls?.isSupported()) {
          const instance = new Hls({ enableWorker: false });
          hlsRef.current = instance;
          instance.once(Hls.Events.MANIFEST_PARSED, () => {
            video.play().catch(() => {});
          });
          instance.on(Hls.Events.ERROR, (_ev, data) => {
            if (!data?.fatal || snapshotRef.current?.generation !== generation) return;
            if (video.canPlayType("application/vnd.apple.mpegurl") !== "") {
              instance.destroy();
              if (hlsRef.current === instance) hlsRef.current = null;
              video.src = snapshot.streamUrl;
              video.play().catch(() => {});
              return;
            }
            void tryFallbackMirror();
          });
          instance.loadSource(snapshot.streamUrl);
          instance.attachMedia(video);
          return;
        }
      }
      video.src = snapshot.streamUrl;
      video.play().catch(() => {});
    };

    void attachMedia();

    return () => {
      cancelled = true;
    };
  }, [snapshot, tryFallbackMirror]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void persistProgressNow();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [persistProgressNow]);

  const handleSelectEpisode = useCallback(
    async (episodeIndex: number) => {
      if (!snapshot || busy) return;
      if (episodeIndex < 0 || episodeIndex >= snapshot.episodes.length) return;
      if (episodeIndex === snapshot.episodeIndex) return;

      setBusy(true);
      setStatusText(isEn ? "Switching episode..." : "Cambiando episodio...");
      try {
        await persistProgressNow();
        const updated = await switchAnimeEpisode(episodeIndex);
        triedMirrorsRef.current = new Set([updated.mirrorIndex]);
        setSnapshot(updated);
        setStatusText("");
      } catch (err) {
        setStatusText(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [busy, isEn, persistProgressNow, snapshot],
  );

  const handleSelectMirror = useCallback(
    async (mirrorIndex: number) => {
      if (!snapshot || busy || mirrorIndex === snapshot.mirrorIndex) return;
      setBusy(true);
      setStatusText(isEn ? "Switching mirror..." : "Cambiando servidor...");
      try {
        await persistProgressNow();
        const updated = await switchAnimeMirror(snapshot.generation, mirrorIndex);
        triedMirrorsRef.current.add(mirrorIndex);
        setSnapshot(updated);
        setStatusText("");
      } catch (err) {
        setStatusText(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [busy, isEn, persistProgressNow, snapshot],
  );

  const seekBy = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + seconds));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, select, textarea")) return;

      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (event.key === "Escape") {
        if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
        event.preventDefault();
        void handleClose();
        return;
      }

      const video = videoRef.current;
      if (!video || !snapshotRef.current) return;

      switch (event.key) {
        case " ":
        case "k":
          event.preventDefault();
          if (video.paused) video.play().catch(() => {});
          else video.pause();
          break;
        case "f":
          event.preventDefault();
          toggleVideoFullscreen(video);
          break;
        case "m":
          event.preventDefault();
          video.muted = !video.muted;
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(-5);
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(5);
          break;
        case "n":
          event.preventDefault();
          void handleSelectEpisode(snapshotRef.current.episodeIndex + 1);
          break;
        case "p":
          event.preventDefault();
          void handleSelectEpisode(snapshotRef.current.episodeIndex - 1);
          break;
        case "s":
          event.preventDefault();
          seekBy(85);
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose, handleSelectEpisode, seekBy]);

  const activeMirror = snapshot?.mirrors[snapshot.mirrorIndex];
  const activeVariant = activeMirror?.variant ?? "SUB";
  const variants = useMemo(() => {
    if (!snapshot) return [];
    return Array.from(new Set(snapshot.mirrors.map((m) => m.variant)));
  }, [snapshot]);
  const mirrorsForVariant = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.mirrors.filter((m) => m.variant === activeVariant);
  }, [snapshot, activeVariant]);

  const handleLaunchExternal = async (player: "mpv" | "vlc" | "web") => {
    try {
      await persistProgressNow();
      await openAnimeExternalPlayer(player);
      onNotify(
        player === "web"
          ? isEn
            ? "Opened in external browser"
            : "Abierto en el navegador"
          : `${isEn ? "Launched" : "Iniciado"} ${player.toUpperCase()}`,
      );
    } catch (err) {
      setStatusText(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={snapshot?.title ?? request.title ?? "Anime Player"}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--paper)] text-[var(--ink)]"
    >
      <AnimeBackdropArt theme={animeTheme} className="opacity-30" animated={false} />

      {/* Cinema Top Bar */}
      <header className="ink-bar relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--ink)] px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => void handleClose()}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-[var(--line)] bg-[var(--paper)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--red)] hover:text-white"
          >
            <X className="h-4 w-4" />
            <span>{isEn ? "Close" : "Cerrar"}</span>
          </button>

          <div className="min-w-0">
            <div className="truncate font-display text-base sm:text-lg">
              {snapshot?.title ?? request.title ?? "Anime"}
            </div>
            {snapshot && (
              <div className="font-mono-editorial text-[11px] opacity-85">
                Ep. {snapshot.episodeNumber} / {snapshot.episodes.length} ·{" "}
                {snapshot.sourceProviderLabel}
              </div>
            )}
          </div>
        </div>

        {snapshot && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void setEpisodeWatched(snapshot, !isCurrentWatched).then((next) => {
                  if (typeof next === "boolean") {
                    onNotify(
                      next
                        ? isEn
                          ? `Ep. ${snapshot.episodeNumber} marked watched`
                          : `Ep. ${snapshot.episodeNumber} marcado como visto`
                        : isEn
                          ? `Ep. ${snapshot.episodeNumber} marked unwatched`
                          : `Ep. ${snapshot.episodeNumber} marcado como no visto`,
                    );
                  }
                });
              }}
              aria-pressed={isCurrentWatched}
              className={`inline-flex cursor-pointer items-center gap-1 border border-[var(--line)] px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold transition-colors ${
                isCurrentWatched
                  ? "bg-[var(--ok,#1b7a43)] text-white"
                  : "hover:bg-[var(--red)] hover:text-white"
              }`}
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isCurrentWatched
                  ? isEn
                    ? "Watched"
                    : "Visto"
                  : isEn
                    ? "Mark watched"
                    : "Marcar visto"}
              </span>
            </button>
            {isTauriRuntime() && (
              <>
                <button
                  type="button"
                  onClick={() => void handleLaunchExternal("mpv")}
                  className="inline-flex cursor-pointer items-center gap-1 border border-[var(--line)] px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold hover:bg-[var(--red)] hover:text-white"
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  <span>MPV</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLaunchExternal("vlc")}
                  className="inline-flex cursor-pointer items-center gap-1 border border-[var(--line)] px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold hover:bg-[var(--red)] hover:text-white"
                >
                  <MonitorPlay className="h-3.5 w-3.5" />
                  <span>VLC</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleLaunchExternal("web")}
                  className="inline-flex cursor-pointer items-center gap-1 border border-[var(--line)] px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold hover:bg-[var(--red)] hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>{isEn ? "Web Player" : "Navegador"}</span>
                </button>
              </>
            )}
          </div>
        )}
      </header>

      {/* Main Video Stage */}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center bg-black/90 p-2 sm:p-4">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-center text-white">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--red)]" />
            <p className="font-mono-editorial text-xs">{statusText}</p>
          </div>
        ) : errorText ? (
          <div className="editorial-card max-w-lg space-y-3 p-6 text-center">
            <p className="font-display text-xl text-[var(--red-text)]">
              {isEn ? "Playback failed" : "No se pudo iniciar la reproducción"}
            </p>
            <p className="max-h-48 overflow-y-auto break-words [overflow-wrap:anywhere] font-mono-editorial text-xs text-[var(--muted)]">
              {errorText}
            </p>
            <button
              type="button"
              onClick={() => void handleClose()}
              className="editorial-btn-primary text-xs"
            >
              {isEn ? "Back to details" : "Volver"}
            </button>
          </div>
        ) : (
          <video
            ref={videoRef}
            controls
            playsInline
            onPause={() => void persistProgressNow()}
            onEnded={() => void persistProgressNow(true)}
            onError={() => {
              const video = videoRef.current;
              const snap = snapshotRef.current;
              if (!video?.error) return;
              if (!video.currentSrc && !video.getAttribute("src")) return;

              // On Safari iPadOS 17+, if native HLS playback failed despite .m3u8 URL, try Hls.js ManagedMediaSource before switching mirror
              if (
                snap &&
                snap.kind === "Hls" &&
                prefersNativeHls(video) &&
                !hlsRef.current &&
                !nativeHlsFallbackTriedRef.current.has(snap.generation)
              ) {
                nativeHlsFallbackTriedRef.current.add(snap.generation);
                const failedGen = snap.generation;
                void loadHlsScript(snap.hlsScriptUrl).then((Hls) => {
                  const targetVideo = videoRef.current;
                  if (
                    !Hls?.isSupported() ||
                    !targetVideo ||
                    snapshotRef.current?.generation !== failedGen
                  ) {
                    if (snapshotRef.current?.generation === failedGen) {
                      void tryFallbackMirror();
                    }
                    return;
                  }
                  const instance = new Hls({ enableWorker: false });
                  hlsRef.current = instance;
                  instance.once(Hls.Events.MANIFEST_PARSED, () => {
                    targetVideo.play().catch(() => {});
                  });
                  instance.on(Hls.Events.ERROR, (_ev, data) => {
                    if (data?.fatal && snapshotRef.current?.generation === failedGen) {
                      void tryFallbackMirror();
                    }
                  });
                  targetVideo.removeAttribute("src");
                  targetVideo.load();
                  instance.loadSource(snap.streamUrl);
                  instance.attachMedia(targetVideo);
                });
                return;
              }

              void tryFallbackMirror();
            }}
            className="aspect-video max-h-full w-full max-w-6xl border-2 border-[var(--ink)] bg-black object-contain shadow-[0_0_48px_rgba(0,0,0,0.9)]"
          />
        )}
      </div>

      {/* Bottom Cinema Controls */}
      {snapshot && (
        <footer className="relative z-10 shrink-0 border-t-2 border-[var(--ink)] bg-[var(--surface)] px-3 py-3 sm:px-5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || snapshot.episodeIndex <= 0}
                onClick={() => void handleSelectEpisode(snapshot.episodeIndex - 1)}
                className="editorial-btn-secondary min-h-[38px] px-3 py-1 text-xs"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>{isEn ? "Prev" : "Anterior"}</span>
              </button>

              <select
                aria-label={isEn ? "Episode" : "Episodio"}
                disabled={busy}
                value={snapshot.episodeIndex}
                onChange={(e) => void handleSelectEpisode(Number(e.target.value))}
                className="min-h-[38px] max-w-xs flex-1 border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 text-xs font-bold text-[var(--ink)]"
              >
                {snapshot.episodes.map((ep, idx) => (
                  <option key={ep.number} value={idx}>
                    Ep. {ep.number}
                    {ep.title ? ` · ${ep.title}` : ""}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy || snapshot.episodeIndex + 1 >= snapshot.episodes.length}
                onClick={() => void handleSelectEpisode(snapshot.episodeIndex + 1)}
                className="editorial-btn-primary min-h-[38px] px-3 py-1 text-xs"
              >
                <span>{isEn ? "Next" : "Siguiente"}</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={isEn ? "Variant" : "Variante"}
                disabled={busy || variants.length < 2}
                value={activeVariant}
                onChange={(e) => {
                  const target = snapshot.mirrors.find((m) => m.variant === e.target.value);
                  if (target) {
                    triedMirrorsRef.current = new Set([target.index]);
                    void handleSelectMirror(target.index);
                  }
                }}
                className="min-h-[38px] border-2 border-[var(--ink)] bg-[var(--paper)] px-2 py-1 font-mono-editorial text-xs font-bold text-[var(--ink)]"
              >
                {variants.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <select
                aria-label={isEn ? "Server mirror" : "Servidor"}
                disabled={busy || mirrorsForVariant.length < 2}
                value={snapshot.mirrorIndex}
                onChange={(e) => void handleSelectMirror(Number(e.target.value))}
                className="min-h-[38px] border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 font-mono-editorial text-xs font-bold text-[var(--ink)]"
              >
                {mirrorsForVariant.map((m) => (
                  <option key={m.index} value={m.index}>
                    {m.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy}
                onClick={() => seekBy(85)}
                className="editorial-btn-secondary min-h-[38px] px-3 py-1 font-mono-editorial text-xs"
              >
                <FastForward className="h-3.5 w-3.5" />
                <span>+85s Intro</span>
              </button>
            </div>
          </div>

          {statusText && (
            <p className="mx-auto mt-2 max-w-6xl font-mono-editorial text-[11px] text-[var(--red-text)]">
              {statusText}
            </p>
          )}
        </footer>
      )}
    </div>
  );
}
