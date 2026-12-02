import type {
  AnimeDetailsDto,
  AnimeHomeFeedDto,
  AnimeLibraryItemDto,
  AnimeMirrorDto,
  AnimeOverviewDto,
  AnimePlaybackEpisodeItem,
  AnimePlaybackProgressItem,
  AnimePlaybackSnapshotDto,
  AnimeSearchResultDto,
  SaveAnimeProgressPayload,
  StartAnimePlaybackRequest,
  ToggleAnimeEpisodeWatchedPayload,
  ToggleAnimeEpisodeWatchedResult,
  ToggleAnimeFavoritePayload,
  ToggleAnimeFavoriteResult,
} from "../types/mangora";

const DEFAULT_PUBLIC_API = "https://mangora-public-api.tomahawk1103.workers.dev/";
const STORAGE_KEY = "mangora.web.anime.v1";

const apiBase =
  import.meta.env.VITE_MANGORA_API_URL ||
  import.meta.env.VITE_MANGAONI_API_URL ||
  (import.meta.env.MODE === "mangaoni" ? "./api/mangaoni/" : DEFAULT_PUBLIC_API);

function baseHref(): string {
  return typeof document !== "undefined" ? document.baseURI : "https://localhost/";
}

function animeApiUrl(endpoint: string): URL {
  return new URL(endpoint, new URL(apiBase.replace(/\/?$/, "/"), baseHref()));
}

async function fetchJson<T>(url: URL, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { cache: "no-cache", signal: controller.signal });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = (data as { error?: string })?.error || `HTTP ${resp.status}`;
      throw new Error(msg);
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

interface StoredEpisodeState {
  watched: boolean;
  progressSeconds: number;
  durationSeconds: number;
  updatedAt: string;
}

interface StoredAnimeEntry {
  provider: string;
  providerLabel: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  status: string | null;
  isFavorite: boolean;
  lastWatchedAt: string | null;
  lastEpisodeNumber: string | null;
  episodes: Record<string, StoredEpisodeState>;
}

interface StoredAnimeDb {
  entries: Record<string, StoredAnimeEntry>;
}

function animeKey(provider: string, slug: string): string {
  return `${provider.trim().toLowerCase()}::${slug.trim()}`;
}

function normalizeAnimeProvider(provider?: string | null): "animeav1" | "tioanime" | "jkanime" {
  const norm = (provider ?? "").trim().toLowerCase();
  if (norm === "tioanime") return "tioanime";
  if (norm === "jkanime") return "jkanime";
  return "animeav1";
}

function providerLabelFor(provider: string): string {
  const norm = provider.trim().toLowerCase();
  if (norm === "jkanime") return "JKAnime";
  if (norm === "tioanime") return "TioAnime";
  return "AnimeAV1";
}

function loadDb(): StoredAnimeDb {
  if (typeof window === "undefined") return { entries: {} };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { entries: {} };
    const parsed = JSON.parse(raw) as Partial<StoredAnimeDb>;
    return {
      entries: parsed && typeof parsed.entries === "object" && parsed.entries ? parsed.entries : {},
    };
  } catch {
    return { entries: {} };
  }
}

function saveDb(db: StoredAnimeDb): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors
  }
}

function ensureEntry(
  db: StoredAnimeDb,
  meta: {
    provider: string;
    slug: string;
    title: string;
    coverUrl?: string | null;
    status?: string | null;
  },
): StoredAnimeEntry {
  const key = animeKey(meta.provider, meta.slug);
  const existing = db.entries[key];
  if (existing) {
    if (meta.title) existing.title = meta.title;
    if (meta.coverUrl !== undefined && meta.coverUrl) existing.coverUrl = meta.coverUrl;
    if (meta.status !== undefined && meta.status) existing.status = meta.status;
    return existing;
  }
  const created: StoredAnimeEntry = {
    provider: meta.provider.trim().toLowerCase(),
    providerLabel: providerLabelFor(meta.provider),
    slug: meta.slug.trim(),
    title: meta.title || meta.slug,
    coverUrl: meta.coverUrl ?? null,
    status: meta.status ?? null,
    isFavorite: false,
    lastWatchedAt: null,
    lastEpisodeNumber: null,
    episodes: {},
  };
  db.entries[key] = created;
  return created;
}

function toLibraryItem(entry: StoredAnimeEntry): AnimeLibraryItemDto {
  const epKeys = Object.keys(entry.episodes);
  const watchedEpisodesCount = epKeys.filter((k) => entry.episodes[k]?.watched).length;
  const lastEpState = entry.lastEpisodeNumber ? entry.episodes[entry.lastEpisodeNumber] : undefined;
  return {
    slug: entry.slug,
    title: entry.title,
    provider: entry.provider,
    providerLabel: entry.providerLabel,
    coverUrl: entry.coverUrl,
    status: entry.status,
    isFavorite: entry.isFavorite,
    lastWatchedAt: entry.lastWatchedAt,
    lastEpisodeNumber: entry.lastEpisodeNumber,
    progressSeconds: lastEpState?.progressSeconds ?? 0,
    durationSeconds: lastEpState?.durationSeconds ?? 0,
    watchedEpisodesCount,
  };
}

export async function webGetAnimeOverview(provider?: string | null): Promise<AnimeOverviewDto> {
  const db = loadDb();
  const filterProv = provider?.trim().toLowerCase() || null;
  const all = Object.values(db.entries).filter((e) => !filterProv || e.provider === filterProv);

  const withActivity = all
    .filter((e) => e.lastWatchedAt)
    .sort((a, b) => (b.lastWatchedAt ?? "").localeCompare(a.lastWatchedAt ?? ""));

  const continueWatching = withActivity
    .filter((e) => {
      const ep = e.lastEpisodeNumber ? e.episodes[e.lastEpisodeNumber] : undefined;
      return ep && !ep.watched;
    })
    .map(toLibraryItem);

  const favorites = all
    .filter((e) => e.isFavorite)
    .sort((a, b) => a.title.localeCompare(b.title))
    .map(toLibraryItem);

  const recentHistory = withActivity.map(toLibraryItem);
  const totalWatchedEpisodes = all.reduce(
    (sum, e) => sum + Object.values(e.episodes).filter((ep) => ep.watched).length,
    0,
  );

  return {
    continueWatching,
    favorites,
    recentHistory,
    totalFavorites: favorites.length,
    totalWatchedEpisodes,
  };
}

function formatAnimeProviderError(provider: string, err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (
    provider === "jkanime" &&
    (raw.includes("403") || raw.includes("JKAnime respondió"))
  ) {
    return new Error(
      "JKAnime bloquea las peticiones desde el proxy web (HTTP 403). Usa AnimeAV1 o TioAnime en Mangora Web, o abre Mangora Desktop/Android para usar JKAnime directamente.",
    );
  }
  return err instanceof Error ? err : new Error(raw);
}

export async function webGetAnimeHomeFeed(provider?: string | null): Promise<AnimeHomeFeedDto> {
  const activeProv = normalizeAnimeProvider(provider);
  const url = animeApiUrl("v1/anime/home");
  url.searchParams.set("provider", activeProv);
  let feed: AnimeHomeFeedDto;
  try {
    feed = await fetchJson<AnimeHomeFeedDto>(url);
  } catch (err) {
    throw formatAnimeProviderError(activeProv, err);
  }

  const db = loadDb();
  return {
    ...feed,
    recentEpisodes: feed.recentEpisodes.map((ep) => ({
      ...ep,
      isFavorite: Boolean(db.entries[animeKey(ep.provider, ep.slug)]?.isFavorite),
    })),
    recommendations: feed.recommendations.map((rec) => ({
      ...rec,
      isFavorite: Boolean(db.entries[animeKey(rec.provider, rec.slug)]?.isFavorite),
    })),
  };
}

export async function webSearchAnimeCatalog(
  provider: string,
  query: string,
  page = 1,
): Promise<AnimeSearchResultDto> {
  const activeProv = normalizeAnimeProvider(provider);
  const url = animeApiUrl("v1/anime/search");
  url.searchParams.set("provider", activeProv);
  url.searchParams.set("q", query);
  url.searchParams.set("page", String(Math.max(1, page)));
  let res: AnimeSearchResultDto;
  try {
    res = await fetchJson<AnimeSearchResultDto>(url);
  } catch (err) {
    throw formatAnimeProviderError(activeProv, err);
  }

  const db = loadDb();
  return {
    ...res,
    items: res.items.map((item) => ({
      ...item,
      isFavorite: Boolean(db.entries[animeKey(item.provider, item.slug)]?.isFavorite),
    })),
  };
}

export async function webGetAnimeDetails(provider: string, slug: string): Promise<AnimeDetailsDto> {
  const activeProv = normalizeAnimeProvider(provider);
  const url = animeApiUrl("v1/anime/details");
  url.searchParams.set("provider", activeProv);
  url.searchParams.set("slug", slug);
  let details: AnimeDetailsDto;
  try {
    details = await fetchJson<AnimeDetailsDto>(url);
  } catch (err) {
    throw formatAnimeProviderError(activeProv, err);
  }

  const db = loadDb();
  const entry = db.entries[animeKey(activeProv, details.slug)];
  const mergedEpisodes = details.episodes.map((ep) => {
    const saved = entry?.episodes[ep.number];
    return {
      ...ep,
      isWatched: saved?.watched ?? false,
      progressSeconds: saved?.progressSeconds ?? 0,
      durationSeconds: saved?.durationSeconds ?? 0,
    };
  });

  const watchedCount = mergedEpisodes.filter((ep) => ep.isWatched).length;
  const nextEp =
    mergedEpisodes.find((ep) => !ep.isWatched)?.number ??
    entry?.lastEpisodeNumber ??
    mergedEpisodes[0]?.number ??
    null;

  return {
    ...details,
    isFavorite: Boolean(entry?.isFavorite),
    watchedCount,
    nextEpisodeNumber: nextEp,
    episodes: mergedEpisodes,
  };
}

export async function webToggleAnimeFavorite(
  payload: ToggleAnimeFavoritePayload,
): Promise<ToggleAnimeFavoriteResult> {
  const db = loadDb();
  const entry = ensureEntry(db, {
    provider: payload.provider,
    slug: payload.slug,
    title: payload.title,
    coverUrl: payload.coverUrl,
    status: payload.status,
  });
  entry.isFavorite = !entry.isFavorite;
  saveDb(db);
  return {
    isFavorite: entry.isFavorite,
    overview: await webGetAnimeOverview(),
  };
}

export async function webToggleAnimeEpisodeWatched(
  payload: ToggleAnimeEpisodeWatchedPayload,
): Promise<ToggleAnimeEpisodeWatchedResult> {
  const db = loadDb();
  const entry = ensureEntry(db, {
    provider: payload.provider,
    slug: payload.slug,
    title: payload.title,
    coverUrl: payload.coverUrl,
    status: payload.status,
  });
  const nowIso = new Date().toISOString();
  const prev = entry.episodes[payload.episodeNumber];
  const nextWatched =
    typeof payload.watched === "boolean" ? payload.watched : !(prev?.watched ?? false);
  entry.episodes[payload.episodeNumber] = {
    watched: nextWatched,
    progressSeconds: prev?.progressSeconds ?? 0,
    durationSeconds: prev?.durationSeconds ?? 0,
    updatedAt: nowIso,
  };
  if (nextWatched) {
    entry.lastWatchedAt = nowIso;
    entry.lastEpisodeNumber = payload.episodeNumber;
  }
  saveDb(db);
  return {
    isWatched: nextWatched,
    overview: await webGetAnimeOverview(),
  };
}

// ============================================================================
// Web Playback Session Management
// ============================================================================

interface WorkerMirror {
  serverName: string;
  embedUrl: string;
  variant: "SUB" | "DUB";
  referer: string;
  size: string | null;
}

interface WorkerResolveResponse {
  kind: "Hls" | "Mp4";
  streamUrl: string;
  directUrl: string;
  referer: string;
  serverName: string;
  quality: string | null;
}

interface WebPlaybackSession {
  generation: number;
  provider: string;
  providerLabel: string;
  sourceProvider: string;
  sourceProviderLabel: string;
  slug: string;
  title: string;
  coverUrl: string | null;
  synopsis: string;
  genres: string[];
  status: string;
  animeType: string;
  score: number | null;
  preferredVariant: string;
  episodes: AnimePlaybackEpisodeItem[];
  episodeIndex: number;
  rawMirrors: WorkerMirror[];
  mirrors: AnimeMirrorDto[];
  mirrorIndex: number;
  kind: "Hls" | "Mp4";
  streamUrl: string;
  watchUrl: string;
}

let activeSession: WebPlaybackSession | null = null;
let generationSeq = 0;
let cachedAv1Mp4Support: boolean | null = null;

function browserSupportsAv1Mp4(): boolean {
  if (cachedAv1Mp4Support !== null) return cachedAv1Mp4Support;
  if (typeof document === "undefined") {
    cachedAv1Mp4Support = true;
    return true;
  }
  try {
    const probe = document.createElement("video");
    cachedAv1Mp4Support = probe.canPlayType('video/mp4; codecs="av01.0.05M.08"') !== "";
  } catch {
    cachedAv1Mp4Support = false;
  }
  return cachedAv1Mp4Support;
}

function isAppleSafariBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return (
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua)
  );
}

function hlsLocalScriptUrl(): string {
  return new URL("./hls.min.js", baseHref()).href;
}

function buildAllProgressMap(provider: string, slug: string): Record<string, AnimePlaybackProgressItem> {
  const db = loadDb();
  const entry = db.entries[animeKey(provider, slug)];
  const out: Record<string, AnimePlaybackProgressItem> = {};
  if (!entry) return out;
  for (const [epNum, st] of Object.entries(entry.episodes)) {
    out[epNum] = {
      position_seconds: st.progressSeconds,
      duration_seconds: st.durationSeconds,
    };
  }
  return out;
}

function sessionToSnapshot(sess: WebPlaybackSession): AnimePlaybackSnapshotDto {
  const ep = sess.episodes[sess.episodeIndex];
  const epNumber = ep?.number ?? "1";
  const allProgress = buildAllProgressMap(sess.provider, sess.slug);
  const epProg = allProgress[epNumber];

  return {
    title: sess.title,
    slug: sess.slug,
    coverUrl: sess.coverUrl,
    synopsis: sess.synopsis,
    genres: sess.genres,
    status: sess.status,
    animeType: sess.animeType,
    score: sess.score,
    ownerProvider: sess.provider,
    sourceProvider: sess.sourceProvider,
    sourceProviderLabel: sess.sourceProviderLabel,
    episodeIndex: sess.episodeIndex,
    episodeNumber: epNumber,
    episodes: sess.episodes,
    mirrors: sess.mirrors,
    mirrorIndex: sess.mirrorIndex,
    generation: sess.generation,
    kind: sess.kind,
    streamUrl: sess.streamUrl,
    watchUrl: sess.watchUrl,
    hlsScriptUrl: hlsLocalScriptUrl(),
    positionSeconds: epProg?.position_seconds ?? 0,
    durationSeconds: epProg?.duration_seconds ?? 0,
    allProgress,
  };
}

function isDirectExtractable(m: WorkerMirror): boolean {
  const url = m.embedUrl.toLowerCase();
  const srv = m.serverName.trim().toLowerCase();
  return (
    srv.includes("voe") ||
    url.includes("voe.sx/") ||
    srv === "yourupload" ||
    url.includes("yourupload.com/embed/") ||
    url.includes("mp4upload.com/embed-") ||
    srv === "mp4upload" ||
    url.includes("zilla-networks.com/play/") ||
    srv === "hls" ||
    url.includes("/jkplayer/")
  );
}

function isMirrorCompatibleWithBrowser(m: WorkerMirror, sourceProvider: string): boolean {
  const url = m.embedUrl.toLowerCase();
  const srv = m.serverName.trim().toLowerCase();
  if (!url || url.includes("embed-undef") || !isDirectExtractable(m)) return false;
  if (
    !browserSupportsAv1Mp4() &&
    sourceProvider === "animeav1" &&
    (url.includes("mp4upload.com/embed-") || srv === "mp4upload")
  ) {
    return false;
  }
  return true;
}

function directPriority(m: WorkerMirror, supportsAv1: boolean, isSafari: boolean): number {
  const url = m.embedUrl.toLowerCase();
  const srv = m.serverName.trim().toLowerCase();
  if (isSafari) {
    if (srv === "yourupload" || url.includes("yourupload.com/embed/")) return 0;
    if (srv.includes("voe") || url.includes("voe.sx/")) return 1;
    if (url.includes("mp4upload.com/embed-") || srv === "mp4upload") return supportsAv1 ? 2 : 5;
    if (url.includes("/jkplayer/")) return 3;
    if (url.includes("zilla-networks.com/play/") || srv === "hls") return 4;
    return 10;
  }
  if (srv.includes("voe") || url.includes("voe.sx/")) return 0;
  if (supportsAv1) {
    if (url.includes("mp4upload.com/embed-") || srv === "mp4upload") return 1;
    if (srv === "yourupload" || url.includes("yourupload.com/embed/")) return 2;
    if (url.includes("/jkplayer/")) return 3;
    if (url.includes("zilla-networks.com/play/") || srv === "hls") return 4;
  } else {
    if (srv === "yourupload" || url.includes("yourupload.com/embed/")) return 1;
    if (url.includes("/jkplayer/")) return 2;
    if (url.includes("zilla-networks.com/play/") || srv === "hls") return 3;
    if (url.includes("mp4upload.com/embed-") || srv === "mp4upload") return 4;
  }
  return 10;
}

function isZillaMirror(m: WorkerMirror): boolean {
  return m.embedUrl.toLowerCase().includes("zilla-networks.com");
}

function mirrorIdentityMatches(a: WorkerMirror, b: WorkerMirror): boolean {
  return (
    a.embedUrl === b.embedUrl &&
    a.variant === b.variant &&
    a.serverName === b.serverName
  );
}

function normalizeMatchTitle(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface ResolvedEpisodeSelection {
  sourceProvider: string;
  rawMirrors: WorkerMirror[];
  mirrors: AnimeMirrorDto[];
  mirrorIndex: number;
  resolved: WorkerResolveResponse;
}

async function resolveFromProvider(
  sourceProvider: string,
  slug: string,
  episodeNumber: string,
  preferredVariant: string,
): Promise<ResolvedEpisodeSelection | null> {
  const mirrorsUrl = animeApiUrl("v1/anime/mirrors");
  mirrorsUrl.searchParams.set("provider", sourceProvider);
  mirrorsUrl.searchParams.set("slug", slug);
  mirrorsUrl.searchParams.set("ep", episodeNumber);

  const data = await fetchJson<{ mirrors: WorkerMirror[] }>(mirrorsUrl);
  const compatible = (data.mirrors ?? []).filter((m) =>
    isMirrorCompatibleWithBrowser(m, sourceProvider),
  );
  if (compatible.length === 0) return null;

  const pref = preferredVariant.trim().toUpperCase() === "DUB" ? "DUB" : "SUB";
  const supportsAv1 = browserSupportsAv1Mp4();
  const isSafari = isAppleSafariBrowser();
  const ordered = [...compatible].sort((a, b) => {
    const aPref = a.variant === pref ? 0 : 1;
    const bPref = b.variant === pref ? 0 : 1;
    if (aPref !== bPref) return aPref - bPref;
    return directPriority(a, supportsAv1, isSafari) - directPriority(b, supportsAv1, isSafari);
  });

  let zillaFailed = false;
  const tryDirect = async (
    candidates: WorkerMirror[],
  ): Promise<{ mirror: WorkerMirror; resolved: WorkerResolveResponse } | null> => {
    for (const m of candidates) {
      if (zillaFailed && isZillaMirror(m)) continue;
      try {
        const resolveUrl = animeApiUrl("v1/anime/resolve");
        resolveUrl.searchParams.set("embed", m.embedUrl);
        resolveUrl.searchParams.set("referer", m.referer);
        resolveUrl.searchParams.set("server", m.serverName);
        const resolved = await fetchJson<WorkerResolveResponse>(resolveUrl, 16000);
        if (resolved.kind !== "Hls" && resolved.kind !== "Mp4") continue;
        return { mirror: m, resolved };
      } catch {
        if (isZillaMirror(m)) {
          zillaFailed = true;
        }
      }
    }
    return null;
  };

  const prefMirrors = ordered.filter((m) => m.variant === pref);
  const otherMirrors = ordered.filter((m) => m.variant !== pref);
  const selection = (await tryDirect(prefMirrors)) ?? (await tryDirect(otherMirrors));
  if (!selection) return null;

  const finalChosen = selection.mirror;
  const hasNonZilla = ordered.some((m) => !isZillaMirror(m));
  const filteredRawMirrors =
    zillaFailed && hasNonZilla && !isZillaMirror(finalChosen)
      ? ordered.filter((m) => !isZillaMirror(m))
      : ordered;

  const mirrors: AnimeMirrorDto[] = filteredRawMirrors.map((m, index) => ({
    index,
    name: m.serverName,
    variant: m.variant,
  }));

  const foundIndex = filteredRawMirrors.findIndex((m) =>
    mirrorIdentityMatches(m, finalChosen),
  );

  return {
    sourceProvider,
    rawMirrors: filteredRawMirrors,
    mirrors,
    mirrorIndex: foundIndex >= 0 ? foundIndex : 0,
    resolved: selection.resolved,
  };
}

async function findTioAnimeYourUploadInSlug(
  slug: string,
  episodeNumber: string,
): Promise<WorkerMirror | null> {
  const mirrorsUrl = animeApiUrl("v1/anime/mirrors");
  mirrorsUrl.searchParams.set("provider", "tioanime");
  mirrorsUrl.searchParams.set("slug", slug);
  mirrorsUrl.searchParams.set("ep", episodeNumber);
  const data = await fetchJson<{ mirrors: WorkerMirror[] }>(mirrorsUrl, 4000);
  const yu = (data.mirrors ?? []).find((m) => {
    const url = m.embedUrl.toLowerCase();
    const srv = m.serverName.trim().toLowerCase();
    return srv === "yourupload" || url.includes("yourupload.com/embed/");
  });
  return yu ? { ...yu, serverName: "YourUpload (TioAnime)" } : null;
}

async function fetchTioAnimeYourUploadBackup(
  slug: string,
  title: string,
  episodeNumber: string,
): Promise<WorkerMirror | null> {
  try {
    return await findTioAnimeYourUploadInSlug(slug, episodeNumber);
  } catch {
    // Slug may differ (e.g. "one-piece" vs "one-piece-tv")
  }
  const cleanTitle = title.trim();
  if (!cleanTitle) return null;
  try {
    const searchRes = await webSearchAnimeCatalog("tioanime", cleanTitle, 1);
    const normTarget = normalizeMatchTitle(cleanTitle);
    const exactMatch = searchRes.items.find((item) => normalizeMatchTitle(item.title) === normTarget);
    if (!exactMatch || !exactMatch.slug || exactMatch.slug === slug) return null;
    return await findTioAnimeYourUploadInSlug(exactMatch.slug, episodeNumber);
  } catch {
    return null;
  }
}

async function resolveEpisodeMirrors(
  ownerProvider: string,
  slug: string,
  title: string,
  episodeNumber: string,
  preferredVariant: string,
): Promise<ResolvedEpisodeSelection> {
  try {
    const primary = await resolveFromProvider(ownerProvider, slug, episodeNumber, preferredVariant);
    if (primary) {
      if (
        isAppleSafariBrowser() &&
        ownerProvider === "animeav1" &&
        primary.sourceProvider === "animeav1" &&
        !primary.rawMirrors.some((m) => m.serverName.toLowerCase().includes("yourupload"))
      ) {
        const backup = await fetchTioAnimeYourUploadBackup(slug, title, episodeNumber);
        if (backup) {
          const nextIdx = primary.rawMirrors.length;
          primary.rawMirrors.push(backup);
          primary.mirrors.push({ index: nextIdx, name: backup.serverName, variant: backup.variant });
        }
      }
      return primary;
    }
  } catch {
    // Allow cross-provider fallback below
  }

  if (ownerProvider !== "jkanime") {
    const altProvider = ownerProvider === "tioanime" ? "animeav1" : "tioanime";
    try {
      const sameSlug = await resolveFromProvider(altProvider, slug, episodeNumber, preferredVariant);
      if (sameSlug) return sameSlug;
    } catch {
      // Slug may differ across providers; try title lookup below
    }

    const cleanTitle = title.trim();
    if (cleanTitle) {
      try {
        let searchRes = await webSearchAnimeCatalog(altProvider, cleanTitle, 1);
        const words = cleanTitle.split(/\s+/).filter(Boolean);
        if (searchRes.items.length === 0 && words.length > 3) {
          searchRes = await webSearchAnimeCatalog(altProvider, words.slice(0, 3).join(" "), 1);
        }
        const normTarget = normalizeMatchTitle(cleanTitle);
        const bestMatch =
          searchRes.items.find((item) => normalizeMatchTitle(item.title) === normTarget) ??
          searchRes.items[0];
        if (bestMatch && bestMatch.slug && bestMatch.slug !== slug) {
          const matched = await resolveFromProvider(
            altProvider,
            bestMatch.slug,
            episodeNumber,
            preferredVariant,
          );
          if (matched) return matched;
        }
      } catch {
        // Ignore fallback search failure
      }
    }
  }

  throw new Error(
    "No se encontró un servidor sin anuncios compatible con este navegador para este episodio.",
  );
}

export async function webStartAnimePlayback(
  request: StartAnimePlaybackRequest,
): Promise<AnimePlaybackSnapshotDto> {
  const provider = normalizeAnimeProvider(request.provider);
  const details = await webGetAnimeDetails(provider, request.slug);
  const episodes: AnimePlaybackEpisodeItem[] =
    details.episodes.length > 0
      ? details.episodes.map((ep) => ({
          id: ep.id,
          number: ep.number,
          title: ep.title,
          thumbnail_url: ep.thumbnailUrl,
          aired_at: ep.airedAt,
        }))
      : [{ id: null, number: request.episodeNumber ?? "1", title: null }];

  const targetNum = request.episodeNumber ?? details.nextEpisodeNumber ?? episodes[0].number;
  const foundIdx = episodes.findIndex((ep) => ep.number === targetNum);
  const episodeIndex = foundIdx >= 0 ? foundIdx : 0;
  const episodeNumber = episodes[episodeIndex].number;
  const preferredVariant = request.preferredVariant ?? "sub";

  const { sourceProvider, rawMirrors, mirrors, mirrorIndex, resolved } = await resolveEpisodeMirrors(
    provider,
    details.slug,
    details.title,
    episodeNumber,
    preferredVariant,
  );

  // Record entry in local history
  const db = loadDb();
  const entry = ensureEntry(db, {
    provider,
    slug: details.slug,
    title: details.title,
    coverUrl: details.coverUrl,
    status: details.status,
  });
  entry.lastWatchedAt = new Date().toISOString();
  entry.lastEpisodeNumber = episodeNumber;
  saveDb(db);

  generationSeq += 1;
  activeSession = {
    generation: generationSeq,
    provider,
    providerLabel: details.providerLabel,
    sourceProvider,
    sourceProviderLabel: providerLabelFor(sourceProvider),
    slug: details.slug,
    title: details.title,
    coverUrl: details.coverUrl,
    synopsis: details.synopsis,
    genres: details.genres,
    status: details.status,
    animeType: details.animeType,
    score: details.score,
    preferredVariant,
    episodes,
    episodeIndex,
    rawMirrors,
    mirrors,
    mirrorIndex,
    kind: resolved.kind,
    streamUrl: resolved.streamUrl,
    watchUrl: rawMirrors[mirrorIndex]?.embedUrl ?? resolved.directUrl,
  };

  return sessionToSnapshot(activeSession);
}

export async function webSwitchAnimeEpisode(episodeIndex: number): Promise<AnimePlaybackSnapshotDto> {
  if (!activeSession) throw new Error("No hay sesión de anime activa.");
  if (episodeIndex < 0 || episodeIndex >= activeSession.episodes.length) {
    throw new Error("Episodio fuera de rango.");
  }
  const ep = activeSession.episodes[episodeIndex];
  const { sourceProvider, rawMirrors, mirrors, mirrorIndex, resolved } = await resolveEpisodeMirrors(
    activeSession.provider,
    activeSession.slug,
    activeSession.title,
    ep.number,
    activeSession.preferredVariant,
  );

  const db = loadDb();
  const entry = ensureEntry(db, {
    provider: activeSession.provider,
    slug: activeSession.slug,
    title: activeSession.title,
    coverUrl: activeSession.coverUrl,
    status: activeSession.status,
  });
  entry.lastWatchedAt = new Date().toISOString();
  entry.lastEpisodeNumber = ep.number;
  saveDb(db);

  generationSeq += 1;
  activeSession = {
    ...activeSession,
    generation: generationSeq,
    sourceProvider,
    sourceProviderLabel: providerLabelFor(sourceProvider),
    episodeIndex,
    rawMirrors,
    mirrors,
    mirrorIndex,
    kind: resolved.kind,
    streamUrl: resolved.streamUrl,
    watchUrl: rawMirrors[mirrorIndex]?.embedUrl ?? resolved.directUrl,
  };

  return sessionToSnapshot(activeSession);
}

export async function webSwitchAnimeMirror(
  generation: number,
  mirrorIndex: number,
): Promise<AnimePlaybackSnapshotDto> {
  if (!activeSession || activeSession.generation !== generation) {
    throw new Error("La sesión de reproducción cambió.");
  }
  const mirror = activeSession.rawMirrors[mirrorIndex];
  if (!mirror) throw new Error("Servidor no disponible.");

  const resolveUrl = animeApiUrl("v1/anime/resolve");
  resolveUrl.searchParams.set("embed", mirror.embedUrl);
  resolveUrl.searchParams.set("referer", mirror.referer);
  resolveUrl.searchParams.set("server", mirror.serverName);
  const resolved = await fetchJson<WorkerResolveResponse>(resolveUrl, 16000);
  if (resolved.kind !== "Hls" && resolved.kind !== "Mp4") {
    throw new Error("Este servidor no ofrece reproducción directa sin anuncios.");
  }

  generationSeq += 1;
  activeSession = {
    ...activeSession,
    generation: generationSeq,
    preferredVariant: mirror.variant.toLowerCase(),
    mirrorIndex,
    kind: resolved.kind,
    streamUrl: resolved.streamUrl,
    watchUrl: mirror.embedUrl,
  };

  return sessionToSnapshot(activeSession);
}

export async function webSaveAnimeProgress(payload: SaveAnimeProgressPayload): Promise<void> {
  if (!activeSession || activeSession.generation !== payload.generation) return;
  const db = loadDb();
  const entry = ensureEntry(db, {
    provider: activeSession.provider,
    slug: activeSession.slug,
    title: activeSession.title,
    coverUrl: activeSession.coverUrl,
    status: activeSession.status,
  });
  const nowIso = new Date().toISOString();
  const existing = entry.episodes[payload.episodeNumber];
  const watched =
    Boolean(existing?.watched) ||
    (payload.durationSeconds > 0 && payload.positionSeconds / payload.durationSeconds >= 0.85);

  entry.episodes[payload.episodeNumber] = {
    watched,
    progressSeconds: payload.positionSeconds,
    durationSeconds: payload.durationSeconds,
    updatedAt: nowIso,
  };
  entry.lastWatchedAt = nowIso;
  entry.lastEpisodeNumber = payload.episodeNumber;
  saveDb(db);
}

export async function webStopAnimePlayback(): Promise<void> {
  activeSession = null;
}

export async function webOpenAnimeExternalPlayer(player: "mpv" | "vlc" | "web"): Promise<void> {
  if (player !== "web") {
    throw new Error("MPV y VLC solo están disponibles en la app nativa de escritorio.");
  }
  if (activeSession?.watchUrl && typeof window !== "undefined") {
    window.open(activeSession.watchUrl, "_blank", "noopener,noreferrer");
  }
}
