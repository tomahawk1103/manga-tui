import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  ExternalLink,
  Heart,
  Play,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import { CoverImage } from "../components/CoverImage";
import {
  getAnimeDetails,
  toggleAnimeEpisodeWatched,
  toggleAnimeFavorite,
} from "../lib/tauri";
import type {
  AnimeDetailsDto,
  AnimeEpisodeDto,
  AnimeSelection,
  StartAnimePlaybackRequest,
  UiLanguage,
} from "../types/mangora";

interface AnimeDetailViewProps {
  selection: AnimeSelection;
  language: UiLanguage;
  defaultVariant: string;
  refreshTick?: number;
  onBack: () => void;
  onStartPlayback: (req: StartAnimePlaybackRequest) => void;
  onOverviewRefresh: () => Promise<void>;
  onOpenExternal: (url: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const EPISODE_CHUNK_SIZE = 50;

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function AnimeDetailView({
  selection,
  language,
  defaultVariant,
  refreshTick = 0,
  onBack,
  onStartPlayback,
  onOverviewRefresh,
  onOpenExternal,
  onNotify,
}: AnimeDetailViewProps) {
  const isEn = language === "en";
  const [details, setDetails] = useState<AnimeDetailsDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [variant, setVariant] = useState<"sub" | "dub">(
    defaultVariant === "dub" ? "dub" : "sub",
  );
  const [epFilter, setEpFilter] = useState("");
  const [orderDesc, setOrderDesc] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await getAnimeDetails(selection.provider, selection.slug, selection.title);
      setDetails(next);
      setChunkIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [selection.provider, selection.slug, selection.title]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    if (refreshTick <= 0) return;
    let active = true;
    void getAnimeDetails(selection.provider, selection.slug, selection.title)
      .then((next) => {
        if (active) setDetails(next);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [refreshTick, selection.provider, selection.slug, selection.title]);

  const orderedEpisodes = useMemo(() => {
    if (!details) return [];
    const base = orderDesc ? [...details.episodes].reverse() : details.episodes;
    const term = epFilter.trim().toLowerCase();
    if (!term) return base;
    return base.filter(
      (ep) =>
        ep.number.toLowerCase().includes(term) ||
        (ep.title ?? "").toLowerCase().includes(term),
    );
  }, [details, orderDesc, epFilter]);

  const totalChunks = Math.max(1, Math.ceil(orderedEpisodes.length / EPISODE_CHUNK_SIZE));
  const safeChunk = Math.min(chunkIndex, totalChunks - 1);
  const visibleEpisodes = orderedEpisodes.slice(
    safeChunk * EPISODE_CHUNK_SIZE,
    (safeChunk + 1) * EPISODE_CHUNK_SIZE,
  );

  const handleToggleFavorite = async () => {
    if (!details) return;
    try {
      const res = await toggleAnimeFavorite({
        provider: details.provider,
        slug: details.slug,
        title: details.title,
        coverUrl: details.coverUrl,
        status: details.status,
      });
      setDetails((prev) => (prev ? { ...prev, isFavorite: res.isFavorite } : prev));
      await onOverviewRefresh();
      onNotify(
        res.isFavorite
          ? isEn
            ? "Added to anime favorites"
            : "Añadido a favoritos de anime"
          : isEn
            ? "Removed from anime favorites"
            : "Quitado de favoritos de anime",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleWatched = async (ep: AnimeEpisodeDto) => {
    if (!details) return;
    try {
      const res = await toggleAnimeEpisodeWatched({
        provider: details.provider,
        slug: details.slug,
        title: details.title,
        coverUrl: details.coverUrl,
        status: details.status,
        episodeNumber: ep.number,
        episodeId: ep.id,
        watched: !ep.isWatched,
      });
      setDetails((prev) => {
        if (!prev) return prev;
        const episodes = prev.episodes.map((item) =>
          item.number === ep.number ? { ...item, isWatched: res.isWatched } : item,
        );
        return {
          ...prev,
          episodes,
          watchedCount: episodes.filter((item) => item.isWatched).length,
        };
      });
      await onOverviewRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="editorial-btn-secondary px-3 py-2 text-xs"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{isEn ? "Back" : "Volver"}</span>
        </button>

        <button
          type="button"
          onClick={() => void loadDetails()}
          disabled={loading}
          className="editorial-btn-secondary px-3 py-2 text-xs"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{isEn ? "Refresh" : "Actualizar"}</span>
        </button>
      </div>

      {error && (
        <div className="editorial-callout px-4 py-3 font-mono-editorial text-xs text-[var(--red-text)]">
          {error}
        </div>
      )}

      {loading && !details ? (
        <div className="editorial-card p-8 font-mono-editorial text-xs text-[var(--muted)]">
          {isEn ? "Loading anime metadata and episodes..." : "Cargando ficha y episodios..."}
        </div>
      ) : details ? (
        <>
          {/* Hero Detail Card */}
          <section className="editorial-card overflow-hidden">
            <div className="grid gap-6 p-5 sm:p-7 md:grid-cols-[210px_1fr]">
              <div className="mx-auto w-44 md:mx-0 md:w-full">
                <div className="aspect-[2/3] overflow-hidden border-2 border-[var(--ink)] shadow-[4px_4px_0_var(--shadow-color)]">
                  <CoverImage
                    src={details.coverUrl}
                    provider={details.provider}
                    title={details.title}
                    className="h-full w-full"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="border border-[var(--ink)] bg-[var(--red)] px-2 py-0.5 font-mono-editorial text-[11px] font-bold text-white">
                    {details.providerLabel}
                  </span>
                  <span className="border border-[var(--ink)] bg-[var(--surface)] px-2 py-0.5 font-mono-editorial text-[11px] font-bold text-[var(--ink)]">
                    {details.animeType}
                  </span>
                  <span className="border border-[var(--ink)] bg-[var(--surface)] px-2 py-0.5 font-mono-editorial text-[11px] text-[var(--ink)]">
                    {details.status}
                  </span>
                  {typeof details.score === "number" && (
                    <span className="inline-flex items-center gap-1 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[11px] font-bold text-[var(--bar-fg)]">
                      <Star className="h-3 w-3 fill-current" />
                      {details.score.toFixed(1)}
                    </span>
                  )}
                </div>

                <h1 className="font-display text-3xl text-[var(--ink)] sm:text-4xl">
                  {details.title}
                </h1>

                {details.synopsis && (
                  <p className="max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
                    {details.synopsis}
                  </p>
                )}

                {details.genres.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {details.genres.map((genre) => (
                      <span
                        key={genre}
                        className="border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 font-mono-editorial text-[11px] text-[var(--ink)]"
                      >
                        {genre}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={details.episodes.length === 0}
                    onClick={() =>
                      onStartPlayback({
                        provider: details.provider,
                        slug: details.slug,
                        episodeNumber: details.nextEpisodeNumber ?? details.episodes[0]?.number,
                        preferredVariant: variant,
                        title: details.title,
                        coverUrl: details.coverUrl,
                        sourceProvider: details.sourceProvider ?? null,
                      })
                    }
                    className="editorial-btn-primary text-sm"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>
                      {isEn ? "Watch" : "Ver"}{" "}
                      {details.nextEpisodeNumber ? `Ep. ${details.nextEpisodeNumber}` : ""}
                    </span>
                  </button>

                  <div
                    role="group"
                    aria-label={isEn ? "Audio/Subtitles" : "Idioma"}
                    className="inline-flex border-2 border-[var(--ink)] bg-[var(--paper)]"
                  >
                    {(["sub", "dub"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVariant(v)}
                        className={`min-h-[42px] cursor-pointer px-3 font-mono-editorial text-xs font-bold uppercase ${
                          variant === v
                            ? "bg-[var(--ink)] text-[var(--paper)]"
                            : "text-[var(--ink)] hover:bg-[var(--surface)]"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleToggleFavorite()}
                    className={`editorial-btn-secondary text-sm ${
                      details.isFavorite ? "bg-[var(--red)] text-white" : ""
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${details.isFavorite ? "fill-current" : ""}`} />
                    <span>
                      {details.isFavorite
                        ? isEn
                          ? "In Favorites"
                          : "En Favoritos"
                        : isEn
                          ? "Favorite"
                          : "Favorito"}
                    </span>
                  </button>

                  {details.malId && (
                    <button
                      type="button"
                      onClick={() =>
                        void onOpenExternal(`https://myanimelist.net/anime/${details.malId}`)
                      }
                      className="editorial-btn-secondary px-3 py-2 text-xs"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>MAL</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Episodes List */}
          <section className="editorial-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-3">
              <div>
                <h2 className="font-display text-2xl text-[var(--ink)]">
                  {isEn ? "Episodes" : "Episodios"} ({details.episodes.length})
                </h2>
                <p className="font-mono-editorial text-xs text-[var(--muted)]">
                  {details.watchedCount} / {details.episodes.length}{" "}
                  {isEn ? "watched" : "vistos"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]" />
                  <input
                    type="search"
                    value={epFilter}
                    onChange={(e) => {
                      setEpFilter(e.target.value);
                      setChunkIndex(0);
                    }}
                    placeholder={isEn ? "Filter ep..." : "Filtrar ep..."}
                    className="min-h-[36px] w-40 border border-[var(--ink)] bg-[var(--paper)] py-1 pr-2 pl-8 text-xs text-[var(--ink)]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setOrderDesc((prev) => !prev)}
                  className="editorial-btn-secondary min-h-[36px] px-3 py-1 text-xs"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                  <span>{orderDesc ? (isEn ? "Newest" : "Desc") : isEn ? "Oldest" : "Asc"}</span>
                </button>
              </div>
            </div>

            {totalChunks > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: totalChunks }).map((_, idx) => {
                  const start = idx * EPISODE_CHUNK_SIZE + 1;
                  const end = Math.min(orderedEpisodes.length, (idx + 1) * EPISODE_CHUNK_SIZE);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setChunkIndex(idx)}
                      className={`cursor-pointer border border-[var(--ink)] px-2.5 py-1 font-mono-editorial text-xs font-bold ${
                        safeChunk === idx
                          ? "bg-[var(--ink)] text-[var(--paper)]"
                          : "bg-[var(--surface)] text-[var(--ink)]"
                      }`}
                    >
                      {start}–{end}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              {visibleEpisodes.map((ep) => {
                const pct =
                  ep.durationSeconds > 0
                    ? Math.min(100, Math.round((ep.progressSeconds / ep.durationSeconds) * 100))
                    : 0;
                return (
                  <div
                    key={ep.number}
                    className={`flex items-center justify-between gap-3 border-2 border-[var(--ink)] p-3 transition-colors ${
                      ep.isWatched ? "bg-[var(--surface)] opacity-85" : "bg-[var(--paper)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onStartPlayback({
                          provider: details.provider,
                          slug: details.slug,
                          episodeNumber: ep.number,
                          preferredVariant: variant,
                          title: details.title,
                          coverUrl: details.coverUrl,
                          sourceProvider: details.sourceProvider ?? null,
                        })
                      }
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="border border-[var(--ink)] bg-[var(--red)] px-1.5 py-0.5 font-mono-editorial text-[11px] font-bold text-white">
                          EP. {ep.number}
                        </span>
                        <span className="truncate text-sm font-bold text-[var(--ink)]">
                          {ep.title || `${isEn ? "Episode" : "Episodio"} ${ep.number}`}
                        </span>
                      </div>
                      {ep.durationSeconds > 0 && (
                        <div className="mt-1.5 space-y-1">
                          <div className="font-mono-editorial text-[10px] text-[var(--muted)]">
                            {formatDuration(ep.progressSeconds)} / {formatDuration(ep.durationSeconds)}
                          </div>
                          <div className="h-1 w-full bg-[var(--line)]">
                            <div className="h-full bg-[var(--red)]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        title={
                          ep.isWatched
                            ? isEn
                              ? "Mark unwatched"
                              : "Desmarcar visto"
                            : isEn
                              ? "Mark watched"
                              : "Marcar visto"
                        }
                        onClick={() => void handleToggleWatched(ep)}
                        className={`cursor-pointer border border-[var(--ink)] p-2 ${
                          ep.isWatched
                            ? "bg-[var(--ok)] text-white"
                            : "bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--paper)]"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onStartPlayback({
                            provider: details.provider,
                            slug: details.slug,
                            episodeNumber: ep.number,
                            preferredVariant: variant,
                            title: details.title,
                            coverUrl: details.coverUrl,
                            sourceProvider: details.sourceProvider ?? null,
                          })
                        }
                        className="editorial-btn-primary min-h-[34px] px-2.5 py-1 text-xs"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
