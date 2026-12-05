import { useCallback, useEffect, useRef, useState } from "react";
import {
  Compass,
  Flame,
  Heart,
  History,
  Play,
  RefreshCw,
  Sparkles,
  Tv,
  Zap,
} from "lucide-react";
import { AnimeBackdropArt } from "../components/AnimeBackdropArt";
import { CoverImage } from "../components/CoverImage";
import { getAnimeHomeFeed } from "../lib/tauri";
import type {
  AnimeHomeFeedDto,
  AnimeLibraryItemDto,
  AnimeOverviewDto,
  AnimeProviderId,
  AnimeSelection,
  AnimeTheme,
  InitialAppState,
  StartAnimePlaybackRequest,
  ToggleAnimeFavoritePayload,
} from "../types/mangora";

interface AnimeHomeViewProps {
  appState: InitialAppState;
  overview: AnimeOverviewDto | null;
  overviewLoading: boolean;
  animeTheme: AnimeTheme;
  isTauri: boolean;
  onSelectTheme: (theme: AnimeTheme) => void;
  onSelectProvider: (provider: AnimeProviderId) => void;
  onRefreshOverview: () => Promise<void>;
  onOpenAnime: (anime: AnimeSelection) => void;
  onStartPlayback: (req: StartAnimePlaybackRequest) => void;
  onToggleFavorite: (payload: ToggleAnimeFavoritePayload) => Promise<void>;
  onExplore: () => void;
}

type HomeAnimeTab = "airing" | "recommended" | "favorites" | "history";

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function progressPercent(pos: number, dur: number): number {
  if (!dur || dur <= 0) return 0;
  return Math.max(2, Math.min(100, Math.round((pos / dur) * 100)));
}

export function AnimeHomeView({
  appState,
  overview,
  overviewLoading,
  animeTheme,
  isTauri,
  onSelectTheme,
  onSelectProvider,
  onRefreshOverview,
  onOpenAnime,
  onStartPlayback,
  onToggleFavorite,
  onExplore,
}: AnimeHomeViewProps) {
  const isEn = appState.uiLanguage === "en";
  const activeProvider: AnimeProviderId = isTauri
    ? appState.animeProvider === "jkanime"
      ? "jkanime"
      : "animeav1"
    : appState.animeProvider === "tioanime"
      ? "tioanime"
      : "animeav1";
  const providerOptions = isTauri
    ? ([
        { id: "animeav1", label: "AnimeAV1" },
        { id: "jkanime", label: "JKAnime" },
      ] as const)
    : ([
        { id: "animeav1", label: "AnimeAV1" },
        { id: "tioanime", label: "TioAnime" },
      ] as const);
  const [feed, setFeed] = useState<AnimeHomeFeedDto | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<HomeAnimeTab>("airing");
  const feedSeqRef = useRef(0);

  const loadFeed = useCallback(async () => {
    const reqId = ++feedSeqRef.current;
    setFeed(null);
    setFeedLoading(true);
    setFeedError(null);
    try {
      const next = await getAnimeHomeFeed(activeProvider);
      if (reqId !== feedSeqRef.current) return;
      setFeed(next);
    } catch (err) {
      if (reqId !== feedSeqRef.current) return;
      setFeedError(err instanceof Error ? err.message : String(err));
    } finally {
      if (reqId === feedSeqRef.current) {
        setFeedLoading(false);
      }
    }
  }, [activeProvider]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const heroResume: AnimeLibraryItemDto | null =
    overview?.continueWatching.find((item) => item.provider === activeProvider) ?? null;
  const heroRecent = feed?.recentEpisodes[0] ?? null;
  const heroRec = feed?.recommendations[0] ?? null;

  return (
    <div className="space-y-8">
      {/* Widescreen Hero Broadcast Stage */}
      <section className="editorial-card relative overflow-hidden">
        <AnimeBackdropArt theme={animeTheme} />

        <div className="relative z-10 space-y-6 p-5 sm:p-7">
          {/* Top Atmosphere + Source Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border-2 border-[var(--ink)] bg-[var(--paper)] px-2.5 py-1 font-mono-editorial text-[11px] font-bold uppercase tracking-wider text-[var(--red-text)]">
                {animeTheme === "edgerunners" ? "NETWATCH // STREAM.SYS" : "HANAMI // ANIME STAGE"}
              </span>
              <span className="border border-[var(--ink)] bg-[var(--surface)] px-2 py-1 font-mono-editorial text-[11px] font-bold text-[var(--ink)]">
                {appState.animeVariant.toUpperCase()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Atmosphere Switch */}
              <div
                role="group"
                aria-label={isEn ? "Anime atmosphere" : "Ambiente Anime"}
                className="inline-flex border-2 border-[var(--ink)] bg-[var(--paper)]"
              >
                <button
                  type="button"
                  onClick={() => onSelectTheme("edgerunners")}
                  className={`flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold transition-colors ${
                    animeTheme === "edgerunners"
                      ? "bg-[var(--red)] text-white"
                      : "text-[var(--ink)] hover:bg-[var(--surface)]"
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edgerunners</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectTheme("sakura")}
                  className={`flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold transition-colors ${
                    animeTheme === "sakura"
                      ? "bg-[var(--red)] text-white"
                      : "text-[var(--ink)] hover:bg-[var(--surface)]"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sakura</span>
                </button>
              </div>

              {/* Provider Switch */}
              <div
                role="group"
                aria-label={isEn ? "Anime catalog" : "Fuente de Anime"}
                className="inline-flex border-2 border-[var(--ink)] bg-[var(--paper)]"
              >
                {providerOptions.map((prov) => (
                  <button
                    key={prov.id}
                    type="button"
                    onClick={() => onSelectProvider(prov.id)}
                    className={`cursor-pointer px-2.5 py-1.5 font-mono-editorial text-[11px] font-bold transition-colors ${
                      activeProvider === prov.id
                        ? "bg-[var(--ink)] text-[var(--paper)]"
                        : "text-[var(--ink)] hover:bg-[var(--surface)]"
                    }`}
                  >
                    {prov.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hero Content Grid (16:9 Cinema Predisposition) */}
          <div className="grid items-center gap-6 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-4">
              <p className="eyebrow">
                {heroResume
                  ? isEn
                    ? "Resume Watching"
                    : "Continuar viendo"
                  : isEn
                    ? "Anime Broadcast Hub"
                    : "Cartelera de Emisión"}
              </p>

              {heroResume ? (
                <>
                  <h1 className="font-display text-3xl sm:text-5xl text-[var(--ink)]">
                    {heroResume.title}
                  </h1>
                  <p className="font-mono-editorial text-xs text-[var(--muted)]">
                    {heroResume.providerLabel} ·{" "}
                    {heroResume.lastEpisodeNumber
                      ? `Ep. ${heroResume.lastEpisodeNumber}`
                      : isEn
                        ? "In progress"
                        : "En curso"}
                    {heroResume.durationSeconds > 0
                      ? ` · ${formatClock(heroResume.progressSeconds)} / ${formatClock(heroResume.durationSeconds)}`
                      : ""}
                  </p>
                  {heroResume.durationSeconds > 0 && (
                    <div className="h-2 max-w-md border border-[var(--ink)] bg-[var(--surface)]">
                      <div
                        className="h-full bg-[var(--red)]"
                        style={{
                          width: `${progressPercent(heroResume.progressSeconds, heroResume.durationSeconds)}%`,
                        }}
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onStartPlayback({
                          provider: heroResume.provider,
                          slug: heroResume.slug,
                          episodeNumber: heroResume.lastEpisodeNumber,
                          preferredVariant: appState.animeVariant,
                          title: heroResume.title,
                          coverUrl: heroResume.coverUrl,
                        })
                      }
                      className="editorial-btn-primary text-sm"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      <span>
                        {isEn ? "Resume" : "Reanudar"}{" "}
                        {heroResume.lastEpisodeNumber ? `Ep. ${heroResume.lastEpisodeNumber}` : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAnime({
                          provider: heroResume.provider,
                          slug: heroResume.slug,
                          title: heroResume.title,
                          coverUrl: heroResume.coverUrl,
                        })
                      }
                      className="editorial-btn-secondary text-sm"
                    >
                      <Tv className="h-4 w-4" aria-hidden="true" />
                      <span>{isEn ? "Episodes & Details" : "Episodios y ficha"}</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="font-display text-4xl sm:text-5xl text-[var(--ink)]">
                    {isEn ? "Night broadcast," : "Emisión directa,"}
                    <em className="block not-italic text-[var(--red-text)]">
                      {isEn ? "zero friction." : "en tu pantalla."}
                    </em>
                  </h1>
                  <p className="max-w-xl text-sm text-[var(--muted)] sm:text-base">
                    {isEn
                      ? "Stream episodes directly inside Mangora with local HLS proxy, automatic mirror fallback, and shared SQLite history with manga-tui."
                      : "Reproduce episodios dentro de Mangora con proxy HLS local, cambio automático de servidor y progreso compartido con manga-tui."}
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {heroRecent ? (
                      <button
                        type="button"
                        onClick={() =>
                          onStartPlayback({
                            provider: heroRecent.provider,
                            slug: heroRecent.slug,
                            episodeNumber: heroRecent.episodeNumber,
                            preferredVariant: appState.animeVariant,
                            title: heroRecent.animeTitle,
                            coverUrl: heroRecent.coverUrl,
                          })
                        }
                        className="editorial-btn-primary text-sm"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>
                          {heroRecent.animeTitle} · Ep. {heroRecent.episodeNumber}
                        </span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={onExplore}
                      className={heroRecent ? "editorial-btn-secondary text-sm" : "editorial-btn-primary text-sm"}
                    >
                      <Compass className="h-4 w-4" aria-hidden="true" />
                      <span>{isEn ? "Explore Anime Catalog" : "Explorar catálogo"}</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Widescreen 16:9 Feature Preview Card */}
            <div className="border-2 border-[var(--ink)] bg-[var(--surface)] shadow-[4px_4px_0_var(--shadow-color)]">
              <div className="relative aspect-video w-full overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--paper)]">
                {heroResume?.coverUrl || heroRecent?.coverUrl || heroRec?.coverUrl ? (
                  <>
                    <CoverImage
                      src={heroResume?.coverUrl ?? heroRecent?.coverUrl ?? heroRec?.coverUrl}
                      provider={heroResume?.provider ?? heroRecent?.provider ?? heroRec?.provider}
                      title={heroResume?.title ?? heroRecent?.animeTitle ?? heroRec?.title ?? "AN"}
                      className="h-full w-full"
                      imgClassName="h-full w-full object-cover opacity-35 blur-xs scale-110"
                    />
                    <div className="absolute inset-0 flex items-center justify-center p-3">
                      <div className="h-full aspect-[2/3] overflow-hidden border-2 border-[var(--ink)] shadow-[4px_4px_0_var(--shadow-color)]">
                        <CoverImage
                          src={heroResume?.coverUrl ?? heroRecent?.coverUrl ?? heroRec?.coverUrl}
                          provider={heroResume?.provider ?? heroRecent?.provider ?? heroRec?.provider}
                          title={heroResume?.title ?? heroRecent?.animeTitle ?? heroRec?.title ?? "AN"}
                          className="h-full w-full"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="screentone-bg flex h-full w-full items-center justify-center p-4 text-center">
                    <div>
                      <div className="font-display text-2xl text-[var(--ink)]">MANGORA // ANIME</div>
                      <div className="font-mono-editorial text-xs text-[var(--muted)]">
                        {isEn ? "Ready to stream" : "Listo para emitir"}
                      </div>
                    </div>
                  </div>
                )}

                <span className="absolute top-2 left-2 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[10px] font-bold text-[var(--bar-fg)]">
                  {activeProvider === "jkanime"
                    ? "JKANIME"
                    : activeProvider === "tioanime"
                      ? "TIOANIME"
                      : "ANIMEAV1"}
                </span>
              </div>

              <div className="grid grid-cols-3 divide-x divide-[var(--line)] bg-[var(--paper)] text-center">
                <div className="px-2 py-2.5">
                  <div className="font-display text-xl text-[var(--ink)]">
                    {overview?.continueWatching.length ?? 0}
                  </div>
                  <div className="font-mono-editorial text-[10px] uppercase text-[var(--muted)]">
                    {isEn ? "Active" : "En curso"}
                  </div>
                </div>
                <div className="px-2 py-2.5">
                  <div className="font-display text-xl text-[var(--ink)]">
                    {overview?.totalWatchedEpisodes ?? 0}
                  </div>
                  <div className="font-mono-editorial text-[10px] uppercase text-[var(--muted)]">
                    {isEn ? "Watched" : "Vistos"}
                  </div>
                </div>
                <div className="px-2 py-2.5">
                  <div className="font-display text-xl text-[var(--red-text)]">
                    {overview?.totalFavorites ?? 0}
                  </div>
                  <div className="font-mono-editorial text-[10px] uppercase text-[var(--muted)]">
                    {isEn ? "Favorites" : "Favoritos"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {feed && feed.provider !== activeProvider && (
        <div className="editorial-callout flex flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono-editorial text-xs text-[var(--ink)]">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-bold">
              {isEn
                ? `${activeProvider === "animeav1" ? "AnimeAV1" : "JKAnime"} is unreachable (possible network/Cloudflare block).`
                : `${activeProvider === "animeav1" ? "AnimeAV1" : "JKAnime"} no responde (posible bloqueo de red o Cloudflare).`}
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              {isEn
                ? `Showing automatic fallback results from ${feed.providerLabel}.`
                : `Mostrando resultados automáticamente desde ${feed.providerLabel}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadFeed()}
              className="editorial-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Retry" : "Reintentar"}</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectProvider(feed.provider as AnimeProviderId)}
              className="editorial-btn-primary px-3 py-1.5 text-xs"
            >
              <span>
                {isEn ? `Switch to ${feed.providerLabel}` : `Cambiar a ${feed.providerLabel}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {feedError && (
        <div className="editorial-callout flex flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono-editorial text-xs text-[var(--red-text)]">
          <div className="min-w-0 flex-1 space-y-1">
            <p>{feedError}</p>
            {activeProvider === "jkanime" && !isTauri && (
              <p className="text-[11px] text-[var(--muted)]">
                {isEn
                  ? "JKAnime blocks requests from the web proxy. Use AnimeAV1 here or open Mangora Desktop/Android for JKAnime."
                  : "JKAnime bloquea el proxy web. Usa AnimeAV1 en web o abre Mangora Desktop/Android para JKAnime."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadFeed()}
              className="editorial-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Retry" : "Reintentar"}</span>
            </button>
            {activeProvider === "jkanime" && (
              <button
                type="button"
                onClick={() => onSelectProvider("animeav1")}
                className="editorial-btn-primary px-3 py-1.5 text-xs"
              >
                <span>{isEn ? "Switch to AnimeAV1" : "Cambiar a AnimeAV1"}</span>
              </button>
            )}
            {activeProvider === "animeav1" && isTauri && (
              <button
                type="button"
                onClick={() => onSelectProvider("jkanime")}
                className="editorial-btn-primary px-3 py-1.5 text-xs"
              >
                <span>{isEn ? "Switch to JKAnime" : "Cambiar a JKAnime"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Continue Watching Widescreen Strip */}
      {overview && overview.continueWatching.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl text-[var(--ink)]">
              {isEn ? "Continue Watching" : "Continuar viendo"}
            </h2>
            <button
              type="button"
              onClick={() => void onRefreshOverview()}
              disabled={overviewLoading}
              className="editorial-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${overviewLoading ? "animate-spin" : ""}`} />
              <span>{isEn ? "Refresh" : "Actualizar"}</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {overview.continueWatching.slice(0, 6).map((item) => {
              const pct = progressPercent(item.progressSeconds, item.durationSeconds);
              return (
                <article
                  key={`${item.provider}:${item.slug}`}
                  className="editorial-card-muted flex flex-col overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onStartPlayback({
                        provider: item.provider,
                        slug: item.slug,
                        episodeNumber: item.lastEpisodeNumber,
                        preferredVariant: appState.animeVariant,
                        title: item.title,
                        coverUrl: item.coverUrl,
                      })
                    }
                    className="group relative aspect-video w-full cursor-pointer overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--paper)] text-left"
                  >
                    <CoverImage
                      src={item.coverUrl}
                      provider={item.provider}
                      title={item.title}
                      className="h-full w-full"
                      imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                      <span className="border-2 border-[var(--ink)] bg-[var(--red)] p-3 text-white shadow-[3px_3px_0_var(--shadow-color)]">
                        <Play className="h-5 w-5 fill-current" />
                      </span>
                    </div>
                    {item.lastEpisodeNumber && (
                      <span className="absolute top-2 left-2 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[11px] font-bold text-[var(--bar-fg)]">
                        EP. {item.lastEpisodeNumber}
                      </span>
                    )}
                    <span className="absolute top-2 right-2 border border-[var(--ink)] bg-[var(--paper)] px-2 py-0.5 font-mono-editorial text-[10px] font-bold text-[var(--ink)]">
                      {item.providerLabel}
                    </span>
                    {pct > 0 && (
                      <div className="absolute right-0 bottom-0 left-0 h-1.5 bg-black/60">
                        <div className="h-full bg-[var(--red)]" style={{ width: `${pct}%` }} />
                      </div>
                    )}
                  </button>

                  <div className="flex flex-1 items-center justify-between gap-2 p-3">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAnime({
                          provider: item.provider,
                          slug: item.slug,
                          title: item.title,
                          coverUrl: item.coverUrl,
                        })
                      }
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <h3 className="truncate font-bold text-sm text-[var(--ink)] hover:text-[var(--red-text)]">
                        {item.title}
                      </h3>
                      <p className="font-mono-editorial text-[11px] text-[var(--muted)]">
                        {item.durationSeconds > 0
                          ? `${formatClock(item.progressSeconds)} / ${formatClock(item.durationSeconds)}`
                          : `${item.watchedEpisodesCount} ${isEn ? "watched" : "vistos"}`}
                      </p>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Broadcast Feed & Library Tabs */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--ink)] pb-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                {
                  id: "airing",
                  label: isEn ? "Latest Episodes" : "Episodios recientes",
                  icon: Flame,
                },
                {
                  id: "recommended",
                  label: isEn ? "Recommended" : "Recomendados",
                  icon: Sparkles,
                },
                {
                  id: "favorites",
                  label: `${isEn ? "Favorites" : "Favoritos"} (${overview?.favorites.length ?? 0})`,
                  icon: Heart,
                },
                {
                  id: "history",
                  label: `${isEn ? "History" : "Historial"} (${overview?.recentHistory.length ?? 0})`,
                  icon: History,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex cursor-pointer items-center gap-2 border-2 border-[var(--ink)] px-3 py-1.5 font-mono-editorial text-xs font-bold transition-colors ${
                    active
                      ? "bg-[var(--ink)] text-[var(--paper)] shadow-[3px_3px_0_var(--red)]"
                      : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void loadFeed()}
            disabled={feedLoading}
            className="editorial-btn-secondary px-3 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${feedLoading ? "animate-spin" : ""}`} />
            <span>{isEn ? "Reload feed" : "Recargar"}</span>
          </button>
        </div>

        {activeTab === "airing" && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {feedLoading &&
              Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={`airing-skel-${idx}`}
                  className="h-56 animate-pulse border-2 border-[var(--ink)] bg-[var(--surface)]"
                />
              ))}

            {!feedLoading &&
              (feed?.recentEpisodes ?? []).map((ep) => (
              <article
                key={`${ep.provider}:${ep.slug}:${ep.episodeNumber}`}
                className="editorial-card-muted flex flex-col overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    onStartPlayback({
                      provider: ep.provider,
                      slug: ep.slug,
                      episodeNumber: ep.episodeNumber,
                      preferredVariant: appState.animeVariant,
                      title: ep.animeTitle,
                      coverUrl: ep.coverUrl,
                    })
                  }
                  className="group relative aspect-video w-full cursor-pointer overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--paper)] text-left"
                >
                  <CoverImage
                    src={ep.coverUrl}
                    provider={ep.provider}
                    title={ep.animeTitle}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="border-2 border-[var(--ink)] bg-[var(--red)] p-3 text-white shadow-[3px_3px_0_var(--shadow-color)]">
                      <Play className="h-5 w-5 fill-current" />
                    </span>
                  </div>
                  <span className="absolute top-2 left-2 border border-[var(--ink)] bg-[var(--red)] px-2 py-0.5 font-mono-editorial text-[11px] font-bold text-white">
                    EP. {ep.episodeNumber}
                  </span>
                  {ep.airedLabel && (
                    <span className="absolute right-2 bottom-2 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[10px] text-[var(--bar-fg)]">
                      {ep.airedLabel}
                    </span>
                  )}
                </button>

                <div className="flex items-center justify-between gap-2 p-3">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAnime({
                        provider: ep.provider,
                        slug: ep.slug,
                        title: ep.animeTitle,
                        coverUrl: ep.coverUrl,
                      })
                    }
                    className="min-w-0 flex-1 cursor-pointer text-left"
                  >
                    <h3 className="truncate text-sm font-bold text-[var(--ink)] hover:text-[var(--red-text)]">
                      {ep.animeTitle}
                    </h3>
                    <span className="font-mono-editorial text-[11px] text-[var(--muted)]">
                      {ep.providerLabel}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={isEn ? "Toggle favorite" : "Alternar favorito"}
                    onClick={() =>
                      void onToggleFavorite({
                        provider: ep.provider,
                        slug: ep.slug,
                        title: ep.animeTitle,
                        coverUrl: ep.coverUrl,
                      })
                    }
                    className={`cursor-pointer border border-[var(--ink)] p-2 transition-colors ${
                      ep.isFavorite
                        ? "bg-[var(--red)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${ep.isFavorite ? "fill-current" : ""}`} />
                  </button>
                </div>
              </article>
            ))}

            {!feedLoading && (feed?.recentEpisodes.length ?? 0) === 0 && (
              <div className="editorial-box-thin col-span-full p-6 text-center font-mono-editorial text-xs text-[var(--muted)]">
                {isTauri
                  ? isEn
                    ? "No recent episodes loaded yet. Try reloading or switching between AnimeAV1 and JKAnime."
                    : "No hay episodios recientes cargados todavía. Prueba recargar o alternar entre AnimeAV1 y JKAnime."
                  : isEn
                    ? "No recent episodes loaded yet. Try reloading or switching between AnimeAV1 and TioAnime."
                    : "No hay episodios recientes cargados todavía. Prueba recargar o alternar entre AnimeAV1 y TioAnime."}
              </div>
            )}
          </div>
        )}

        {activeTab === "recommended" && (
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {feedLoading &&
              Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={`rec-skel-${idx}`}
                  className="h-72 animate-pulse border-2 border-[var(--ink)] bg-[var(--surface)]"
                />
              ))}

            {!feedLoading &&
              (feed?.recommendations ?? []).map((item) => (
              <article
                key={`${item.provider}:${item.slug}`}
                className="editorial-card-muted flex flex-col overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    onOpenAnime({
                      provider: item.provider,
                      slug: item.slug,
                      title: item.title,
                      coverUrl: item.coverUrl,
                    })
                  }
                  className="group relative aspect-[3/4] w-full cursor-pointer overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--paper)]"
                >
                  <CoverImage
                    src={item.coverUrl}
                    provider={item.provider}
                    title={item.title}
                    className="h-full w-full"
                    imgClassName="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="absolute top-2 left-2 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[10px] font-bold text-[var(--bar-fg)]">
                    {item.animeType}
                  </span>
                </button>
                <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAnime({
                        provider: item.provider,
                        slug: item.slug,
                        title: item.title,
                        coverUrl: item.coverUrl,
                      })
                    }
                    className="cursor-pointer text-left"
                  >
                    <h3 className="line-clamp-2 text-sm font-bold text-[var(--ink)] hover:text-[var(--red-text)]">
                      {item.title}
                    </h3>
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-editorial text-[11px] text-[var(--muted)]">
                      {item.status}
                    </span>
                    <button
                      type="button"
                      aria-label={isEn ? "Toggle favorite" : "Alternar favorito"}
                      onClick={() =>
                        void onToggleFavorite({
                          provider: item.provider,
                          slug: item.slug,
                          title: item.title,
                          coverUrl: item.coverUrl,
                          status: item.status,
                        })
                      }
                      className={`cursor-pointer border border-[var(--ink)] p-1.5 ${
                        item.isFavorite ? "bg-[var(--red)] text-white" : "bg-[var(--paper)] text-[var(--ink)]"
                      }`}
                    >
                      <Heart className={`h-3.5 w-3.5 ${item.isFavorite ? "fill-current" : ""}`} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {activeTab === "recommended" && !feedLoading && (feed?.recommendations.length ?? 0) === 0 && (
          <div className="editorial-box-thin p-6 text-center font-mono-editorial text-xs text-[var(--muted)]">
            {isEn
              ? "No recommendations loaded yet for this source."
              : "No hay recomendaciones cargadas todavía para este proveedor."}
          </div>
        )}

        {(activeTab === "favorites" || activeTab === "history") && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(activeTab === "favorites" ? overview?.favorites ?? [] : overview?.recentHistory ?? []).map(
              (item) => (
                <article
                  key={`${item.provider}:${item.slug}`}
                  className="editorial-card-muted flex items-center gap-3 p-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAnime({
                        provider: item.provider,
                        slug: item.slug,
                        title: item.title,
                        coverUrl: item.coverUrl,
                      })
                    }
                    className="h-24 w-16 shrink-0 cursor-pointer overflow-hidden border-2 border-[var(--ink)]"
                  >
                    <CoverImage
                      src={item.coverUrl}
                      provider={item.provider}
                      title={item.title}
                      className="h-full w-full"
                    />
                  </button>
                  <div className="min-w-0 flex-1 space-y-1">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAnime({
                          provider: item.provider,
                          slug: item.slug,
                          title: item.title,
                          coverUrl: item.coverUrl,
                        })
                      }
                      className="block w-full cursor-pointer truncate text-left text-sm font-bold text-[var(--ink)] hover:text-[var(--red-text)]"
                    >
                      {item.title}
                    </button>
                    <div className="font-mono-editorial text-[11px] text-[var(--muted)]">
                      {item.providerLabel} · {item.watchedEpisodesCount}{" "}
                      {isEn ? "ep. watched" : "ep. vistos"}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onStartPlayback({
                            provider: item.provider,
                            slug: item.slug,
                            episodeNumber: item.lastEpisodeNumber,
                            preferredVariant: appState.animeVariant,
                            title: item.title,
                            coverUrl: item.coverUrl,
                          })
                        }
                        className="editorial-btn-primary min-h-[32px] px-2.5 py-1 text-xs"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>{item.lastEpisodeNumber ? `Ep. ${item.lastEpisodeNumber}` : isEn ? "Watch" : "Ver"}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={isEn ? "Toggle favorite" : "Alternar favorito"}
                        onClick={() =>
                          void onToggleFavorite({
                            provider: item.provider,
                            slug: item.slug,
                            title: item.title,
                            coverUrl: item.coverUrl,
                            status: item.status,
                          })
                        }
                        className={`cursor-pointer border border-[var(--ink)] px-2 py-1 ${
                          item.isFavorite
                            ? "bg-[var(--red)] text-white"
                            : "bg-[var(--paper)] text-[var(--ink)]"
                        }`}
                      >
                        <Heart className={`h-3.5 w-3.5 ${item.isFavorite ? "fill-current" : ""}`} />
                      </button>
                    </div>
                  </div>
                </article>
              ),
            )}

            {(activeTab === "favorites" ? overview?.favorites.length ?? 0 : overview?.recentHistory.length ?? 0) ===
              0 && (
              <div className="editorial-box-thin col-span-full p-6 text-center font-mono-editorial text-xs text-[var(--muted)]">
                {activeTab === "favorites"
                  ? isEn
                    ? "No favorite anime saved yet."
                    : "Todavía no has marcado ningún anime como favorito."
                  : isEn
                    ? "Your anime watch history is empty."
                    : "Tu historial de anime todavía está vacío."}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
