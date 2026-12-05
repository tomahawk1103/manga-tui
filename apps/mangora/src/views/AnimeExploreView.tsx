import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Heart, Play, RefreshCw, Search, Tv } from "lucide-react";
import { CoverImage } from "../components/CoverImage";
import { getAnimeHomeFeed, searchAnimeCatalog } from "../lib/tauri";
import type {
  AnimeProviderId,
  AnimeSelection,
  AnimeSummaryDto,
  InitialAppState,
  StartAnimePlaybackRequest,
  ToggleAnimeFavoritePayload,
} from "../types/mangora";

interface AnimeExploreViewProps {
  appState: InitialAppState;
  isTauri: boolean;
  focusSearch?: boolean;
  onSelectProvider: (provider: AnimeProviderId) => void;
  onOpenAnime: (anime: AnimeSelection) => void;
  onStartPlayback: (req: StartAnimePlaybackRequest) => void;
  onToggleFavorite: (payload: ToggleAnimeFavoritePayload) => Promise<void>;
}

type TypeFilter = "all" | "Tv" | "Movie" | "Ova" | "Ona";

export function AnimeExploreView({
  appState,
  isTauri,
  focusSearch = false,
  onSelectProvider,
  onOpenAnime,
  onStartPlayback,
  onToggleFavorite,
}: AnimeExploreViewProps) {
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
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [items, setItems] = useState<AnimeSummaryDto[]>([]);
  const [resolvedProvider, setResolvedProvider] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const searchSeqRef = useRef(0);

  const runSearch = useCallback(
    async (nextQuery: string, targetPage: number) => {
      const reqId = ++searchSeqRef.current;
      setItems([]);
      setResolvedProvider(null);
      setLoading(true);
      setError(null);
      try {
        const trimmed = nextQuery.trim();
        if (!trimmed) {
          const feed = await getAnimeHomeFeed(activeProvider);
          if (reqId !== searchSeqRef.current) return;
          setItems(feed.recommendations);
          setResolvedProvider(feed.provider);
          setPage(1);
          setTotalPages(1);
        } else {
          const res = await searchAnimeCatalog(activeProvider, trimmed, targetPage);
          if (reqId !== searchSeqRef.current) return;
          setItems(res.items);
          setResolvedProvider(res.provider);
          setPage(res.currentPage);
          setTotalPages(Math.max(1, res.totalPages));
        }
      } catch (err) {
        if (reqId !== searchSeqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (reqId === searchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [activeProvider],
  );

  useEffect(() => {
    void runSearch(submittedQuery, page);
  }, [runSearch, submittedQuery, page]);

  const visibleItems = useMemo(() => {
    if (typeFilter === "all") return items;
    return items.filter((item) => item.animeType.toLowerCase() === typeFilter.toLowerCase());
  }, [items, typeFilter]);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSubmittedQuery(query);
  };

  return (
    <div className="space-y-6">
      <header className="space-y-3 border-b-2 border-[var(--ink)] pb-5">
        <p className="eyebrow">{isEn ? "Anime Catalog" : "Catálogo Anime"}</p>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl text-[var(--ink)] sm:text-5xl">
              {isEn ? "Explore" : "Explorar"}{" "}
              <em className="not-italic text-[var(--red-text)]">Anime</em>
            </h1>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {isTauri
                ? isEn
                  ? "Search AnimeAV1 and JKAnime directly with instant episode playback."
                  : "Busca series, películas y OVAs en AnimeAV1 y JKAnime con reproducción directa."
                : isEn
                  ? "Search AnimeAV1 and TioAnime directly with instant episode playback."
                  : "Busca series, películas y OVAs en AnimeAV1 y TioAnime con reproducción directa."}
            </p>
          </div>

          <div
            role="group"
            aria-label={isEn ? "Select anime provider" : "Elegir proveedor de anime"}
            className="inline-flex border-2 border-[var(--ink)] bg-[var(--paper)]"
          >
            {providerOptions.map((prov) => (
              <button
                key={prov.id}
                type="button"
                onClick={() => {
                  setPage(1);
                  onSelectProvider(prov.id);
                }}
                className={`cursor-pointer px-3.5 py-2 font-mono-editorial text-xs font-bold transition-colors ${
                  activeProvider === prov.id
                    ? "bg-[var(--red)] text-white"
                    : "text-[var(--ink)] hover:bg-[var(--surface)]"
                }`}
              >
                {prov.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            autoFocus={focusSearch}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn
                ? "Search anime (e.g. Edgerunners, Frieren, Dandadan)..."
                : "Buscar anime (ej. Edgerunners, Frieren, Dandadan)..."
            }
            className="min-h-[44px] w-full border-2 border-[var(--ink)] bg-[var(--paper)] py-2 pr-3 pl-10 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>
        <button type="submit" disabled={loading} className="editorial-btn-primary text-sm">
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>{isEn ? "Search" : "Buscar"}</span>
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "all", label: isEn ? "All" : "Todos" },
              { id: "Tv", label: "TV" },
              { id: "Movie", label: isEn ? "Movie" : "Película" },
              { id: "Ova", label: "OVA" },
              { id: "Ona", label: "ONA" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              data-selected={typeFilter === f.id}
              onClick={() => setTypeFilter(f.id)}
              className="editorial-chip min-h-[36px] px-3 py-1 font-mono-editorial text-xs"
            >
              {f.label}
            </button>
          ))}
        </div>

        <span className="font-mono-editorial text-xs text-[var(--muted)]">
          {submittedQuery.trim()
            ? `${visibleItems.length} ${isEn ? "results" : "resultados"} · ${isEn ? "Page" : "Página"} ${page}/${totalPages}`
            : isEn
              ? "Featured catalog picks"
              : "Destacados del catálogo"}
        </span>
      </div>

      {resolvedProvider && resolvedProvider !== activeProvider && (
        <div className="editorial-callout flex flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono-editorial text-xs text-[var(--ink)]">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-bold">
              {isEn
                ? `${activeProvider === "animeav1" ? "AnimeAV1" : "JKAnime"} is unreachable (possible network/Cloudflare block).`
                : `${activeProvider === "animeav1" ? "AnimeAV1" : "JKAnime"} no responde (posible bloqueo de red o Cloudflare).`}
            </p>
            <p className="text-[11px] text-[var(--muted)]">
              {isEn
                ? `Showing automatic fallback results from ${resolvedProvider === "jkanime" ? "JKAnime" : "AnimeAV1"}.`
                : `Mostrando resultados automáticamente desde ${resolvedProvider === "jkanime" ? "JKAnime" : "AnimeAV1"}.`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runSearch(submittedQuery, page)}
              className="editorial-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Retry" : "Reintentar"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                onSelectProvider(resolvedProvider as AnimeProviderId);
              }}
              className="editorial-btn-primary px-3 py-1.5 text-xs"
            >
              <span>
                {isEn
                  ? `Switch to ${resolvedProvider === "jkanime" ? "JKAnime" : "AnimeAV1"}`
                  : `Cambiar a ${resolvedProvider === "jkanime" ? "JKAnime" : "AnimeAV1"}`}
              </span>
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="editorial-callout flex flex-wrap items-center justify-between gap-3 px-4 py-3 font-mono-editorial text-xs text-[var(--red-text)]">
          <div className="min-w-0 flex-1 space-y-1">
            <p>{error}</p>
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
              onClick={() => void runSearch(submittedQuery, page)}
              className="editorial-btn-secondary px-3 py-1.5 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Retry" : "Reintentar"}</span>
            </button>
            {activeProvider === "jkanime" && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  onSelectProvider("animeav1");
                }}
                className="editorial-btn-primary px-3 py-1.5 text-xs"
              >
                <span>{isEn ? "Switch to AnimeAV1" : "Cambiar a AnimeAV1"}</span>
              </button>
            )}
            {activeProvider === "animeav1" && isTauri && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  onSelectProvider("jkanime");
                }}
                className="editorial-btn-primary px-3 py-1.5 text-xs"
              >
                <span>{isEn ? "Switch to JKAnime" : "Cambiar a JKAnime"}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse border-2 border-[var(--ink)] bg-[var(--surface)]"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.map((item) => (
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
                className="group relative aspect-video w-full cursor-pointer overflow-hidden border-b-2 border-[var(--ink)] bg-[var(--paper)]"
              >
                <CoverImage
                  src={item.coverUrl}
                  provider={item.provider}
                  title={item.title}
                  className="h-full w-full"
                  imgClassName="h-full w-full object-cover opacity-30 blur-xs scale-110"
                />
                <div className="absolute inset-0 flex items-center justify-center p-2.5">
                  <div className="h-full aspect-[2/3] overflow-hidden border-2 border-[var(--ink)] shadow-[3px_3px_0_var(--shadow-color)] transition-transform duration-200 group-hover:scale-105">
                    <CoverImage
                      src={item.coverUrl}
                      provider={item.provider}
                      title={item.title}
                      className="h-full w-full"
                    />
                  </div>
                </div>
                <span className="absolute top-2 left-2 border border-[var(--ink)] bg-[var(--bar-bg)] px-2 py-0.5 font-mono-editorial text-[10px] font-bold text-[var(--bar-fg)]">
                  {item.animeType}
                </span>
                <span className="absolute top-2 right-2 border border-[var(--ink)] bg-[var(--paper)] px-2 py-0.5 font-mono-editorial text-[10px] font-bold text-[var(--ink)]">
                  {item.status}
                </span>
              </button>

              <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                <div>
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
                    <h2 className="line-clamp-2 text-base font-bold text-[var(--ink)] hover:text-[var(--red-text)]">
                      {item.title}
                    </h2>
                  </button>
                  {item.synopsis && (
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">
                      {item.synopsis}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onStartPlayback({
                          provider: item.provider,
                          slug: item.slug,
                          preferredVariant: appState.animeVariant,
                          title: item.title,
                          coverUrl: item.coverUrl,
                        })
                      }
                      className="editorial-btn-primary min-h-[34px] px-3 py-1 text-xs"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{isEn ? "Watch" : "Ver"}</span>
                    </button>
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
                      className="editorial-btn-secondary min-h-[34px] px-2.5 py-1 text-xs"
                    >
                      <Tv className="h-3.5 w-3.5" />
                      <span>{isEn ? "Details" : "Ficha"}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-label={isEn ? "Toggle favorite" : "Alternar favorito"}
                    onClick={() => {
                      void onToggleFavorite({
                        provider: item.provider,
                        slug: item.slug,
                        title: item.title,
                        coverUrl: item.coverUrl,
                        status: item.status,
                      }).then(() => {
                        setItems((prev) =>
                          prev.map((x) =>
                            x.slug === item.slug && x.provider === item.provider
                              ? { ...x, isFavorite: !x.isFavorite }
                              : x,
                          ),
                        );
                      });
                    }}
                    className={`cursor-pointer border border-[var(--ink)] p-2 transition-colors ${
                      item.isFavorite
                        ? "bg-[var(--red)] text-white"
                        : "bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--surface)]"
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

      {!loading && visibleItems.length === 0 && (
        <div className="editorial-box-thin p-6 text-center font-mono-editorial text-xs text-[var(--muted)]">
          {isEn
            ? "No anime matched your filter or query."
            : "No se encontraron animes con esa búsqueda o filtro."}
        </div>
      )}

      {submittedQuery.trim() && totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="editorial-btn-secondary px-3 py-2 text-xs"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>{isEn ? "Previous" : "Anterior"}</span>
          </button>
          <span className="font-mono-editorial text-xs font-bold text-[var(--ink)]">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="editorial-btn-secondary px-3 py-2 text-xs"
          >
            <span>{isEn ? "Next" : "Siguiente"}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
