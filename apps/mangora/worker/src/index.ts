import { handleAnimeWorkerRoute } from "./anime.ts";

const MANGAONI_ORIGIN = "https://manga-oni.com";
const MANGADEX_API = "https://api.mangadex.org";
const WEEBCENTRAL_ORIGIN = "https://weebcentral.com";
const INMANGA_ORIGIN = "https://inmanga.com";
const INMANGA_CDN_ORIGIN = "https://cdn1.intomanga.com";
const LEERCAPITULO_ORIGIN = "https://www.leercapitulo.co";
const MANGAPILL_ORIGIN = "https://mangapill.com";
const COMIZY_ORIGIN = "https://comizy.io";
const COMIZY_API = "https://api.comizy.io";
const MANGAONI_SERIES_ID = /^(manga|manhwa|manhua|novela)\/[a-z0-9_-]+$/i;
const MANGADEX_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INMANGA_UUID = MANGADEX_UUID;
const WEEBCENTRAL_ID = /^[A-Z0-9]{10,40}$/i;
const LEERCAPITULO_SERIES_ID = /^[a-z0-9][a-z0-9/_-]{1,180}$/i;
const LEERCAPITULO_CHAPTER_ID = /^\/?leer\/[a-z0-9._/-]{2,220}$/i;
const MANGAPILL_SERIES_ID = /^\/?manga\/\d+\/[a-z0-9._-]+$/i;
const MANGAPILL_CHAPTER_ID = /^\/?chapters\/[\d-]+\/[a-z0-9._-]+$/i;
const COMIZY_SERIES_ID = /^[a-z0-9][a-z0-9_-]{1,120}$/i;
const COMIZY_CHAPTER_ID = /^[a-z0-9_-]{1,80}$/i;
const CHAPTER_DIGITS = /^\d+$/;
const CHAPTERS_PER_PAGE = 50;
const USER_AGENT = "MangoraWeb/1.0 (https://github.com/tomahawk1103/manga-tui)";
const WEEBCENTRAL_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";
const BROWSER_CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";
const EXACT_ALLOWED_IMAGE_HOSTS = new Set([
  "uploads.mangadex.org",
  "oni.ntr-files.online",
  "manga-oni.com",
  "temp.compsci88.com",
  "weebcentral.com",
  "inmanga.com",
  "www.inmanga.com",
  "cdn1.intomanga.com",
  "pack-yak.intomanga.com",
  "www.leercapitulo.co",
  "leercapitulo.co",
  "t34798ndc.com",
  "mangapill.com",
  "www.mangapill.com",
  "cdn.readdetectiveconan.com",
  "readdetectiveconan.com",
  "comizy.io",
  "www.comizy.io",
  "api.comizy.io",
  "cmzcdn.org",
  "cdn.animeav1.com",
  "animeav1.com",
  "jkanime.net",
  "cdn.jkdesa.com",
  "cdn.jkokru.com",
  "tioanime.com",
  "www.tioanime.com",
]);
const WEEBCENTRAL_IMAGE_SUFFIXES = [
  ".planeptune.us",
  ".lastation.us",
  ".lowee.us",
  ".leanbox.us",
  ".compsci88.com",
  ".weebcentral.com",
];
const ALLOWED_IMAGE_SUFFIXES = [
  ...WEEBCENTRAL_IMAGE_SUFFIXES,
  ".inmanga.com",
  ".intomanga.com",
  ".leercapitulo.co",
  ".t34798ndc.com",
  ".mangapill.com",
  ".readdetectiveconan.com",
  ".comizy.io",
  ".cmzcdn.org",
  ".animeav1.com",
  ".jkanime.net",
  ".jkdesa.com",
  ".tioanime.com",
];

function isAllowedImageHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (EXACT_ALLOWED_IMAGE_HOSTS.has(lower)) return true;
  return ALLOWED_IMAGE_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

function isWeebCentralHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === "weebcentral.com" || lower === "temp.compsci88.com") return true;
  return WEEBCENTRAL_IMAGE_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
};

interface WorkerCacheStorage {
  default?: Cache;
}

interface NormalizedSeriesSummary {
  id: string;
  provider?: string;
  title: string;
  description: string | null;
  coverUrl: string;
  genres: string[];
  languages: string[];
}

interface NormalizedChapterItem {
  id: string;
  title: string;
  chapterNumber: string;
  volumeNumber: string | null;
  language: string;
  scanlator: string | null;
  publicationDate: string | null;
}

interface NormalizedSeriesDetail {
  id: string;
  provider: string;
  title: string;
  coverUrl: string | null;
  description: string | null;
  author: string | null;
  artist: string | null;
  status: string;
  genres: string[];
  availableLanguages: string[];
  activeLanguage: string;
  order: "asc" | "desc";
  page: number;
  totalChapters: number;
  hasNextPage: boolean;
  chapters: NormalizedChapterItem[];
}

function getEdgeCache(): Cache | undefined {
  return (globalThis as { caches?: WorkerCacheStorage }).caches?.default;
}

function jsonResponse(data: unknown, status = 200, maxAge = 0): Response {
  const cacheControl = maxAge > 0 ? `public, max-age=${maxAge}` : "no-store";
  return Response.json(data, {
    status,
    headers: {
      ...CORS_HEADERS,
      "Cache-Control": cacheControl,
    },
  });
}

function getSetCookies(headers: Headers): string[] {
  const extended = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof extended.getSetCookie === "function") {
    return extended.getSetCookie();
  }
  const combined = headers.get("set-cookie");
  return combined ? [combined] : [];
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildImageProxyUrl(requestUrl: URL, targetUrl: string, provider?: string): string {
  const proxy = new URL("./v1/image", requestUrl);
  // Ensure relative resolution works both at `/v1/...` and `/api/mangaoni/v1/...`
  const marker = requestUrl.pathname.indexOf("/v1/");
  if (marker >= 0) {
    proxy.pathname = requestUrl.pathname.slice(0, marker) + "/v1/image";
  } else {
    proxy.pathname = "/v1/image";
  }
  proxy.search = "";
  proxy.searchParams.set("url", targetUrl);
  if (provider) {
    proxy.searchParams.set("provider", provider);
  }
  return proxy.href;
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return response;
  } finally {
    clearTimeout(timer);
  }
}

async function upstreamMangaOni(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetchWithTimeout(MANGAONI_ORIGIN + path, {
    ...init,
    redirect: "manual",
    headers: {
      "User-Agent": USER_AGENT,
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`MangaOni respondió ${response.status}`);
  return response;
}

async function upstreamMangaDex(path: string): Promise<Response> {
  const response = await fetchWithTimeout(MANGADEX_API + path, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });
  if (!response.ok) throw new Error(`MangaDex respondió ${response.status}`);
  return response;
}

async function upstreamWeebCentral(path: string): Promise<Response> {
  const response = await fetchWithTimeout(WEEBCENTRAL_ORIGIN + path, {
    headers: {
      "User-Agent": WEEBCENTRAL_USER_AGENT,
      Referer: `${WEEBCENTRAL_ORIGIN}/`,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!response.ok) throw new Error(`WeebCentral respondió ${response.status}`);
  return response;
}

async function mangaOniSearchRaw(query: string) {
  const home = await upstreamMangaOni("/");
  const token = (await home.text()).match(/name="csrf-token"\s+content="([^"]+)"/)?.[1];
  if (!token) throw new Error("Formulario de búsqueda no disponible");
  const cookie = getSetCookies(home.headers).map((value) => value.split(";")[0]).join("; ");
  const response = await upstreamMangaOni("/buscar", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Referer: `${MANGAONI_ORIGIN}/`,
      "X-Requested-With": "XMLHttpRequest",
      "X-CSRF-TOKEN": token,
    },
    body: new URLSearchParams({ buscar: query, _token: token }),
  });
  const result = (await response.json()) as { mangas?: { nombre: string; url: string; img?: string }[] };
  return (result.mangas ?? []).flatMap((item) => {
    const url = new URL(item.url, MANGAONI_ORIGIN);
    const id = url.pathname.replace(/^\/|\/$/g, "");
    return url.origin === MANGAONI_ORIGIN && MANGAONI_SERIES_ID.test(id)
      ? [
          {
            id,
            title: plainText(item.nombre),
            cover: item.img ? new URL(item.img, MANGAONI_ORIGIN).href : undefined,
            language: "es",
            chapters: [],
          },
        ]
      : [];
  });
}

async function mangaOniUpdates() {
  const html = await (await upstreamMangaOni("/")).text();
  const entries = [];
  const seen = new Set<string>();
  for (const row of html.split(/<div\s+class="NRoaY">/i).slice(1)) {
    const series = row.match(
      /<a\s+href="(?:https:\/\/manga-oni\.com)?\/([^"]+)\/"[^>]*data-test="latest-update-name"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!series || !MANGAONI_SERIES_ID.test(series[1])) continue;
    const id = series[1];
    const slug = id.split("/")[1];
    const cover = row.match(/data-src="(https:\/\/oni\.ntr-files\.online\/[^"]+)"/)?.[1];
    const published = row.match(/datetime="(\d{4}-\d{2}-\d{2})[ T]/)?.[1];
    for (const link of row.matchAll(
      /<a\s+href="(?:https:\/\/manga-oni\.com)?\/lector\/([^/"]+)\/(\d+)\/(?:cascada\/)?"[^>]*>([^<]+)<\/a>/gi,
    )) {
      const [, pathSlug, cid, label] = link;
      if (slug !== pathSlug || seen.has(`${id}|${cid}`)) continue;
      seen.add(`${id}|${cid}`);
      entries.push({
        id,
        title: plainText(series[2]),
        cover,
        published,
        chapterId: cid,
        chapterTitle: plainText(label),
      });
    }
  }
  if (!entries.length) throw new Error("La portada de MangaOni no contiene novedades reconocibles");
  return entries;
}

async function mangaOniDetailRaw(id: string) {
  const html = await (await upstreamMangaOni(`/${id}/`)).text();
  const slug = id.split("/")[1];
  const seen = new Set<string>();
  const chapters: Array<{ id: string; title: string; number: string; manifest: string; date: string | null }> = [];
  for (const link of html.matchAll(
    /<a\b[^>]*\bhref="(?:https:\/\/manga-oni\.com)?\/lector\/([^/"?#]+)\/(\d+)\/?"[^>]*>([\s\S]*?)<\/a>/gi,
  )) {
    const [, pathSlug, cid, body] = link;
    if (pathSlug !== slug || seen.has(cid)) continue;
    const number = body.match(/data-num="([^"]+)"/)?.[1] ?? "";
    const title = plainText(body.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1] ?? "") || `Capítulo ${number}`;
    const date = body.match(/(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
    seen.add(cid);
    chapters.push({
      id: cid,
      title,
      number,
      manifest: `chapter?${new URLSearchParams({ id, chapter: cid }).toString()}`,
      date,
    });
  }
  // Legacy order: ascending
  chapters.sort((a, b) => Number(a.number) - Number(b.number));
  const title = plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? slug);
  const cover =
    html.match(/<meta[^>]+(?:property|name)="og:image"[^>]+content="([^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="og:image"/i)?.[1] ??
    html.match(/src="(https:\/\/oni\.ntr-files\.online\/[^"]+)"/i)?.[1] ??
    undefined;
  const rawDescription =
    html.match(/<p[^>]+class="[^"]*sinopsis[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ??
    html.match(/<div[^>]+id="sinopsis"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
    html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1] ??
    "";
  const description = rawDescription ? plainText(rawDescription) : null;
  const status = html.includes("Finalizado") || html.toLowerCase().includes("completed")
    ? "completed"
    : html.includes("Pausa") || html.toLowerCase().includes("hiatus")
      ? "hiatus"
      : "ongoing";
  const genres = Array.from(
    new Set(
      Array.from(html.matchAll(/<a[^>]+href="[^"]*\/genero\/[^"]*"[^>]*>([\s\S]*?)<\/a>/gi))
        .map((match) => plainText(match[1]))
        .filter(Boolean),
    ),
  );
  return { id, title, cover, description, status, genres, language: "es", chapters };
}

async function mangaOniPages(id: string, chapter: string) {
  const slug = id.split("/")[1];
  const html = await (await upstreamMangaOni(`/lector/${slug}/${chapter}/`)).text();
  const encoded = html.match(/\bvar\s+unicap\s*=\s*'([A-Za-z0-9+/=]+)'/)?.[1];
  if (!encoded) throw new Error("El capítulo no contiene páginas");
  const [base, files] = new TextDecoder()
    .decode(Uint8Array.from(atob(encoded), (b) => b.charCodeAt(0)))
    .split("||");
  const names: unknown = JSON.parse(files);
  if (!Array.isArray(names) || !names.length) throw new Error("Lista de páginas vacía");
  return {
    pages: names.map((name) => {
      if (typeof name !== "string" || !name) throw new Error("Página inválida");
      const url = new URL(base + name);
      if (url.origin !== "https://oni.ntr-files.online" || url.username || url.password) {
        throw new Error("CDN desconocido");
      }
      return url.href;
    }),
  };
}

interface MdRelationship {
  type: string;
  attributes?: {
    fileName?: string;
    name?: string;
  };
}

interface MdManga {
  id: string;
  attributes: {
    title?: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description?: Record<string, string>;
    status?: string;
    availableTranslatedLanguages?: string[];
    tags?: Array<{ attributes?: { name?: Record<string, string> } }>;
  };
  relationships?: MdRelationship[];
}

function pickLocalizedText(
  map: Record<string, string> | undefined,
  preferred: string[] = ["es", "es-la", "en", "ja-ro", "ja"],
): string {
  if (!map) return "";
  for (const key of preferred) {
    const val = map[key]?.trim();
    if (val) return val;
  }
  const first = Object.values(map).find((v) => typeof v === "string" && v.trim());
  return first?.trim() ?? "";
}

function mapMangaDexSummary(manga: MdManga, requestUrl: URL, preferredLangs: string[]): NormalizedSeriesSummary {
  const title =
    pickLocalizedText(manga.attributes.title, preferredLangs) ||
    manga.attributes.altTitles?.map((alt) => pickLocalizedText(alt, preferredLangs)).find(Boolean) ||
    manga.id;
  const desc = pickLocalizedText(manga.attributes.description, preferredLangs) || null;
  const coverFile = manga.relationships?.find((rel) => rel.type === "cover_art")?.attributes?.fileName;
  const coverRaw = coverFile ? `https://uploads.mangadex.org/covers/${manga.id}/${coverFile}.256.jpg` : "";
  const coverUrl = coverRaw ? buildImageProxyUrl(requestUrl, coverRaw) : "";
  const genres = (manga.attributes.tags ?? [])
    .map((tag) => pickLocalizedText(tag.attributes?.name, ["en", "es"]))
    .filter(Boolean);
  const languages = (manga.attributes.availableTranslatedLanguages ?? []).filter(Boolean);
  return {
    id: manga.id,
    title,
    description: desc,
    coverUrl,
    genres,
    languages,
  };
}

async function mangaDexPopular(requestUrl: URL, lang: string): Promise<{ items: NormalizedSeriesSummary[] }> {
  const preferredLangs = lang === "en" ? ["en", "es", "es-la"] : ["es", "es-la", "en"];
  const params = new URLSearchParams({
    limit: "16",
    "order[followedCount]": "desc",
  });
  params.append("contentRating[]", "safe");
  params.append("contentRating[]", "suggestive");
  params.append("includes[]", "cover_art");
  params.append("availableTranslatedLanguage[]", lang === "en" ? "en" : "es");
  if (lang !== "en") params.append("availableTranslatedLanguage[]", "es-la");
  const resp = await upstreamMangaDex(`/manga?${params.toString()}`);
  const payload = (await resp.json()) as { data?: MdManga[] };
  return {
    items: (payload.data ?? []).map((item) => mapMangaDexSummary(item, requestUrl, preferredLangs)),
  };
}

let mangaDexTagMapCache: Map<string, string> | null = null;

const CANONICAL_MANGADEX_TAGS: Record<string, string> = {
  slice_of_life: "slice of life",
  scifi: "sci-fi",
  martial_arts: "martial arts",
};

async function getMangaDexTagMap(): Promise<Map<string, string>> {
  if (mangaDexTagMapCache) return mangaDexTagMapCache;
  const map = new Map<string, string>();
  try {
    const resp = await upstreamMangaDex("/manga/tag");
    const payload = (await resp.json()) as {
      data?: Array<{ id: string; attributes?: { name?: Record<string, string> } }>;
    };
    for (const tag of payload.data ?? []) {
      const name = pickLocalizedText(tag.attributes?.name, ["en"]).toLowerCase();
      if (name && tag.id) map.set(name, tag.id);
    }
    if (map.size > 0) mangaDexTagMapCache = map;
  } catch {
    // Non-fatal: demographics and rating filters still work without tag UUIDs
  }
  return map;
}

async function mangaDexLatestChapters(
  requestUrl: URL,
  page: number,
  lang: string,
): Promise<{
  items: Array<{
    id: string;
    provider: string;
    title: string;
    cover?: string;
    published?: string;
    chapterId: string;
    chapterTitle: string;
  }>;
  hasMore: boolean;
}> {
  const limit = 24;
  const offset = Math.max(0, (page - 1) * limit);
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    "order[readableAt]": "desc",
  });
  params.append("contentRating[]", "safe");
  params.append("contentRating[]", "suggestive");
  params.append("includes[]", "manga");
  if (lang === "en") {
    params.append("translatedLanguage[]", "en");
  } else {
    params.append("translatedLanguage[]", "es");
    params.append("translatedLanguage[]", "es-la");
  }

  const resp = await upstreamMangaDex(`/chapter?${params.toString()}`);
  const payload = (await resp.json()) as {
    total?: number;
    data?: Array<{
      id: string;
      attributes?: {
        chapter?: string | null;
        title?: string | null;
        readableAt?: string | null;
        publishAt?: string | null;
      };
      relationships?: Array<{
        id: string;
        type: string;
        attributes?: { title?: Record<string, string> };
      }>;
    }>;
  };

  const chapters = payload.data ?? [];
  const mangaIds = Array.from(
    new Set(
      chapters
        .map((ch) => ch.relationships?.find((rel) => rel.type === "manga")?.id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const mangaCovers = new Map<string, { title: string; cover?: string }>();
  if (mangaIds.length > 0) {
    const mangaParams = new URLSearchParams({ limit: String(mangaIds.length) });
    mangaParams.append("includes[]", "cover_art");
    for (const id of mangaIds) mangaParams.append("ids[]", id);
    const mangaResp = await upstreamMangaDex(`/manga?${mangaParams.toString()}`).catch(() => null);
    if (mangaResp) {
      const mangaJson = (await mangaResp.json()) as { data?: MdManga[] };
      for (const m of mangaJson.data ?? []) {
        const mapped = mapMangaDexSummary(m, requestUrl, lang === "en" ? ["en", "es"] : ["es", "es-la", "en"]);
        mangaCovers.set(m.id, { title: mapped.title, cover: mapped.coverUrl || undefined });
      }
    }
  }

  const items = chapters.flatMap((ch) => {
    const mangaRel = ch.relationships?.find((rel) => rel.type === "manga");
    if (!mangaRel?.id) return [];
    const meta = mangaCovers.get(mangaRel.id);
    const title = meta?.title || pickLocalizedText(mangaRel.attributes?.title, ["es", "es-la", "en"]) || mangaRel.id;
    const num = ch.attributes?.chapter?.trim();
    const chLabel = num ? (lang === "en" ? `Ch. ${num}` : `Cap. ${num}`) : ch.attributes?.title?.trim() || "Cap.";
    const published = (ch.attributes?.readableAt || ch.attributes?.publishAt || "").slice(0, 10) || undefined;
    return [
      {
        id: mangaRel.id,
        provider: "mangadex",
        title,
        cover: meta?.cover,
        published,
        chapterId: ch.id,
        chapterTitle: chLabel,
      },
    ];
  });

  const total = payload.total ?? offset + chapters.length;
  return {
    items,
    hasMore: chapters.length > 0 && offset + chapters.length < total && offset + limit < 2000,
  };
}

async function mangaDexSearch(
  requestUrl: URL,
  query: string,
  page: number,
  tags: string[] = [],
  lang = "es",
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const limit = 20;
  const offset = Math.max(0, (page - 1) * limit);
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  if (query.trim()) {
    params.set("title", query.trim());
  } else {
    params.set("order[followedCount]", "desc");
  }

  const normalizedTags = tags.map((t) => t.trim().toLowerCase()).filter(Boolean);
  const hasEcchi = normalizedTags.includes("ecchi");
  if (hasEcchi) {
    params.append("contentRating[]", "suggestive");
    params.append("contentRating[]", "erotica");
  } else {
    params.append("contentRating[]", "safe");
    params.append("contentRating[]", "suggestive");
  }

  if (normalizedTags.length > 0) {
    if (lang === "en") {
      params.append("availableTranslatedLanguage[]", "en");
    } else {
      params.append("availableTranslatedLanguage[]", "es");
      params.append("availableTranslatedLanguage[]", "es-la");
    }

    const demographics = new Set(["shonen", "shounen", "seinen", "shojo", "shoujo", "josei"]);
    const tagMap = await getMangaDexTagMap();
    for (const tag of normalizedTags) {
      if (tag === "ecchi") continue;
      if (demographics.has(tag)) {
        const mappedDemo = tag === "shonen" ? "shounen" : tag === "shojo" ? "shoujo" : tag;
        params.append("publicationDemographic[]", mappedDemo);
        continue;
      }
      const canonical = CANONICAL_MANGADEX_TAGS[tag] ?? tag;
      const uuid = tagMap.get(canonical);
      if (uuid) params.append("includedTags[]", uuid);
    }
  }

  params.append("includes[]", "cover_art");
  const resp = await upstreamMangaDex(`/manga?${params.toString()}`);
  const payload = (await resp.json()) as { data?: MdManga[]; total?: number };
  const items = (payload.data ?? []).map((item) => ({
    ...mapMangaDexSummary(item, requestUrl, lang === "en" ? ["en", "es", "es-la"] : ["es", "es-la", "en"]),
    provider: "mangadex",
  }));
  const total = payload.total ?? items.length;
  return {
    items,
    hasNext: offset + items.length < total && items.length > 0,
  };
}

async function mangaDexSeriesDetail(
  requestUrl: URL,
  id: string,
  requestedLang: string | null,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const metaParams = new URLSearchParams();
  metaParams.append("includes[]", "cover_art");
  metaParams.append("includes[]", "author");
  metaParams.append("includes[]", "artist");
  const metaResp = await upstreamMangaDex(`/manga/${id}?${metaParams.toString()}`);
  const metaJson = (await metaResp.json()) as { data: MdManga };
  const manga = metaJson.data;
  const availableLanguages = Array.from(
    new Set((manga.attributes.availableTranslatedLanguages ?? []).filter(Boolean)),
  );
  const preferredLang =
    (requestedLang && (availableLanguages.length === 0 || availableLanguages.includes(requestedLang))
      ? requestedLang
      : null) ||
    ["es", "es-la", "en"].find((code) => availableLanguages.includes(code)) ||
    availableLanguages[0] ||
    "es";

  const offset = Math.max(0, (page - 1) * CHAPTERS_PER_PAGE);
  const feedParams = new URLSearchParams({
    limit: String(CHAPTERS_PER_PAGE),
    offset: String(offset),
    "order[chapter]": order,
  });
  feedParams.append("translatedLanguage[]", preferredLang);
  feedParams.append("contentRating[]", "safe");
  feedParams.append("contentRating[]", "suggestive");
  feedParams.append("includes[]", "scanlation_group");
  const feedResp = await upstreamMangaDex(`/manga/${id}/feed?${feedParams.toString()}`);
  const feedJson = (await feedResp.json()) as {
    total?: number;
    data?: Array<{
      id: string;
      attributes: {
        title?: string | null;
        chapter?: string | null;
        volume?: string | null;
        translatedLanguage?: string;
        publishAt?: string | null;
      };
      relationships?: MdRelationship[];
    }>;
  };

  const chapters: NormalizedChapterItem[] = (feedJson.data ?? []).map((ch) => ({
    id: ch.id,
    title: ch.attributes.title?.trim() ?? "",
    chapterNumber: ch.attributes.chapter?.trim() || "0",
    volumeNumber: ch.attributes.volume?.trim() || null,
    language: ch.attributes.translatedLanguage ?? preferredLang,
    scanlator: ch.relationships?.find((rel) => rel.type === "scanlation_group")?.attributes?.name ?? null,
    publicationDate: ch.attributes.publishAt ? ch.attributes.publishAt.slice(0, 10) : null,
  }));

  const totalChapters = feedJson.total ?? chapters.length;
  const coverFile = manga.relationships?.find((rel) => rel.type === "cover_art")?.attributes?.fileName;
  const coverRaw = coverFile ? `https://uploads.mangadex.org/covers/${manga.id}/${coverFile}.512.jpg` : "";
  const author = manga.relationships?.find((rel) => rel.type === "author")?.attributes?.name ?? null;
  const artist = manga.relationships?.find((rel) => rel.type === "artist")?.attributes?.name ?? null;
  const summary = mapMangaDexSummary(manga, requestUrl, ["es", "es-la", "en"]);

  return {
    id: manga.id,
    provider: "mangadex",
    title: summary.title,
    coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw) : null,
    description: summary.description,
    author,
    artist,
    status: manga.attributes.status ?? "unknown",
    genres: summary.genres,
    availableLanguages: availableLanguages.length > 0 ? availableLanguages : [preferredLang],
    activeLanguage: preferredLang,
    order,
    page,
    totalChapters,
    hasNextPage: offset + chapters.length < totalChapters,
    chapters,
  };
}

async function mangaDexPages(chapterId: string): Promise<{ pages: string[] }> {
  const resp = await upstreamMangaDex(`/at-home/server/${chapterId}`);
  const payload = (await resp.json()) as {
    baseUrl?: string;
    chapter?: {
      hash?: string;
      dataSaver?: string[];
      data?: string[];
    };
  };
  const baseUrl = payload.baseUrl;
  const hash = payload.chapter?.hash;
  const files = payload.chapter?.dataSaver?.length ? payload.chapter.dataSaver : payload.chapter?.data;
  if (!baseUrl || !hash || !files?.length) {
    throw new Error("MangaDex no devolvió páginas disponibles para este capítulo");
  }
  const mode = payload.chapter?.dataSaver?.length ? "data-saver" : "data";
  return {
    pages: files.map((file) => `${baseUrl}/${mode}/${hash}/${file}`),
  };
}

async function weebCentralSearch(
  requestUrl: URL,
  query: string,
  page: number,
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const limit = 24;
  const offset = Math.max(0, (page - 1) * limit);
  const trimmed = query.trim();
  const params = new URLSearchParams({
    text: trimmed,
    limit: String(limit),
    offset: String(offset),
    sort: trimmed ? "Best Match" : "Popularity",
    order: "Descending",
    official: "Any",
    anime: "Any",
    adult: "Any",
    display_mode: "Full Display",
  });
  const html = await (await upstreamWeebCentral(`/search/data?${params.toString()}`)).text();
  const blocks = html.split(/<article\s+class="bg-base-300\b/i).slice(1);
  const items: NormalizedSeriesSummary[] = [];
  const seenIds = new Set<string>();

  for (const block of blocks) {
    const idMatch = block.match(/href="(?:https:\/\/weebcentral\.com)?\/series\/([A-Z0-9]+)(?:\/[^"]*)?"/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    if (!WEEBCENTRAL_ID.test(id) || seenIds.has(id)) continue;
    seenIds.add(id);

    const coverRaw =
      block.match(/<source[^>]+srcset="(https:\/\/[^"]+)"/i)?.[1] ??
      block.match(/<img[^>]+src="(https:\/\/[^"]+)"/i)?.[1] ??
      "";
    const altTitle = block.match(/<img[^>]+alt="([^"]+)"/i)?.[1]?.replace(/\s+cover$/i, "") ?? "";
    const anchorTitle =
      block.match(
        /<a[^>]+href="(?:https:\/\/weebcentral\.com)?\/series\/[A-Z0-9]+\/[^"]*"[^>]*class="[^"]*link-hover[^"]*"[^>]*>([\s\S]*?)<\/a>/i,
      )?.[1] ?? "";
    const title = plainText(anchorTitle || altTitle) || id;

    const genres = Array.from(
      new Set(
        Array.from(block.matchAll(/<a[^>]+included_tag=[^>]*>([\s\S]*?)<\/a>/gi))
          .map((m) => plainText(m[1]))
          .filter(Boolean),
      ),
    );

    items.push({
      id,
      provider: "weebcentral",
      title,
      description: null,
      coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw) : "",
      genres,
      languages: ["en"],
    });
  }

  return {
    items,
    hasNext: items.length >= limit,
  };
}

async function weebCentralPopular(requestUrl: URL): Promise<{ items: NormalizedSeriesSummary[] }> {
  const res = await weebCentralSearch(requestUrl, "", 1);
  return { items: res.items.slice(0, 16) };
}

async function weebCentralSeriesDetail(
  requestUrl: URL,
  id: string,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const [seriesHtml, chaptersHtml] = await Promise.all([
    (await upstreamWeebCentral(`/series/${id}`)).text(),
    (await upstreamWeebCentral(`/series/${id}/full-chapter-list`)).text(),
  ]);

  const title =
    plainText(seriesHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "") ||
    plainText(seriesHtml.match(/<title>([\s\S]*?)\s*\|\s*Weeb Central<\/title>/i)?.[1] ?? "") ||
    id;

  const coverRaw =
    seriesHtml.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i)?.[1] ??
    seriesHtml.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i)?.[1] ??
    "";
  const coverUrl = coverRaw ? buildImageProxyUrl(requestUrl, coverRaw) : null;

  const rawDesc =
    seriesHtml.match(/<p[^>]*class="[^"]*whitespace-pre-line[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ??
    seriesHtml.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1] ??
    "";
  const description = rawDesc ? plainText(rawDesc) : null;

  const lowerStatus = (
    seriesHtml.match(/Status:<\/strong>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] ??
    seriesHtml.match(/Status:<\/strong>\s*([^<\n]+)/i)?.[1] ??
    ""
  ).toLowerCase();
  const status = lowerStatus.includes("complete")
    ? "completed"
    : lowerStatus.includes("hiatus")
      ? "hiatus"
      : lowerStatus.includes("cancel")
        ? "cancelled"
        : "ongoing";

  const genres = Array.from(
    new Set(
      Array.from(seriesHtml.matchAll(/<a[^>]+href="[^"]*\/search\?[^"]*included_tag=[^"]*"[^>]*>([\s\S]*?)<\/a>/gi))
        .map((m) => plainText(m[1]))
        .filter(Boolean),
    ),
  );

  const author =
    plainText(
      seriesHtml.match(/<a[^>]+href="[^"]*\/search\?[^"]*author=[^"]*"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "",
    ) || null;

  const parsedChapters: NormalizedChapterItem[] = [];
  const seenChapters = new Set<string>();
  const chunks = chaptersHtml.split(/(?=<a\b[^>]*href="(?:https:\/\/weebcentral\.com)?\/chapters\/)/i);
  let lastChunkDate: string | null = null;

  for (const chunk of chunks) {
    const chunkDate =
      chunk.match(/datetime="(\d{4}-\d{2}-\d{2})/i)?.[1] ??
      chunk.match(/checkNewChapter\('(\d{4}-\d{2}-\d{2})/i)?.[1] ??
      null;
    const chMatch = chunk.match(
      /^<a\b[^>]*href="(?:https:\/\/weebcentral\.com)?\/chapters\/([A-Z0-9]+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!chMatch) {
      if (chunkDate) lastChunkDate = chunkDate;
      continue;
    }

    const chId = chMatch[1];
    if (!WEEBCENTRAL_ID.test(chId) || seenChapters.has(chId)) continue;
    seenChapters.add(chId);

    const anchorText = plainText(chMatch[2])
      .replace(/\bLast Read\b/gi, "")
      .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, "")
      .trim();
    const numMatch = anchorText.match(/\d+(?:\.\d+)?/);
    const chNum = numMatch?.[0] ?? "?";
    const pubDate = chunkDate ?? lastChunkDate;
    lastChunkDate = chunkDate;

    parsedChapters.push({
      id: chId,
      title: anchorText || `Chapter ${chNum}`,
      chapterNumber: chNum,
      volumeNumber: null,
      language: "en",
      scanlator: "WeebCentral",
      publicationDate: pubDate,
    });
  }

  parsedChapters.sort((a, b) => {
    const na = Number.parseFloat(a.chapterNumber);
    const nb = Number.parseFloat(b.chapterNumber);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return order === "asc" ? na - nb : nb - na;
    }
    return order === "asc" ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id);
  });

  const offset = (page - 1) * CHAPTERS_PER_PAGE;
  const sliced = parsedChapters.slice(offset, offset + CHAPTERS_PER_PAGE);

  return {
    id,
    provider: "weebcentral",
    title,
    coverUrl,
    description,
    author,
    artist: null,
    status,
    genres,
    availableLanguages: ["en"],
    activeLanguage: "en",
    order,
    page,
    totalChapters: parsedChapters.length,
    hasNextPage: offset + sliced.length < parsedChapters.length,
    chapters: sliced,
  };
}

async function weebCentralPages(requestUrl: URL, chapterId: string): Promise<{ pages: string[] }> {
  const html = await (
    await upstreamWeebCentral(`/chapters/${chapterId}/images?is_prev=False&current_page=1&reading_style=long_strip`)
  ).text();
  const pages: string[] = [];
  for (const match of html.matchAll(/<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/gi)) {
    const imgUrl = match[1];
    if (!imgUrl || imgUrl.includes("/static/")) continue;
    pages.push(buildImageProxyUrl(requestUrl, imgUrl, "weebcentral"));
  }
  if (pages.length === 0) {
    throw new Error("WeebCentral no devolvió páginas para este capítulo");
  }
  return { pages };
}

function upgradeHttpsUrl(raw: string, origin: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.protocol === "http:") resolved.protocol = "https:";
    return resolved.href;
  } catch {
    return "";
  }
}

/* =========================== InManga =========================== */

async function upstreamInmanga(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetchWithTimeout(INMANGA_ORIGIN + path, {
    ...init,
    headers: {
      "User-Agent": BROWSER_CHROME_UA,
      Accept: "*/*",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      Referer: `${INMANGA_ORIGIN}/`,
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`InManga respondió ${response.status}`);
  return response;
}

function parseInmangaConsultResults(html: string, requestUrl: URL): NormalizedSeriesSummary[] {
  const items: NormalizedSeriesSummary[] = [];
  const seen = new Set<string>();
  const linkRegex =
    /<a\b[^>]*\bhref="[^"]*\/ver\/manga\/[^/"]+\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of html.matchAll(linkRegex)) {
    const id = match[1].toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);

    const body = match[2];
    const title = plainText(body.match(/<h4\b[^>]*>([\s\S]*?)<\/h4>/i)?.[1] ?? "") || "Sin título";
    const imgMatch =
      body.match(/<img\b[^>]*\bdata-src="([^"]+)"/i)?.[1] ??
      body.match(/<img\b[^>]*\bsrc="([^"]+)"/i)?.[1] ??
      "";
    const coverRaw =
      (imgMatch && upgradeHttpsUrl(imgMatch, INMANGA_ORIGIN)) ||
      `${INMANGA_CDN_ORIGIN}/i/m/${id}/t/o/${id}.jpg`;

    items.push({
      id,
      provider: "inmanga",
      title,
      description: null,
      coverUrl: buildImageProxyUrl(requestUrl, coverRaw, "inmanga"),
      genres: [],
      languages: ["es"],
    });
  }
  return items;
}

async function inmangaConsult(
  requestUrl: URL,
  query: string,
  skip: number,
  take: number,
): Promise<NormalizedSeriesSummary[]> {
  const body = new URLSearchParams({
    "filter[generes][]": "-1",
    "filter[queryString]": query,
    "filter[skip]": String(skip),
    "filter[take]": String(take),
    "filter[sortby]": "1",
    "filter[broadcastStatus]": "0",
    "filter[onlyFavorites]": "false",
    d: "",
  });
  const resp = await upstreamInmanga("/manga/getMangasConsultResult", {
    method: "POST",
    headers: {
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    },
    body,
  });
  const html = await resp.text();
  return parseInmangaConsultResults(html, requestUrl);
}

async function inmangaPopular(requestUrl: URL): Promise<{ items: NormalizedSeriesSummary[] }> {
  const items = await inmangaConsult(requestUrl, "", 0, 16);
  return { items };
}

async function inmangaSearch(
  requestUrl: URL,
  query: string,
  page: number,
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const take = 20;
  const skip = Math.max(0, (page - 1) * take);
  const items = await inmangaConsult(requestUrl, query.trim(), skip, take);
  return {
    items,
    hasNext: items.length >= take,
  };
}

interface InmangaChapterDto {
  Number?: number | null;
  RegistrationDate?: string | null;
  Identification?: string;
  FriendlyChapterNumber?: string | null;
  Description?: string | null;
}

async function inmangaSeriesDetail(
  requestUrl: URL,
  id: string,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const [html, chaptersResp] = await Promise.all([
    upstreamInmanga(`/ver/manga/any/${id}`)
      .then((r) => r.text())
      .catch(() => ""),
    upstreamInmanga(`/chapter/getall?mangaIdentification=${encodeURIComponent(id)}`),
  ]);

  const rawJson = (await chaptersResp.json()) as { data?: string | { result?: InmangaChapterDto[] } };
  const inner =
    typeof rawJson.data === "string"
      ? (JSON.parse(rawJson.data) as { result?: InmangaChapterDto[] })
      : rawJson.data ?? {};
  const dtos = Array.isArray(inner.result) ? [...inner.result] : [];

  dtos.sort((a, b) => {
    const na = typeof a.Number === "number" && Number.isFinite(a.Number) ? a.Number : 0;
    const nb = typeof b.Number === "number" && Number.isFinite(b.Number) ? b.Number : 0;
    return order === "asc" ? na - nb : nb - na;
  });

  const offset = Math.max(0, (page - 1) * CHAPTERS_PER_PAGE);
  const sliced = dtos.slice(offset, offset + CHAPTERS_PER_PAGE);
  const chapters: NormalizedChapterItem[] = sliced
    .filter((d) => typeof d.Identification === "string" && d.Identification.trim().length > 0)
    .map((d) => {
      const chNum =
        d.FriendlyChapterNumber?.trim() ||
        (typeof d.Number === "number" && Number.isFinite(d.Number) ? String(d.Number) : "?");
      const chTitle = d.Description?.trim() || `Capítulo ${chNum}`;
      const pubDate =
        d.RegistrationDate && d.RegistrationDate.length >= 10 ? d.RegistrationDate.slice(0, 10) : null;
      return {
        id: d.Identification!.trim(),
        title: chTitle,
        chapterNumber: chNum,
        volumeNumber: null,
        language: "es",
        scanlator: "InManga",
        publicationDate: pubDate,
      };
    });

  const ogTitle =
    html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+content="([^"]+)"[^>]+property="og:title"/i)?.[1] ??
    "";
  const h1Title = plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  const title = h1Title || plainText(ogTitle.replace(/\s*Manga Online\s*-\s*InManga/i, "")) || id;

  const col3Block = html.match(/<div\b[^>]*class="[^"]*col-md-3[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<div\b[^>]*class="[^"]*col-md-9/i)?.[1] ?? "";
  const coverMatch =
    col3Block.match(/<img\b[^>]*\bsrc="(https?:\/\/[^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+property="og:image"[^>]+content="(https?:\/\/[^"]+)"/i)?.[1] ??
    `${INMANGA_CDN_ORIGIN}/i/m/${id}/t/o/${id}.jpg`;
  const coverRaw = upgradeHttpsUrl(coverMatch, INMANGA_ORIGIN) || `${INMANGA_CDN_ORIGIN}/i/m/${id}/t/o/${id}.jpg`;

  const rawDesc =
    html.match(/<div\b[^>]*class="[^"]*panel-body[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "";
  const description = rawDesc ? plainText(rawDesc) : null;

  const statusSource = col3Block || html;
  const status = statusSource.includes("Finalizado")
    ? "completed"
    : statusSource.includes("Pausa")
      ? "hiatus"
      : "ongoing";

  return {
    id,
    provider: "inmanga",
    title,
    coverUrl: buildImageProxyUrl(requestUrl, coverRaw, "inmanga"),
    description,
    author: null,
    artist: null,
    status,
    genres: [],
    availableLanguages: ["es"],
    activeLanguage: "es",
    order,
    page,
    totalChapters: dtos.length,
    hasNextPage: offset + chapters.length < dtos.length,
    chapters,
  };
}

function extractInputValueById(html: string, inputId: string): string | null {
  const escaped = inputId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const p1 = new RegExp(`<input\\b[^>]*\\bid="${escaped}"[^>]*\\bvalue="([^"]*)"`, "i");
  const p2 = new RegExp(`<input\\b[^>]*\\bvalue="([^"]*)"[^>]*\\bid="${escaped}"`, "i");
  const val = html.match(p1)?.[1] ?? html.match(p2)?.[1];
  return val?.trim() || null;
}

async function inmangaPages(
  requestUrl: URL,
  chapterId: string,
  fallbackMangaId: string,
): Promise<{ pages: string[] }> {
  const html = await (
    await upstreamInmanga(`/chapter/chapterIndexControls?identification=${encodeURIComponent(chapterId)}`)
  ).text();

  const resolvedMangaId = extractInputValueById(html, "MangaIdentification") || fallbackMangaId;
  const resolvedChapterId = extractInputValueById(html, "ChapterIdentification") || chapterId;

  const pageIds: string[] = [];
  for (const match of html.matchAll(/<img\b[^>]*class="[^"]*\bImageContainer\b[^"]*"[^>]*>/gi)) {
    const idAttr = match[0].match(/\bid="([^"]+)"/i)?.[1]?.trim();
    if (idAttr) pageIds.push(idAttr);
  }

  if (pageIds.length === 0) {
    const selectBlock =
      html.match(/<select\b[^>]*(?:\bid="PageList"|\bclass="[^"]*\bPageListClass\b[^"]*")[^>]*>([\s\S]*?)<\/select>/i)?.[1] ??
      "";
    for (const opt of selectBlock.matchAll(/<option\b[^>]*\bvalue="([^"]+)"/gi)) {
      const val = opt[1].trim();
      if (val) pageIds.push(val);
    }
  }

  if (pageIds.length === 0) {
    throw new Error("InManga no devolvió páginas para este capítulo");
  }

  return {
    pages: pageIds.map((pid) =>
      buildImageProxyUrl(
        requestUrl,
        `${INMANGA_CDN_ORIGIN}/i/m/${resolvedMangaId}/c/${resolvedChapterId}/o/${pid}.jpg`,
        "inmanga",
      ),
    ),
  };
}

/* ========================= LeerCapítulo ========================= */

async function upstreamLeerCapitulo(path: string): Promise<Response> {
  const response = await fetchWithTimeout(LEERCAPITULO_ORIGIN + path, {
    headers: {
      "User-Agent": BROWSER_CHROME_UA,
      Referer: `${LEERCAPITULO_ORIGIN}/`,
      Accept: "*/*",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    },
  });
  if (!response.ok) throw new Error(`LeerCapítulo respondió ${response.status}`);
  return response;
}

function cleanLeerCapituloSeriesId(raw: string): string {
  return raw.trim().replace(/^\/+|\/+$/g, "").replace(/^manga\//i, "");
}

async function leerCapituloSearch(
  requestUrl: URL,
  query: string,
  page: number,
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const resp = await upstreamLeerCapitulo(`/search/?q=${encodeURIComponent(query.trim())}`);
  const rawItems = (await resp.json()) as Array<{
    name?: string;
    status?: string | null;
    cover_uri?: string | null;
    uri?: string;
  }>;
  const all: NormalizedSeriesSummary[] = (Array.isArray(rawItems) ? rawItems : []).flatMap((item) => {
    const id = item.uri ? cleanLeerCapituloSeriesId(item.uri) : "";
    if (!id || id.includes("..") || !LEERCAPITULO_SERIES_ID.test(id)) return [];
    const coverRaw = item.cover_uri ? upgradeHttpsUrl(item.cover_uri, LEERCAPITULO_ORIGIN) : "";
    return [
      {
        id,
        provider: "leercapitulo",
        title: plainText(item.name ?? "") || id,
        description: null,
        coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "leercapitulo") : "",
        genres: [],
        languages: ["es"],
      },
    ];
  });

  const limit = 20;
  const offset = Math.max(0, (page - 1) * limit);
  const items = all.slice(offset, offset + limit);
  return {
    items,
    hasNext: offset + items.length < all.length,
  };
}

async function leerCapituloPopular(requestUrl: URL): Promise<{ items: NormalizedSeriesSummary[] }> {
  const html = await (await upstreamLeerCapitulo("/")).text();
  const sections = Array.from(html.matchAll(/<section\b[^>]*class="[^"]*\blc-panel\b[^"]*"[^>]*>([\s\S]*?)<\/section>/gi));
  const popularSection =
    sections.find((m) => /<h2\b[^>]*>[\s\S]*?Populares[\s\S]*?<\/h2>/i.test(m[1]))?.[1] ?? html;

  const items: NormalizedSeriesSummary[] = [];
  const seen = new Set<string>();
  const itemRegex =
    /<a\b[^>]*class="[^"]*\blc-side-item\b[^"]*"[^>]*href="(\/manga\/[^"]+)"[^>]*>([\s\S]*?)<\/a>|<a\b[^>]*href="(\/manga\/[^"]+)"[^>]*class="[^"]*\blc-side-item\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  for (const match of popularSection.matchAll(itemRegex)) {
    const href = match[1] ?? match[3] ?? "";
    const body = match[2] ?? match[4] ?? "";
    const id = cleanLeerCapituloSeriesId(href);
    if (!id || id.includes("..") || seen.has(id)) continue;
    seen.add(id);

    const coverSrc =
      body.match(/<img\b[^>]*\b(?:src|data-src)="([^"]+)"/i)?.[1] ?? "";
    const coverRaw = coverSrc ? upgradeHttpsUrl(coverSrc, LEERCAPITULO_ORIGIN) : "";
    const name =
      plainText(body.match(/<span\b[^>]*class="[^"]*\blc-side-name\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "") ||
      plainText(body.match(/alt="(?:Portada de\s*)?([^"]+)"/i)?.[1] ?? "") ||
      id;

    items.push({
      id,
      provider: "leercapitulo",
      title: name,
      description: null,
      coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "leercapitulo") : "",
      genres: [],
      languages: ["es"],
    });
    if (items.length >= 16) break;
  }

  return { items };
}

async function leerCapituloSeriesDetail(
  requestUrl: URL,
  rawId: string,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const cleanId = cleanLeerCapituloSeriesId(rawId);
  const html = await (await upstreamLeerCapitulo(`/manga/${cleanId}/`)).text();

  // Strictly scope title & cover to article.lc-panel so sidebar Populares cover is never picked
  const articleBlock =
    html.match(/<article\b[^>]*class="[^"]*\blc-panel\b[^"]*"[^>]*>([\s\S]*?)<\/article>/i)?.[1] ?? "";
  const coverContainer =
    (articleBlock || html).match(/<div\b[^>]*class="[^"]*\blc-cover-lg\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ??
    articleBlock;

  const title =
    plainText((articleBlock || html).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "") ||
    cleanId.split("/").pop()?.replace(/-/g, " ") ||
    cleanId;

  const coverSrc =
    coverContainer.match(/<img\b[^>]*\b(?:src|data-src)="([^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+(?:property|name)="og:image"[^>]+content="([^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+content="([^"]+)"[^>]+(?:property|name)="og:image"/i)?.[1] ??
    "";
  const coverRaw = coverSrc ? upgradeHttpsUrl(coverSrc, LEERCAPITULO_ORIGIN) : "";

  const sinopsisSection =
    html.match(/<section\b[^>]*id="sinopsis"[^>]*>([\s\S]*?)<\/section>/i)?.[1] ?? "";
  const sinopsisParagraph = plainText(sinopsisSection.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "");
  const metaDesc =
    html.match(/<meta[^>]+(?:property|name)="(?:og:)?description"[^>]+content="([^"]+)"/i)?.[1] ?? "";
  const description =
    sinopsisParagraph && !sinopsisParagraph.toLowerCase().includes("no tiene sinopsis")
      ? sinopsisParagraph
      : plainText(metaDesc) || null;

  const factsBlock = html.match(/<ul\b[^>]*class="[^"]*\blc-facts\b[^"]*"[^>]*>([\s\S]*?)<\/ul>/i)?.[1] ?? "";
  let author: string | null = null;
  let artist: string | null = null;
  let statusText = "";
  for (const liMatch of factsBlock.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)) {
    const liBody = liMatch[1];
    const keyLabel = plainText(liBody.match(/<span\b[^>]*class="[^"]*\bk\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "").toLowerCase();
    const fullText = plainText(liBody);
    if (keyLabel.includes("estado")) {
      statusText = fullText;
    } else if (keyLabel.includes("autor")) {
      const val = fullText.replace(/^Autor\s*/i, "").trim();
      if (val) author = val;
    } else if (keyLabel.includes("dibujo") || keyLabel.includes("artista")) {
      const val = fullText.replace(/^(?:Dibujo|Artista)\s*/i, "").trim();
      if (val) artist = val;
    }
  }

  const lowerStatus = (statusText || html).toLowerCase();
  const status =
    lowerStatus.includes("finalizado") || lowerStatus.includes("completed")
      ? "completed"
      : lowerStatus.includes("pausa") || lowerStatus.includes("hiatus") || lowerStatus.includes("paused")
        ? "hiatus"
        : lowerStatus.includes("cancel")
          ? "cancelled"
          : "ongoing";

  const genres = Array.from(
    new Set(
      Array.from(
        (articleBlock || html).matchAll(
          /<a\b[^>]*class="[^"]*\bbadge\b[^"]*"[^>]*href="[^"]*(?:genre=|theme=)[^"]*"[^>]*>([\s\S]*?)<\/a>|<a\b[^>]*href="[^"]*(?:genre=|theme=)[^"]*"[^>]*class="[^"]*\bbadge\b[^"]*"[^>]*>([\s\S]*?)<\/a>/gi,
        ),
      )
        .map((m) => plainText(m[1] ?? m[2] ?? ""))
        .filter(Boolean),
    ),
  );

  const parsedChapters: Array<NormalizedChapterItem & { numericOrder: number }> = [];
  const seenChapters = new Set<string>();
  const rowRegex =
    /<a\b([^>]*)class="[^"]*\blc-chapter-row\b[^"]*"([^>]*)>([\s\S]*?)<\/a>/gi;

  for (const row of html.matchAll(rowRegex)) {
    const attrs = `${row[1]} ${row[2]}`;
    const href = attrs.match(/\bhref="(\/leer\/[^"]+)"/i)?.[1]?.trim();
    if (!href || seenChapters.has(href)) continue;
    seenChapters.add(href);

    const body = row[3];
    const chTitle =
      plainText(body.match(/<span\b[^>]*class="[^"]*\bn\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "") ||
      "Capítulo";
    const rawDate =
      plainText(body.match(/<span\b[^>]*class="[^"]*\bd\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "");
    const pubDate = rawDate.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
    const numMatch = chTitle.match(/\d+(?:\.\d+)?/) ?? href.match(/\/(\d+(?:\.\d+)?)(?:\/|$)/);
    const numVal = numMatch ? Number.parseFloat(numMatch[0]) : 0;
    const chNum = Number.isFinite(numVal) ? String(numVal) : "0";

    parsedChapters.push({
      id: href,
      title: chTitle,
      chapterNumber: chNum,
      volumeNumber: null,
      language: "es",
      scanlator: "LeerCapítulo",
      publicationDate: pubDate,
      numericOrder: Number.isFinite(numVal) ? numVal : 0,
    });
  }

  parsedChapters.sort((a, b) =>
    order === "asc" ? a.numericOrder - b.numericOrder : b.numericOrder - a.numericOrder,
  );

  const offset = Math.max(0, (page - 1) * CHAPTERS_PER_PAGE);
  const sliced = parsedChapters.slice(offset, offset + CHAPTERS_PER_PAGE).map(({ numericOrder: _, ...ch }) => ch);

  return {
    id: cleanId,
    provider: "leercapitulo",
    title,
    coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "leercapitulo") : null,
    description,
    author,
    artist,
    status,
    genres,
    availableLanguages: ["es"],
    activeLanguage: "es",
    order,
    page,
    totalChapters: parsedChapters.length,
    hasNextPage: offset + sliced.length < parsedChapters.length,
    chapters: sliced,
  };
}

async function leerCapituloPages(requestUrl: URL, chapterId: string): Promise<{ pages: string[] }> {
  const path = chapterId.startsWith("/") ? chapterId : `/${chapterId}`;
  const html = await (await upstreamLeerCapitulo(path)).text();
  const scope =
    html.match(/<div\b[^>]*id="imagesContainer"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? html;

  const pages: string[] = [];
  for (const match of scope.matchAll(/<img\b[^>]*\bdata-src="([^"]+)"[^>]*>/gi)) {
    const resolved = upgradeHttpsUrl(match[1], LEERCAPITULO_ORIGIN);
    if (resolved) pages.push(buildImageProxyUrl(requestUrl, resolved, "leercapitulo"));
  }
  if (pages.length === 0) {
    throw new Error("LeerCapítulo no devolvió páginas para este capítulo");
  }
  return { pages };
}

/* =========================== MangaPill =========================== */

async function upstreamMangaPill(path: string): Promise<Response> {
  const response = await fetchWithTimeout(MANGAPILL_ORIGIN + path, {
    headers: {
      "User-Agent": BROWSER_CHROME_UA,
      Referer: `${MANGAPILL_ORIGIN}/`,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!response.ok) throw new Error(`MangaPill respondió ${response.status}`);
  return response;
}

async function mangaPillSearch(
  requestUrl: URL,
  query: string,
  page: number,
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const html = await (
    await upstreamMangaPill(`/search?q=${encodeURIComponent(query.trim())}&page=${page}`)
  ).text();

  const items: NormalizedSeriesSummary[] = [];
  const seen = new Set<string>();
  const chunks = html.split(/(?=<a\b[^>]*href="\/manga\/\d+\/[^"]+")/i).slice(1);

  for (const chunk of chunks) {
    const hrefMatch = chunk.match(/^<a\b[^>]*href="(\/manga\/\d+\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!hrefMatch) continue;
    const id = hrefMatch[1].replace(/^\/+/, "");
    if (seen.has(id)) continue;

    const coverRaw =
      chunk.match(/<img\b[^>]*\b(?:data-src|src)="(https?:\/\/[^"]+)"/i)?.[1] ?? "";
    const cardWindow = chunk.slice(0, 1400);
    const titleBlock = cardWindow.match(
      /<a\b[^>]*href="\/manga\/\d+\/[^"]+"[^>]*class="[^"]*\bmb-2\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i,
    )?.[1];
    const title =
      plainText(titleBlock?.match(/<div\b[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "") ||
      plainText(hrefMatch[2].match(/<div\b[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "") ||
      id.split("/").pop()?.replace(/-/g, " ") ||
      id;

    if (!coverRaw && !titleBlock) continue;
    seen.add(id);

    const safeCover = coverRaw ? upgradeHttpsUrl(coverRaw, MANGAPILL_ORIGIN) : "";
    items.push({
      id,
      provider: "mangapill",
      title,
      description: null,
      coverUrl: safeCover ? buildImageProxyUrl(requestUrl, safeCover, "mangapill") : "",
      genres: [],
      languages: ["en"],
    });
  }

  const hasNext = /<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>\s*Next\s*<\/a>/i.test(html);
  return { items, hasNext };
}

async function mangaPillPopular(requestUrl: URL): Promise<{ items: NormalizedSeriesSummary[] }> {
  const html = await (await upstreamMangaPill("/")).text();
  const items: NormalizedSeriesSummary[] = [];
  const seen = new Set<string>();

  const featuredStart = html.indexOf('class="featured-grid"');
  const featuredSection = featuredStart >= 0 ? html.slice(featuredStart, featuredStart + 25000) : html;
  for (const card of featuredSection.split(/<div\s+class="rounded">/i).slice(1)) {
    const idMatch = card.match(/href="(\/manga\/\d+\/[^"]+)"/i);
    if (!idMatch) continue;
    const id = idMatch[1].replace(/^\/+/, "");
    if (seen.has(id)) continue;

    const coverRaw = card.match(/<img\b[^>]*\b(?:data-src|src)="(https?:\/\/[^"]+)"/i)?.[1] ?? "";
    const titleHtml = card.match(/href="\/manga\/\d+\/[^"]+"[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? "";
    const title = plainText(titleHtml) || id;
    seen.add(id);

    const safeCover = coverRaw ? upgradeHttpsUrl(coverRaw, MANGAPILL_ORIGIN) : "";
    items.push({
      id,
      provider: "mangapill",
      title,
      description: null,
      coverUrl: safeCover ? buildImageProxyUrl(requestUrl, safeCover, "mangapill") : "",
      genres: [],
      languages: ["en"],
    });
    if (items.length >= 16) break;
  }

  return { items };
}

async function mangaPillSeriesDetail(
  requestUrl: URL,
  rawId: string,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const cleanId = rawId.replace(/^\/+|\/+$/g, "");
  const html = await (await upstreamMangaPill(`/${cleanId}`)).text();

  const title =
    plainText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "") ||
    cleanId.split("/").pop()?.replace(/-/g, " ") ||
    cleanId;

  const mainFlex = html.match(/<div\b[^>]*class="[^"]*sm:flex-row[^"]*"[^>]*>([\s\S]*?)<div\b[^>]*class="[^"]*border border-border/i)?.[1] ?? html;
  const coverSrc =
    mainFlex.match(/<img\b[^>]*\b(?:data-src|src)="(https?:\/\/[^"]+)"/i)?.[1] ??
    html.match(/<meta[^>]+property="og:image"[^>]+content="(https?:\/\/[^"]+)"/i)?.[1] ??
    "";
  const coverRaw = coverSrc ? upgradeHttpsUrl(coverSrc, MANGAPILL_ORIGIN) : "";

  const descHtml =
    mainFlex.match(/<p\b[^>]*class="[^"]*\btext-sm\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? "";
  const description = descHtml
    ? plainText(descHtml.replace(/<br\s*\/?>/gi, "\n"))
    : plainText(html.match(/<meta[^>]+name="description"[^>]+content="([^"]+)"/i)?.[1] ?? "") || null;

  const rawStatus = plainText(
    mainFlex.match(/<label\b[^>]*>\s*Status\s*<\/label>\s*<div[^>]*>([\s\S]*?)<\/div>/i)?.[1] ?? "",
  ).toLowerCase();
  const status =
    rawStatus === "finished"
      ? "completed"
      : rawStatus === "on hiatus"
        ? "hiatus"
        : rawStatus === "discontinued"
          ? "cancelled"
          : "ongoing";

  const genres = Array.from(
    new Set(
      Array.from(mainFlex.matchAll(/<a\b[^>]*href="\/search\?genre=[^"]*"[^>]*>([\s\S]*?)<\/a>/gi))
        .map((m) => plainText(m[1]))
        .filter(Boolean),
    ),
  );

  const chaptersSection = html.match(/<div\b[^>]*id="chapters"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i)?.[1] ?? html;
  const parsedChapters: Array<NormalizedChapterItem & { numericOrder: number }> = [];
  const seenChapters = new Set<string>();
  for (const chMatch of chaptersSection.matchAll(/<a\b[^>]*href="(\/chapters\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const chId = chMatch[1].replace(/^\/+/, "");
    if (!chId || seenChapters.has(chId)) continue;
    seenChapters.add(chId);

    const chText = plainText(chMatch[2]);
    const numMatch = chText.match(/\d+(?:\.\d+)?/);
    const numStr = numMatch?.[0] ?? "?";
    const numVal = numMatch ? Number.parseFloat(numMatch[0]) : 0;

    parsedChapters.push({
      id: chId,
      title: chText || `Chapter ${numStr}`,
      chapterNumber: numStr,
      volumeNumber: null,
      language: "en",
      scanlator: "MangaPill",
      publicationDate: null,
      numericOrder: Number.isFinite(numVal) ? numVal : 0,
    });
  }

  parsedChapters.sort((a, b) =>
    order === "asc" ? a.numericOrder - b.numericOrder : b.numericOrder - a.numericOrder,
  );

  const offset = Math.max(0, (page - 1) * CHAPTERS_PER_PAGE);
  const sliced = parsedChapters.slice(offset, offset + CHAPTERS_PER_PAGE).map(({ numericOrder: _, ...ch }) => ch);

  return {
    id: cleanId,
    provider: "mangapill",
    title,
    coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "mangapill") : null,
    description,
    author: null,
    artist: null,
    status,
    genres,
    availableLanguages: ["en"],
    activeLanguage: "en",
    order,
    page,
    totalChapters: parsedChapters.length,
    hasNextPage: offset + sliced.length < parsedChapters.length,
    chapters: sliced,
  };
}

async function mangaPillPages(requestUrl: URL, chapterId: string): Promise<{ pages: string[] }> {
  const cleanId = chapterId.replace(/^\/+|\/+$/g, "");
  const html = await (await upstreamMangaPill(`/${cleanId}`)).text();
  const pages: string[] = [];
  for (const match of html.matchAll(/<img\b[^>]*class="[^"]*\bjs-page\b[^"]*"[^>]*>/gi)) {
    const src =
      match[0].match(/\bdata-src="(https?:\/\/[^"]+)"/i)?.[1] ??
      match[0].match(/\bsrc="(https?:\/\/[^"]+)"/i)?.[1];
    if (src) {
      const safe = upgradeHttpsUrl(src, MANGAPILL_ORIGIN);
      if (safe) pages.push(buildImageProxyUrl(requestUrl, safe, "mangapill"));
    }
  }
  if (pages.length === 0) {
    throw new Error("MangaPill no devolvió páginas para este capítulo");
  }
  return { pages };
}

/* ============================= Comizy ============================= */

async function upstreamComizyApi(path: string): Promise<Response> {
  const response = await fetchWithTimeout(COMIZY_API + path, {
    headers: {
      "User-Agent": BROWSER_CHROME_UA,
      Referer: `${COMIZY_ORIGIN}/`,
      Accept: "application/json, */*",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!response.ok) throw new Error(`Comizy respondió ${response.status}`);
  return response;
}

async function upstreamComizyWeb(path: string): Promise<Response> {
  const response = await fetchWithTimeout(COMIZY_ORIGIN + path, {
    headers: {
      "User-Agent": BROWSER_CHROME_UA,
      Referer: `${COMIZY_ORIGIN}/`,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
  });
  if (!response.ok) throw new Error(`Comizy respondió ${response.status}`);
  return response;
}

interface ComizyTitleItemDto {
  id: string;
  name: string;
  slug?: string | null;
  cover?: string | null;
  summary?: string | null;
  status?: string | null;
  genres?: Array<{ name: string; slug?: string | null }>;
  authors?: Array<{ name: string }>;
  artists?: Array<{ name: string }>;
}

interface ComizyChapterDto {
  id: string;
  name: string;
  slug?: string | null;
  number?: unknown;
  updated_at?: string | null;
  created_at?: string | null;
}

function parseComizyChapterNumber(
  name: string,
  slug?: string | null,
  numberVal?: unknown,
): { num: number; str: string } {
  const nameMatch = name.match(/chapter\s*([\d.]+)/i);
  if (nameMatch) {
    const n = Number.parseFloat(nameMatch[1]);
    if (Number.isFinite(n)) {
      return { num: n, str: Number.isInteger(n) ? n.toFixed(0) : String(n) };
    }
  }
  if (slug) {
    const slugMatch = slug.match(/chapter-(\d+(?:\.\d+)?)/i);
    if (slugMatch) {
      const n = Number.parseFloat(slugMatch[1]);
      if (Number.isFinite(n)) {
        return { num: n, str: Number.isInteger(n) ? n.toFixed(0) : String(n) };
      }
    }
    const slugSubMatch = slug.match(/chapter-(\d+)-(\d+)/i);
    if (slugSubMatch) {
      const combined = `${slugSubMatch[1]}.${slugSubMatch[2]}`;
      const n = Number.parseFloat(combined);
      if (Number.isFinite(n)) return { num: n, str: combined };
    }
  }
  if (typeof numberVal === "number" && Number.isFinite(numberVal)) {
    return { num: numberVal, str: Number.isInteger(numberVal) ? numberVal.toFixed(0) : String(numberVal) };
  }
  return { num: 0, str: "0" };
}

function mapComizySummary(item: ComizyTitleItemDto, requestUrl: URL): NormalizedSeriesSummary {
  const coverRaw = item.cover ? upgradeHttpsUrl(item.cover, COMIZY_ORIGIN) : "";
  return {
    id: item.id,
    provider: "comizy",
    title: plainText(item.name) || item.id,
    description: item.summary ? plainText(item.summary) : null,
    coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "comizy") : "",
    genres: (item.genres ?? []).map((g) => g.name.trim()).filter(Boolean),
    languages: ["en"],
  };
}

async function resolveComizyMangaId(idOrSlug: string): Promise<string> {
  const clean = idOrSlug.trim().replace(/^\/+|\/+$/g, "");
  const slug = clean.split("/").pop() || clean;
  if (/^[a-z0-9]{8}$/i.test(slug)) return slug;

  try {
    const html = await (await upstreamComizyWeb(`/${encodeURIComponent(slug)}`)).text();
    const nextData = html.match(/<script\b[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
    if (nextData) {
      const parsed = JSON.parse(nextData) as {
        props?: { pageProps?: { initialManga?: { id?: string } } };
      };
      const resolved = parsed.props?.pageProps?.initialManga?.id?.trim();
      if (resolved) return resolved;
    }
  } catch {
    // Fallback to raw slug
  }
  return slug;
}

async function comizySearch(
  requestUrl: URL,
  query: string,
  page: number,
): Promise<{ items: NormalizedSeriesSummary[]; hasNext: boolean }> {
  const limit = 20;
  const resp = await upstreamComizyApi(
    `/titles/search?q=${encodeURIComponent(query.trim())}&page=${page}&limit=${limit}`,
  );
  const payload = (await resp.json()) as {
    data?: {
      items?: ComizyTitleItemDto[];
      pagination?: { has_next?: boolean };
    };
  };
  const items = (payload.data?.items ?? []).map((item) => mapComizySummary(item, requestUrl));
  return {
    items,
    hasNext: Boolean(payload.data?.pagination?.has_next) && items.length > 0,
  };
}

async function comizyPopular(requestUrl: URL): Promise<{ items: NormalizedSeriesSummary[] }> {
  const resp = await upstreamComizyApi("/titles/home");
  const payload = (await resp.json()) as {
    data?: {
      popular?: ComizyTitleItemDto[];
      trending?: ComizyTitleItemDto[];
      latest?: { items?: ComizyTitleItemDto[] };
    };
  };
  const list =
    payload.data?.popular?.length
      ? payload.data.popular
      : payload.data?.trending?.length
        ? payload.data.trending
        : payload.data?.latest?.items ?? [];
  return {
    items: list.slice(0, 16).map((item) => mapComizySummary(item, requestUrl)),
  };
}

async function comizySeriesDetail(
  requestUrl: URL,
  rawId: string,
  order: "asc" | "desc",
  page: number,
): Promise<NormalizedSeriesDetail> {
  const resolvedId = await resolveComizyMangaId(rawId);
  const [titleResp, chaptersResp] = await Promise.all([
    upstreamComizyApi(`/titles/${encodeURIComponent(resolvedId)}`),
    upstreamComizyApi(`/titles/${encodeURIComponent(resolvedId)}/chapters`),
  ]);

  const titleJson = (await titleResp.json()) as { data?: { title?: ComizyTitleItemDto } };
  const details = titleJson.data?.title;
  if (!details) throw new Error("Comizy no devolvió detalles para esta serie");

  const chaptersJson = (await chaptersResp.json()) as { data?: { chapters?: ComizyChapterDto[] } };
  const rawChapters = [...(chaptersJson.data?.chapters ?? [])];

  rawChapters.sort((a, b) => {
    const na = parseComizyChapterNumber(a.name, a.slug, a.number).num;
    const nb = parseComizyChapterNumber(b.name, b.slug, b.number).num;
    return order === "asc" ? na - nb : nb - na;
  });

  const offset = Math.max(0, (page - 1) * CHAPTERS_PER_PAGE);
  const sliced = rawChapters.slice(offset, offset + CHAPTERS_PER_PAGE);
  const chapters: NormalizedChapterItem[] = sliced.map((ch) => {
    const { str } = parseComizyChapterNumber(ch.name, ch.slug, ch.number);
    const rawDate = ch.updated_at || ch.created_at || "";
    return {
      id: `${resolvedId}|${ch.id}`,
      title: plainText(ch.name) || `Chapter ${str}`,
      chapterNumber: str,
      volumeNumber: null,
      language: "en",
      scanlator: "Comizy",
      publicationDate: rawDate ? rawDate.split("T")[0] || null : null,
    };
  });

  const lowerStatus = (details.status ?? "ongoing").toLowerCase();
  const status =
    lowerStatus === "completed"
      ? "completed"
      : lowerStatus === "hiatus"
        ? "hiatus"
        : lowerStatus === "cancelled"
          ? "cancelled"
          : "ongoing";

  const coverRaw = details.cover ? upgradeHttpsUrl(details.cover, COMIZY_ORIGIN) : "";

  return {
    id: details.id || resolvedId,
    provider: "comizy",
    title: plainText(details.name) || resolvedId,
    coverUrl: coverRaw ? buildImageProxyUrl(requestUrl, coverRaw, "comizy") : null,
    description: details.summary ? plainText(details.summary) : null,
    author: details.authors?.[0]?.name?.trim() || null,
    artist: details.artists?.[0]?.name?.trim() || null,
    status,
    genres: (details.genres ?? []).map((g) => g.name.trim()).filter(Boolean),
    availableLanguages: ["en"],
    activeLanguage: "en",
    order,
    page,
    totalChapters: rawChapters.length,
    hasNextPage: offset + chapters.length < rawChapters.length,
    chapters,
  };
}

async function comizyPages(
  requestUrl: URL,
  mangaId: string,
  rawChapterId: string,
): Promise<{ pages: string[] }> {
  const [partManga, actualChapter] = rawChapterId.includes("|")
    ? rawChapterId.split("|", 2)
    : [mangaId, rawChapterId];
  const resolvedMangaId = await resolveComizyMangaId(partManga || mangaId);
  if (!COMIZY_SERIES_ID.test(resolvedMangaId) || !COMIZY_CHAPTER_ID.test(actualChapter)) {
    throw new Error("Identificador de capítulo de Comizy inválido");
  }

  const resp = await upstreamComizyApi(
    `/titles/${encodeURIComponent(resolvedMangaId)}/chapters/${encodeURIComponent(actualChapter)}/images`,
  );
  const payload = (await resp.json()) as { data?: { images?: string[] } };
  const images = (payload.data?.images ?? [])
    .map((img) => upgradeHttpsUrl(img, COMIZY_ORIGIN))
    .filter(Boolean);

  if (images.length === 0) {
    throw new Error("Comizy no devolvió páginas para este capítulo");
  }
  return {
    pages: images.map((imgUrl) => buildImageProxyUrl(requestUrl, imgUrl, "comizy")),
  };
}

function resolveImageUpstreamHeaders(
  hostname: string,
  providerHint?: string | null,
): { referer: string; ua: string } {
  const lower = hostname.toLowerCase();
  const hint = (providerHint ?? "").trim().toLowerCase();

  if (lower === "uploads.mangadex.org" || hint === "mangadex") {
    return { referer: "https://mangadex.org/", ua: USER_AGENT };
  }
  if (isWeebCentralHost(lower) || hint === "weebcentral") {
    return { referer: `${WEEBCENTRAL_ORIGIN}/`, ua: WEEBCENTRAL_USER_AGENT };
  }
  if (lower === "inmanga.com" || lower.endsWith(".inmanga.com") || lower.endsWith(".intomanga.com") || hint === "inmanga") {
    return { referer: `${INMANGA_ORIGIN}/`, ua: BROWSER_CHROME_UA };
  }
  if (
    lower === "leercapitulo.co" ||
    lower.endsWith(".leercapitulo.co") ||
    lower === "t34798ndc.com" ||
    lower.endsWith(".t34798ndc.com") ||
    hint === "leercapitulo"
  ) {
    return { referer: `${LEERCAPITULO_ORIGIN}/`, ua: BROWSER_CHROME_UA };
  }
  if (
    lower === "mangapill.com" ||
    lower.endsWith(".mangapill.com") ||
    lower === "readdetectiveconan.com" ||
    lower.endsWith(".readdetectiveconan.com") ||
    hint === "mangapill"
  ) {
    return { referer: `${MANGAPILL_ORIGIN}/`, ua: BROWSER_CHROME_UA };
  }
  if (
    lower === "comizy.io" ||
    lower.endsWith(".comizy.io") ||
    lower === "cmzcdn.org" ||
    lower.endsWith(".cmzcdn.org") ||
    hint === "comizy"
  ) {
    return { referer: `${COMIZY_ORIGIN}/`, ua: BROWSER_CHROME_UA };
  }
  if (lower === "animeav1.com" || lower.endsWith(".animeav1.com") || hint === "animeav1") {
    return { referer: "https://animeav1.com/", ua: BROWSER_CHROME_UA };
  }
  if (lower === "tioanime.com" || lower.endsWith(".tioanime.com") || hint === "tioanime") {
    return { referer: "https://tioanime.com/", ua: BROWSER_CHROME_UA };
  }
  if (
    lower === "jkanime.net" ||
    lower.endsWith(".jkanime.net") ||
    lower.endsWith(".jkdesa.com") ||
    lower === "cdn.jkokru.com" ||
    hint === "jkanime"
  ) {
    return { referer: "https://jkanime.net/", ua: BROWSER_CHROME_UA };
  }
  return { referer: `${MANGAONI_ORIGIN}/`, ua: USER_AGENT };
}

async function proxyImage(rawUrl: string, providerHint?: string | null): Promise<Response> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return jsonResponse({ error: "URL de imagen inválida" }, 400);
  }
  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    !isAllowedImageHost(target.hostname)
  ) {
    return jsonResponse({ error: "Origen de imagen no permitido" }, 403);
  }

  const { referer, ua } = resolveImageUpstreamHeaders(target.hostname, providerHint);

  const resp = await fetchWithTimeout(
    target.href,
    {
      headers: {
        "User-Agent": ua,
        Referer: referer,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    },
    15000,
  );
  if (!resp.ok) {
    return jsonResponse({ error: `Imagen no disponible (${resp.status})` }, 502);
  }
  const contentType = resp.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("image/")) {
    return jsonResponse({ error: "El servidor remoto no devolvió una imagen válida" }, 502);
  }
  return new Response(resp.body, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
    },
  });
}

async function withEdgeCache(request: Request, handler: () => Promise<Response>): Promise<Response> {
  const cache = getEdgeCache();
  if (cache && request.method === "GET") {
    const cached = await cache.match(request);
    if (cached) return cached;
  }
  const response = await handler();
  if (cache && request.method === "GET" && response.ok && response.headers.get("Cache-Control")?.includes("public")) {
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

export async function mangoraWorkerFetch(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: CORS_HEADERS });
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const v1Marker = path.indexOf("/v1/");
  const v1Route = v1Marker >= 0 ? path.slice(v1Marker) : null;

  try {
    if (path === "/" || path === "" || v1Route === "/v1/health") {
      return jsonResponse({ ok: true, service: "mangora-public-api", version: 1 }, 200, 60);
    }

    if (v1Route) {
      if (v1Route.startsWith("/v1/anime/")) {
        const animeResponse = await handleAnimeWorkerRoute(request, url, v1Route, withEdgeCache);
        if (animeResponse) return animeResponse;
      }

      if (v1Route === "/v1/providers") {
        return jsonResponse(
          {
            version: 1,
            providers: [
              "mangaoni",
              "inmanga",
              "leercapitulo",
              "mangadex",
              "weebcentral",
              "mangapill",
              "comizy",
            ],
          },
          200,
          300,
        );
      }

      if (v1Route === "/v1/image") {
        const imageUrl = url.searchParams.get("url") ?? "";
        const providerHint = url.searchParams.get("provider");
        return withEdgeCache(request, () => proxyImage(imageUrl, providerHint));
      }

      const provider = (url.searchParams.get("provider") ?? "mangaoni").trim().toLowerCase();

      if (v1Route === "/v1/updates") {
        const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
        const lang = (url.searchParams.get("lang") ?? "es").trim().toLowerCase();
        if (page === 1 && provider === "mangaoni" && !url.searchParams.has("page")) {
          return withEdgeCache(request, async () => jsonResponse(await mangaOniUpdates(), 200, 120));
        }
        return withEdgeCache(request, async () => {
          if (provider === "mangaoni" && page === 1) {
            const items = (await mangaOniUpdates()).map((entry) => ({ ...entry, provider: "mangaoni" }));
            return jsonResponse({ items, hasMore: true }, 200, 120);
          }
          const mdPage = provider === "mangadex" ? page : Math.max(1, page - 1);
          return jsonResponse(await mangaDexLatestChapters(url, mdPage, lang), 200, 120);
        });
      }

      if (v1Route === "/v1/popular") {
        const lang = (url.searchParams.get("lang") ?? "es").trim().toLowerCase();
        return withEdgeCache(request, async () => {
          if (provider === "mangadex") {
            return jsonResponse(await mangaDexPopular(url, lang), 200, 300);
          }
          if (provider === "weebcentral") {
            return jsonResponse(await weebCentralPopular(url), 200, 300);
          }
          if (provider === "inmanga") {
            return jsonResponse(await inmangaPopular(url), 200, 300);
          }
          if (provider === "leercapitulo") {
            return jsonResponse(await leerCapituloPopular(url), 200, 300);
          }
          if (provider === "mangapill") {
            return jsonResponse(await mangaPillPopular(url), 200, 300);
          }
          if (provider === "comizy") {
            return jsonResponse(await comizyPopular(url), 200, 300);
          }
          if (provider === "mangaoni") {
            const updates = await mangaOniUpdates();
            const seen = new Set<string>();
            const items: NormalizedSeriesSummary[] = [];
            for (const entry of updates) {
              if (seen.has(entry.id)) continue;
              seen.add(entry.id);
              items.push({
                id: entry.id,
                title: entry.title,
                description: null,
                coverUrl: entry.cover ?? "",
                genres: [],
                languages: ["es"],
              });
            }
            return jsonResponse({ items }, 200, 180);
          }
          return jsonResponse({ error: "Proveedor no soportado" }, 400);
        });
      }

      if (v1Route === "/v1/search") {
        const query = url.searchParams.get("q")?.trim() ?? "";
        const tags = (url.searchParams.get("tags") ?? "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const lang = (url.searchParams.get("lang") ?? "es").trim().toLowerCase();
        const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
        if ((!query && tags.length === 0) || query.length > 120) {
          return jsonResponse({ error: "Consulta inválida" }, 400);
        }
        if (provider === "mangadex" || tags.length > 0) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await mangaDexSearch(url, query, page, tags, lang), 200, 120),
          );
        }
        if (provider === "weebcentral") {
          return withEdgeCache(
            request,
            async () => jsonResponse(await weebCentralSearch(url, query, page), 200, 120),
          );
        }
        if (provider === "inmanga") {
          return withEdgeCache(
            request,
            async () => jsonResponse(await inmangaSearch(url, query, page), 200, 120),
          );
        }
        if (provider === "leercapitulo") {
          return withEdgeCache(
            request,
            async () => jsonResponse(await leerCapituloSearch(url, query, page), 200, 120),
          );
        }
        if (provider === "mangapill") {
          return withEdgeCache(
            request,
            async () => jsonResponse(await mangaPillSearch(url, query, page), 200, 120),
          );
        }
        if (provider === "comizy") {
          return withEdgeCache(
            request,
            async () => jsonResponse(await comizySearch(url, query, page), 200, 120),
          );
        }
        if (provider === "mangaoni") {
          const raw = await mangaOniSearchRaw(query);
          const items: NormalizedSeriesSummary[] = raw.map((item) => ({
            id: item.id,
            provider: "mangaoni",
            title: item.title,
            description: null,
            coverUrl: item.cover ?? "",
            genres: [],
            languages: ["es"],
          }));
          return jsonResponse({ items, hasNext: false });
        }
        return jsonResponse({ error: "Proveedor no soportado" }, 400);
      }

      if (v1Route === "/v1/series") {
        const id = (url.searchParams.get("id") ?? "").trim();
        const order = url.searchParams.get("order") === "asc" ? "asc" : "desc";
        const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
        const lang = url.searchParams.get("lang")?.trim() || null;

        if (provider === "weebcentral" && WEEBCENTRAL_ID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await weebCentralSeriesDetail(url, id, order, page), 200, 120),
          );
        }

        if (provider === "mangadex" && MANGADEX_UUID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await mangaDexSeriesDetail(url, id, lang, order, page), 200, 120),
          );
        }

        if (provider === "inmanga" && INMANGA_UUID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await inmangaSeriesDetail(url, id, order, page), 200, 120),
          );
        }

        if (provider === "leercapitulo" && !id.includes("..") && LEERCAPITULO_SERIES_ID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await leerCapituloSeriesDetail(url, id, order, page), 200, 120),
          );
        }

        if (provider === "mangapill" && !id.includes("..") && MANGAPILL_SERIES_ID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await mangaPillSeriesDetail(url, id, order, page), 200, 120),
          );
        }

        if (provider === "comizy" && !id.includes("..") && COMIZY_SERIES_ID.test(id)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await comizySeriesDetail(url, id, order, page), 200, 120),
          );
        }

        if (provider === "mangaoni" && MANGAONI_SERIES_ID.test(id)) {
          return withEdgeCache(request, async () => {
            const detail = await mangaOniDetailRaw(id);
            const sorted = [...detail.chapters].sort((a, b) =>
              order === "asc" ? Number(a.number) - Number(b.number) : Number(b.number) - Number(a.number),
            );
            const offset = (page - 1) * CHAPTERS_PER_PAGE;
            const sliced = sorted.slice(offset, offset + CHAPTERS_PER_PAGE);
            const response: NormalizedSeriesDetail = {
              id: detail.id,
              provider: "mangaoni",
              title: detail.title,
              coverUrl: detail.cover ?? null,
              description: detail.description,
              author: null,
              artist: null,
              status: detail.status,
              genres: detail.genres,
              availableLanguages: ["es"],
              activeLanguage: "es",
              order,
              page,
              totalChapters: sorted.length,
              hasNextPage: offset + sliced.length < sorted.length,
              chapters: sliced.map((ch) => ({
                id: `${detail.id}|${ch.id}`,
                title: ch.title,
                chapterNumber: ch.number || "?",
                volumeNumber: null,
                language: "es",
                scanlator: "MangaOni",
                publicationDate: ch.date,
              })),
            };
            return jsonResponse(response, 200, 120);
          });
        }
        return jsonResponse({ error: "Identificador de serie inválido" }, 400);
      }

      if (v1Route === "/v1/chapter") {
        const mangaId = (url.searchParams.get("mangaId") ?? "").trim();
        const rawChapterId = (url.searchParams.get("chapterId") ?? "").trim();
        if (provider === "weebcentral" && WEEBCENTRAL_ID.test(rawChapterId)) {
          return withEdgeCache(request, async () => jsonResponse(await weebCentralPages(url, rawChapterId), 200, 120));
        }
        if (provider === "mangadex" && MANGADEX_UUID.test(rawChapterId)) {
          return withEdgeCache(request, async () => jsonResponse(await mangaDexPages(rawChapterId), 200, 120));
        }
        if (provider === "inmanga" && INMANGA_UUID.test(rawChapterId)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await inmangaPages(url, rawChapterId, mangaId), 200, 120),
          );
        }
        if (provider === "leercapitulo" && !rawChapterId.includes("..") && LEERCAPITULO_CHAPTER_ID.test(rawChapterId)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await leerCapituloPages(url, rawChapterId), 200, 120),
          );
        }
        if (provider === "mangapill" && !rawChapterId.includes("..") && MANGAPILL_CHAPTER_ID.test(rawChapterId)) {
          return withEdgeCache(
            request,
            async () => jsonResponse(await mangaPillPages(url, rawChapterId), 200, 120),
          );
        }
        if (provider === "comizy" && !rawChapterId.includes("..")) {
          const [partManga, actualChap] = rawChapterId.includes("|")
            ? rawChapterId.split("|", 2)
            : [mangaId, rawChapterId];
          if (COMIZY_SERIES_ID.test(partManga || mangaId) && COMIZY_CHAPTER_ID.test(actualChap)) {
            return withEdgeCache(
              request,
              async () => jsonResponse(await comizyPages(url, mangaId, rawChapterId), 200, 120),
            );
          }
        }
        if (provider === "mangaoni") {
          const [compoundMangaId, compoundChapter] = rawChapterId.includes("|")
            ? rawChapterId.split("|", 2)
            : [mangaId, rawChapterId];
          if (MANGAONI_SERIES_ID.test(compoundMangaId) && CHAPTER_DIGITS.test(compoundChapter)) {
            return withEdgeCache(
              request,
              async () => jsonResponse(await mangaOniPages(compoundMangaId, compoundChapter), 200, 300),
            );
          }
        }
        return jsonResponse({ error: "Identificador de capítulo inválido" }, 400);
      }

      return jsonResponse({ error: "Ruta v1 no encontrada" }, 404);
    }

    // Legacy root endpoints for backwards compatibility with earlier Mangora clients
    const id = url.searchParams.get("id") ?? "";
    const chapter = url.searchParams.get("chapter") ?? "";
    const query = url.searchParams.get("q")?.trim() ?? "";
    const endpoint = path.split("/").pop();

    if (endpoint === "updates") {
      return withEdgeCache(request, async () => jsonResponse(await mangaOniUpdates(), 200, 120));
    }
    if (endpoint === "search" && query && query.length <= 120) {
      return jsonResponse(await mangaOniSearchRaw(query));
    }
    if (endpoint === "series" && MANGAONI_SERIES_ID.test(id)) {
      return withEdgeCache(request, async () => jsonResponse(await mangaOniDetailRaw(id), 200, 120));
    }
    if (endpoint === "chapter" && MANGAONI_SERIES_ID.test(id) && CHAPTER_DIGITS.test(chapter)) {
      return withEdgeCache(request, async () => jsonResponse(await mangaOniPages(id, chapter), 200, 300));
    }

    return jsonResponse({ error: "Consulta inválida" }, 400);
  } catch (error) {
    const upstreamStatus =
      error instanceof Error &&
      /^(MangaOni|MangaDex|WeebCentral|InManga|LeerCapítulo|MangaPill|Comizy|AnimeAV1|JKAnime|TioAnime|ZillaHLS|JKPlayer|MP4Upload|Voe|YourUpload) respondió \d{3}$/.test(
        error.message,
      );
    const message = upstreamStatus ? error.message : "El proveedor no pudo entregar los datos solicitados.";
    console.warn("MangoraWorker", v1Route ?? path, error instanceof Error ? error.message : message);
    return jsonResponse({ error: message }, 502);
  }
}

export default { fetch: mangoraWorkerFetch };
