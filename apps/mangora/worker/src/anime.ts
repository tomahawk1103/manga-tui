const ANIMEAV1_ORIGIN = "https://animeav1.com";
const ANIMEAV1_CDN = "https://cdn.animeav1.com";
const JKANIME_ORIGIN = "https://jkanime.net";
const JKANIME_THUMB_CDN = "https://cdn.jkdesa.com/assets/images/animes/video/image_thumb/";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

export const ANIME_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, If-Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges",
};

function animeJson(data: unknown, status = 200, maxAge = 0): Response {
  return Response.json(data, {
    status,
    headers: {
      ...ANIME_CORS_HEADERS,
      "Cache-Control": maxAge > 0 ? `public, max-age=${maxAge}` : "no-store",
    },
  });
}

async function fetchTimeout(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isPublicHttpUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host) return false;
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "[::1]"
  ) {
    return false;
  }
  // Block IPv4 loopback, private, link-local, unspecified ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) {
    return false;
  }
  return true;
}

function v1BaseUrl(requestUrl: URL, routePath: string): string {
  const proxy = new URL(requestUrl.href);
  const marker = requestUrl.pathname.indexOf("/v1/");
  proxy.pathname = (marker >= 0 ? requestUrl.pathname.slice(0, marker) : "") + routePath;
  proxy.search = "";
  return proxy.href;
}

function proxyCover(requestUrl: URL, rawCover: string | null | undefined, provider: string): string | null {
  if (!rawCover) return null;
  const trimmed = rawCover.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) return null;
  const base = new URL(v1BaseUrl(requestUrl, "/v1/image"));
  base.searchParams.set("url", trimmed);
  base.searchParams.set("provider", provider);
  return base.href;
}

function proxyVideoUrl(requestUrl: URL, targetUrl: string, referer: string): string {
  const base = new URL(v1BaseUrl(requestUrl, "/v1/anime/proxy"));
  base.searchParams.set("u", targetUrl);
  if (referer) base.searchParams.set("r", referer);
  return base.href;
}

function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeBase64Utf8(raw: string): string | null {
  try {
    const clean = raw.trim().replace(/-/g, "+").replace(/_/g, "/");
    const padded = clean.padEnd(Math.ceil(clean.length / 4) * 4, "=");
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

// ============================================================================
// AnimeAV1 Provider
// ============================================================================

function resolveDevalueIndex(data: unknown[], idx: number, depth: number): unknown {
  if (depth > 32) throw new Error("SvelteKit devalue nesting too deep");
  if (idx < 0) return idx === -6 ? 0 : null;
  if (idx >= data.length) return null;

  const raw = data[idx];
  if (Array.isArray(raw)) {
    if (raw.length > 0 && typeof raw[0] === "string") {
      const inner = raw[1];
      if (typeof inner === "number" && Number.isInteger(inner)) {
        return resolveDevalueIndex(data, inner, depth + 1);
      }
      return inner ?? null;
    }
    return raw.map((item) =>
      typeof item === "number" && Number.isInteger(item)
        ? resolveDevalueIndex(data, item, depth + 1)
        : item,
    );
  }
  if (raw && typeof raw === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      out[k] =
        typeof v === "number" && Number.isInteger(v)
          ? resolveDevalueIndex(data, v, depth + 1)
          : v;
    }
    return out;
  }
  return raw;
}

function hydrateSvelteKitData(root: unknown): Record<string, unknown> {
  const nodes = (root as { nodes?: unknown[] })?.nodes;
  if (!Array.isArray(nodes)) {
    throw new Error("AnimeAV1: falta el array 'nodes'");
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i] as { type?: string; data?: unknown[] } | null;
    if (node && node.type === "data" && Array.isArray(node.data) && node.data.length > 0) {
      const resolved = resolveDevalueIndex(node.data, 0, 0);
      if (resolved && typeof resolved === "object" && !Array.isArray(resolved)) {
        return resolved as Record<string, unknown>;
      }
    }
  }
  throw new Error("AnimeAV1: sin datos hidratables");
}

async function fetchAnimeAv1Data(url: string): Promise<Record<string, unknown>> {
  const resp = await fetchTimeout(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Referer: `${ANIMEAV1_ORIGIN}/`,
      Accept: "application/json,text/plain,*/*",
    },
  });
  if (!resp.ok) {
    throw new Error(`AnimeAV1 respondió ${resp.status}`);
  }
  const root = await resp.json();
  return hydrateSvelteKitData(root);
}

function av1ParseStatus(val: unknown): string {
  if (val === 1) return "Ongoing";
  if (val === 0) return "Completed";
  if (val === 2) return "Upcoming";
  const lower = String(val ?? "").trim().toLowerCase();
  if (lower.includes("emision") || lower.includes("emisión") || lower === "ongoing") return "Ongoing";
  if (lower.includes("finalizado") || lower.includes("concluido") || lower === "completed") return "Completed";
  if (lower.includes("proximamente") || lower.includes("próximamente") || lower === "upcoming") return "Upcoming";
  return "Unknown";
}

function av1ParseType(name: unknown): string {
  const lower = String(name ?? "").trim().toLowerCase();
  if (lower.includes("tv") || lower === "serie") return "Tv";
  if (lower.includes("pelicula") || lower.includes("película") || lower.includes("movie")) return "Movie";
  if (lower === "ova") return "Ova";
  if (lower.includes("especial") || lower.includes("special")) return "Special";
  if (lower === "ona") return "Ona";
  return "Unknown";
}

function av1FormatAired(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length >= 16 && trimmed[4] === "-" && trimmed[7] === "-") {
    return `${trimmed.slice(8, 10)}/${trimmed.slice(5, 7)} ${trimmed.slice(11, 16)}`;
  }
  return trimmed;
}

function av1Cover(requestUrl: URL, id: string): string | null {
  const clean = id.trim();
  if (!clean) return null;
  return proxyCover(requestUrl, `${ANIMEAV1_CDN}/covers/${clean}.jpg`, "animeav1");
}

function av1ParseSummary(requestUrl: URL, entry: Record<string, unknown>) {
  const slug = typeof entry.slug === "string" ? entry.slug.trim() : "";
  if (!slug) return null;
  const id = entry.id != null && String(entry.id).trim() ? String(entry.id).trim() : slug;
  const title = typeof entry.title === "string" && entry.title.trim() ? entry.title.trim() : slug;
  const synopsis =
    typeof entry.synopsis === "string" && entry.synopsis.trim() ? entry.synopsis.trim() : null;
  const categoryName = (entry.category as { name?: unknown } | undefined)?.name;

  return {
    id,
    slug,
    title,
    synopsis,
    coverUrl: av1Cover(requestUrl, id),
    animeType: av1ParseType(categoryName),
    status: av1ParseStatus(entry.status),
    provider: "animeav1",
    providerLabel: "AnimeAV1",
    isFavorite: false,
  };
}

async function animeAv1Home(requestUrl: URL) {
  const data = await fetchAnimeAv1Data(`${ANIMEAV1_ORIGIN}/__data.json`);
  const recentEpisodes: Array<Record<string, unknown>> = [];
  const seenEp = new Set<string>();

  if (Array.isArray(data.latestEpisodes)) {
    for (const raw of data.latestEpisodes) {
      const ep = raw as Record<string, unknown>;
      const epNum = ep?.number != null ? String(ep.number).trim() : "";
      const media = ep?.media as Record<string, unknown> | undefined;
      const slug = typeof media?.slug === "string" ? media.slug.trim() : "";
      if (!epNum || !slug) continue;
      const key = `${slug}::${epNum}`;
      if (seenEp.has(key)) continue;
      seenEp.add(key);
      const animeId =
        media?.id != null && String(media.id).trim() ? String(media.id).trim() : slug;
      const animeTitle =
        typeof media?.title === "string" && media.title.trim() ? media.title.trim() : slug;
      recentEpisodes.push({
        animeId,
        slug,
        animeTitle,
        episodeNumber: epNum,
        airedLabel: av1FormatAired(ep.publishedAt ?? ep.createdAt),
        coverUrl: av1Cover(requestUrl, animeId),
        provider: "animeav1",
        providerLabel: "AnimeAV1",
        isFavorite: false,
      });
    }
  }

  const recommendations: Array<Record<string, unknown>> = [];
  const seenSlugs = new Set<string>();
  for (const key of ["featured", "latestMedia"]) {
    const arr = data[key];
    if (!Array.isArray(arr)) continue;
    for (const raw of arr) {
      const summary = av1ParseSummary(requestUrl, raw as Record<string, unknown>);
      if (summary && !seenSlugs.has(summary.slug)) {
        seenSlugs.add(summary.slug);
        recommendations.push(summary);
      }
    }
  }

  return {
    provider: "animeav1",
    providerLabel: "AnimeAV1",
    recentEpisodes,
    recommendations,
  };
}

async function animeAv1Search(requestUrl: URL, query: string, page: number) {
  const target = new URL(`${ANIMEAV1_ORIGIN}/catalogo/__data.json`);
  if (query.trim()) target.searchParams.set("search", query.trim());
  target.searchParams.set("page", String(Math.max(1, page)));

  const data = await fetchAnimeAv1Data(target.href);
  const results = Array.isArray(data.results) ? data.results : [];
  const items = results
    .map((r) => av1ParseSummary(requestUrl, r as Record<string, unknown>))
    .filter((v): v is NonNullable<typeof v> => v !== null);

  const pagination = (data.pagination ?? {}) as Record<string, unknown>;
  const currentPage = Number(pagination.currentPage) || Math.max(1, page);
  const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
  const totalRecords =
    pagination.totalRecords != null && Number.isFinite(Number(pagination.totalRecords))
      ? Number(pagination.totalRecords)
      : null;

  return {
    provider: "animeav1",
    items,
    currentPage,
    totalPages,
    totalRecords,
  };
}

async function animeAv1Details(requestUrl: URL, slug: string) {
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, "");
  if (!cleanSlug || cleanSlug.includes("..")) throw new Error("Slug inválido");
  const data = await fetchAnimeAv1Data(`${ANIMEAV1_ORIGIN}/media/${encodeURIComponent(cleanSlug)}/__data.json`);
  const media = (data.media ?? {}) as Record<string, unknown>;
  const id = media.id != null && String(media.id).trim() ? String(media.id).trim() : cleanSlug;
  const resolvedSlug =
    typeof media.slug === "string" && media.slug.trim() ? media.slug.trim() : cleanSlug;
  const title =
    typeof media.title === "string" && media.title.trim() ? media.title.trim() : resolvedSlug;
  const synopsis = typeof media.synopsis === "string" ? media.synopsis.trim() : "";
  const genres = Array.isArray(media.genres)
    ? media.genres
        .map((g) => (typeof (g as { name?: unknown })?.name === "string" ? String((g as { name: string }).name).trim() : ""))
        .filter(Boolean)
    : [];
  const episodes = Array.isArray(media.episodes)
    ? media.episodes
        .map((ep) => {
          const item = ep as Record<string, unknown>;
          const num = item?.number != null ? String(item.number).trim() : "";
          if (!num) return null;
          return {
            id: item.id != null ? String(item.id).trim() : null,
            number: num,
            title: null,
            thumbnailUrl: null,
            airedAt: null,
            isWatched: false,
            progressSeconds: 0,
            durationSeconds: 0,
          };
        })
        .filter((v): v is NonNullable<typeof v> => v !== null)
    : [];

  return {
    id,
    slug: resolvedSlug,
    title,
    synopsis,
    coverUrl: av1Cover(requestUrl, id),
    genres,
    status: av1ParseStatus(media.status),
    animeType: av1ParseType((media.category as { name?: unknown } | undefined)?.name),
    score: typeof media.score === "number" ? media.score : null,
    malId: typeof media.malId === "number" ? media.malId : null,
    episodesCount: Number(media.episodesCount) || episodes.length,
    provider: "animeav1",
    providerLabel: "AnimeAV1",
    isFavorite: false,
    watchedCount: 0,
    nextEpisodeNumber: episodes[0]?.number ?? null,
    episodes,
  };
}

interface RawMirror {
  serverName: string;
  embedUrl: string;
  variant: "SUB" | "DUB";
  referer: string;
  size: string | null;
}

function av1MirrorPriority(server: string): number {
  const lower = server.trim().toLowerCase();
  if (lower === "hls") return 0;
  if (lower === "mp4upload") return 1;
  return 2;
}

async function animeAv1Mirrors(slug: string, ep: string): Promise<RawMirror[]> {
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, "");
  const cleanEp = ep.trim().replace(/^\/+|\/+$/g, "");
  const pageUrl = `${ANIMEAV1_ORIGIN}/media/${encodeURIComponent(cleanSlug)}/${encodeURIComponent(cleanEp)}`;
  const data = await fetchAnimeAv1Data(`${pageUrl}/__data.json`);
  const embeds = (data.embeds ?? {}) as Record<string, unknown>;

  const mirrors: RawMirror[] = [];
  for (const variant of ["SUB", "DUB"] as const) {
    const list = embeds[variant];
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const item = raw as Record<string, unknown>;
      const serverName = typeof item.server === "string" ? item.server.trim() : "";
      const embedUrl = typeof item.url === "string" ? item.url.trim() : "";
      if (!serverName || !embedUrl || embedUrl.toLowerCase().includes("embed-undef")) continue;
      mirrors.push({
        serverName,
        embedUrl,
        variant,
        referer: `${pageUrl}/`,
        size: null,
      });
    }
  }
  mirrors.sort((a, b) => av1MirrorPriority(a.serverName) - av1MirrorPriority(b.serverName));
  return mirrors;
}

// ============================================================================
// JKAnime Provider
// ============================================================================

function jkSlugFromUrl(rawUrl: string): string | null {
  const path = rawUrl.split(/[?#]/)[0];
  const parts = path.split("/").filter((s) => s.trim().length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

function jkSlugAndEpFromUrl(rawUrl: string): [string, string] | null {
  const path = rawUrl.split(/[?#]/)[0];
  const segs = path.split("/").map((s) => s.trim()).filter(Boolean);
  if (segs.length < 2) return null;
  const last = segs[segs.length - 1];
  if (!/^\d/.test(last)) return null;
  const slug = segs[segs.length - 2];
  return slug ? [slug, last] : null;
}

function jkParseStatus(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("emision") || lower.includes("emisión")) return "Ongoing";
  if (lower.includes("concluido") || lower.includes("finalizado")) return "Completed";
  if (lower.includes("estreno") || lower.includes("proximamente") || lower.includes("próximamente")) return "Upcoming";
  return "Unknown";
}

function jkParseType(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower.includes("serie") || lower === "tv") return "Tv";
  if (lower.includes("pelicula") || lower.includes("película") || lower.includes("movie")) return "Movie";
  if (lower === "ova") return "Ova";
  if (lower.includes("especial") || lower.includes("special")) return "Special";
  if (lower === "ona") return "Ona";
  return "Unknown";
}

function jkEncodeSearch(query: string): string {
  return encodeURIComponent(query.trim().split(/\s+/).join("_"));
}

async function fetchJkHtml(url: string): Promise<{ html: string; cookies: string }> {
  const resp = await fetchTimeout(url, {
    headers: {
      "User-Agent": BROWSER_UA,
      Referer: `${JKANIME_ORIGIN}/`,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
    },
  });
  if (!resp.ok) throw new Error(`JKAnime respondió ${resp.status}`);
  const getSetCookie = (resp.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const rawCookies = typeof getSetCookie === "function" ? getSetCookie.call(resp.headers) : [];
  const fallbackCookie = resp.headers.get("set-cookie");
  const cookieList = rawCookies.length > 0 ? rawCookies : fallbackCookie ? [fallbackCookie] : [];
  const cookies = cookieList.map((c) => c.split(";")[0].trim()).filter(Boolean).join("; ");
  return { html: await resp.text(), cookies };
}

async function jkAnimeHome(requestUrl: URL) {
  const { html } = await fetchJkHtml(`${JKANIME_ORIGIN}/`);
  const recentEpisodes: Array<Record<string, unknown>> = [];
  const seenEp = new Set<string>();

  // Parse recent episode cards inside #animes or general .dir1 .card
  const cardMatches = html.matchAll(/<div[^>]+class="[^"]*\bcard\b[^"]*"[^>]*>[\s\S]*?<\/a>\s*<\/div>/gi);
  for (const m of cardMatches) {
    const block = m[0];
    if (block.includes("mayor-edad") || block.includes("hentaijk")) continue;
    const hrefMatch = block.match(/<a[^>]+href=["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    const href = hrefMatch[1];
    const pair = jkSlugAndEpFromUrl(href);
    const epBadge = block.match(/class="[^"]*badge-primary[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const epFromBadge = epBadge ? plainText(epBadge).replace(/^Ep\.?\s*/i, "").trim() : "";
    const slug = pair ? pair[0] : jkSlugFromUrl(href) ?? "";
    const epNum = pair ? pair[1] : /^\d/.test(epFromBadge) ? epFromBadge : "";
    if (!slug || !epNum) continue;
    const key = `${slug}::${epNum}`;
    if (seenEp.has(key)) continue;
    seenEp.add(key);

    const rawTitle = plainText(block.match(/class="[^"]*card-title[^"]*"[^>]*>([\s\S]*?)<\//i)?.[1] ?? slug);
    const suffix = ` - ${epNum}`;
    const animeTitle = rawTitle.endsWith(suffix) ? rawTitle.slice(0, -suffix.length).trim() : rawTitle;
    const timeRaw = block.match(/class="[^"]*badge-secondary[^"]*"[^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const airedLabel = timeRaw ? plainText(timeRaw) : null;
    const imgMatch = block.match(/<img[^>]+(?:data-animepic|src)=["']([^"']+)["']/i);
    const coverUrl = proxyCover(requestUrl, imgMatch?.[1], "jkanime");

    recentEpisodes.push({
      animeId: slug,
      slug,
      animeTitle: animeTitle || slug,
      episodeNumber: epNum,
      airedLabel: airedLabel || null,
      coverUrl,
      provider: "jkanime",
      providerLabel: "JKAnime",
      isFavorite: false,
    });
  }

  const recommendations: Array<Record<string, unknown>> = [];
  const seenSlugs = new Set<string>();
  const heroMatches = html.matchAll(/<div[^>]+class="[^"]*hero__items[^"]*"[^>]+data-setbg=["']([^"']+)["'][\s\S]*?<h2>([\s\S]*?)<\/h2>[\s\S]*?<a[^>]+class="[^"]*slider-show[^"]*"[^>]+href=["']([^"']+)["']/gi);
  for (const h of heroMatches) {
    const [, bg, titleHtml, href] = h;
    if (href.includes("hentaijk")) continue;
    const slug = jkSlugFromUrl(href);
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    recommendations.push({
      id: slug,
      slug,
      title: plainText(titleHtml) || slug,
      synopsis: null,
      coverUrl: proxyCover(requestUrl, bg, "jkanime"),
      animeType: "Tv",
      status: "Ongoing",
      provider: "jkanime",
      providerLabel: "JKAnime",
      isFavorite: false,
    });
  }

  return {
    provider: "jkanime",
    providerLabel: "JKAnime",
    recentEpisodes: recentEpisodes.slice(0, 32),
    recommendations,
  };
}

async function jkAnimeSearch(requestUrl: URL, query: string, page: number) {
  const trimmed = query.trim();
  if (!trimmed) {
    const home = await jkAnimeHome(requestUrl);
    return {
      provider: "jkanime",
      items: home.recommendations,
      currentPage: 1,
      totalPages: 1,
      totalRecords: home.recommendations.length,
    };
  }
  const safePage = Math.max(1, page);
  const seg = jkEncodeSearch(trimmed);
  const target =
    safePage <= 1
      ? `${JKANIME_ORIGIN}/buscar/${seg}/`
      : `${JKANIME_ORIGIN}/buscar/${seg}/${safePage}/`;
  const { html } = await fetchJkHtml(target);

  const items: Array<Record<string, unknown>> = [];
  const dirBlocks = html.split(/class="[^"]*anime__item\b/i).slice(1);
  for (const blk of dirBlocks) {
    const linkMatch = blk.match(/<h5>\s*<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>\s*<\/h5>/i);
    if (!linkMatch) continue;
    const href = linkMatch[1];
    const title = plainText(linkMatch[2]);
    const slug = jkSlugFromUrl(href);
    if (!slug) continue;
    const dataG = blk.match(/data-g=["']([^"']+)["']/i)?.[1];
    const id = (dataG ? decodeBase64Utf8(dataG)?.trim() : null) || slug;
    const coverRaw =
      blk.match(/data-setbg=["']([^"']+)["']/i)?.[1] ??
      blk.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1];
    const liTexts = Array.from(blk.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)).map((m) => plainText(m[1]));
    let status = "Unknown";
    let animeType = "Unknown";
    for (const t of liTexts) {
      const s = jkParseStatus(t);
      if (s !== "Unknown") status = s;
      const ty = jkParseType(t);
      if (ty !== "Unknown") animeType = ty;
    }

    items.push({
      id,
      slug,
      title: title || slug,
      synopsis: null,
      coverUrl: proxyCover(requestUrl, coverRaw, "jkanime"),
      animeType,
      status,
      provider: "jkanime",
      providerLabel: "JKAnime",
      isFavorite: false,
    });
  }

  const hasNext = html.includes(`/${safePage + 1}/`) || /class="[^"]*nav-next/i.test(html);
  return {
    provider: "jkanime",
    items,
    currentPage: safePage,
    totalPages: hasNext ? safePage + 1 : safePage,
    totalRecords: null,
  };
}

async function jkAnimeDetails(requestUrl: URL, slug: string) {
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, "");
  if (!cleanSlug || cleanSlug.includes("..")) throw new Error("Slug inválido");
  const pageUrl = `${JKANIME_ORIGIN}/${encodeURIComponent(cleanSlug)}/`;
  const { html, cookies } = await fetchJkHtml(pageUrl);

  const titleMatch = html.match(/<div[^>]+class="[^"]*anime_info[^"]*"[\s\S]*?<h3>([\s\S]*?)<\/h3>/i);
  const title = titleMatch ? plainText(titleMatch[1]) : cleanSlug;
  const synopsisMatch = html.match(/<p[^>]+class="[^"]*scroll[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
  const synopsis = synopsisMatch ? plainText(synopsisMatch[1]) : "";
  const coverRaw = html.match(/<div[^>]+class="[^"]*anime_pic[^"]*"[\s\S]*?<img[^>]+src=["']([^"']+)["']/i)?.[1];
  const id = html.match(/id="guardar-anime"[^>]+data-anime=["']([^"']+)["']/i)?.[1]?.trim() || cleanSlug;
  const csrf = html.match(/<meta[^>]+name=["']csrf-token["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim() || "";

  const genres: string[] = [];
  let animeType = "Unknown";
  let status = "Unknown";
  let score: number | null = null;
  let episodesCount: number | null = null;

  const dataBlock = html.match(/<div[^>]+class="[^"]*anime_data[^"]*"[\s\S]*?<\/ul>/i)?.[0] ?? "";
  for (const liMatch of dataBlock.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const liHtml = liMatch[1];
    const label = plainText(liHtml.match(/<span[^>]*>([\s\S]*?)<\/span>/i)?.[1] ?? "").toLowerCase();
    const full = plainText(liHtml);
    const val = full.includes(":") ? full.split(":").slice(1).join(":").trim() : "";
    if (label.startsWith("tipo")) animeType = jkParseType(val);
    else if (label.startsWith("generos") || label.startsWith("géneros")) {
      for (const aMatch of liHtml.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)) {
        const g = plainText(aMatch[1]);
        if (g && !genres.includes(g)) genres.push(g);
      }
    } else if (label.startsWith("estado")) status = jkParseStatus(val);
    else if (label.startsWith("puntuaci")) {
      const n = Number.parseFloat(val);
      if (Number.isFinite(n)) score = n;
    } else if (label.startsWith("episodios")) {
      const n = Number.parseInt(val, 10);
      if (n > 0) episodesCount = n;
    }
  }

  if (!episodesCount) {
    const uepHref = html.match(/id=["']uep["'][^>]+href=["']([^"']+)["']/i)?.[1];
    const lastSeg = uepHref ? jkSlugFromUrl(uepHref) : null;
    const n = lastSeg ? Number.parseInt(lastSeg, 10) : 0;
    if (n > 0) episodesCount = n;
  }

  // Fetch episode pages via AJAX if CSRF & numeric ID exist
  const episodes: Array<Record<string, unknown>> = [];
  if (csrf && /^\d+$/.test(id)) {
    let epPage = 1;
    let lastPage = 1;
    while (epPage <= lastPage && epPage <= 10) {
      try {
        const resp = await fetchTimeout(`${JKANIME_ORIGIN}/ajax/episodes/${id}/${epPage}`, {
          method: "POST",
          headers: {
            "User-Agent": BROWSER_UA,
            Referer: pageUrl,
            "X-Requested-With": "XMLHttpRequest",
            "Content-Type": "application/x-www-form-urlencoded",
            ...(cookies ? { Cookie: cookies } : {}),
          },
          body: `_token=${encodeURIComponent(csrf)}`,
        });
        if (!resp.ok) break;
        const payload = (await resp.json()) as {
          last_page?: number;
          data?: Array<{ id?: unknown; number?: unknown; title?: string; image?: string; timestamp?: string }>;
        };
        lastPage = Math.max(1, Number(payload.last_page) || 1);
        for (const item of payload.data ?? []) {
          const num = item.number != null ? String(item.number).trim() : "";
          if (!num) continue;
          const img = typeof item.image === "string" ? item.image.trim() : "";
          const rawThumb =
            img.length > 5
              ? img.startsWith("http")
                ? img
                : `${JKANIME_THUMB_CDN}${img}`
              : null;
          episodes.push({
            id: item.id != null ? String(item.id).trim() : null,
            number: num,
            title: item.title?.trim() || null,
            thumbnailUrl: proxyCover(requestUrl, rawThumb, "jkanime"),
            airedAt: item.timestamp?.trim() || null,
            isWatched: false,
            progressSeconds: 0,
            durationSeconds: 0,
          });
        }
        epPage += 1;
      } catch {
        break;
      }
    }
  }

  if (episodes.length === 0 && episodesCount && episodesCount > 0) {
    const cap = Math.min(episodesCount, 500);
    for (let i = 1; i <= cap; i++) {
      episodes.push({
        id: null,
        number: String(i),
        title: null,
        thumbnailUrl: null,
        airedAt: null,
        isWatched: false,
        progressSeconds: 0,
        durationSeconds: 0,
      });
    }
  }

  return {
    id,
    slug: cleanSlug,
    title: title || cleanSlug,
    synopsis,
    coverUrl: proxyCover(requestUrl, coverRaw, "jkanime"),
    genres,
    status,
    animeType,
    score,
    malId: null,
    episodesCount: episodesCount ?? episodes.length,
    provider: "jkanime",
    providerLabel: "JKAnime",
    isFavorite: false,
    watchedCount: 0,
    nextEpisodeNumber: episodes[0]?.number ?? null,
    episodes,
  };
}

function jkMirrorPriority(m: RawMirror): number {
  const url = m.embedUrl.toLowerCase();
  const name = m.serverName.toLowerCase();
  if (url.includes("/jkplayer/umv") || name === "magi") return 0;
  if (url.includes("/jkplayer/um") || name === "desu") return 1;
  if (name === "mp4upload" || url.includes("mp4upload.com")) return 2;
  if (url.includes("/jkplayer/jk") || name === "desuka") return 3;
  return 4;
}

function jkInferName(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("/jkplayer/umv")) return "Magi";
  if (lower.includes("/jkplayer/um")) return "Desu";
  if (lower.includes("/jkplayer/jk")) return "Desuka";
  return "JKPlayer";
}

function jkResolveUrl(raw: string): string {
  const t = raw.trim();
  if (t.startsWith("http://") || t.startsWith("https://")) return t;
  if (t.startsWith("/")) return `${JKANIME_ORIGIN}${t}`;
  return `${JKANIME_ORIGIN}/${t}`;
}

async function jkAnimeMirrors(slug: string, ep: string): Promise<RawMirror[]> {
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, "");
  const cleanEp = ep.trim().replace(/^\/+|\/+$/g, "");
  const pageUrl = `${JKANIME_ORIGIN}/${encodeURIComponent(cleanSlug)}/${encodeURIComponent(cleanEp)}/`;
  const { html } = await fetchJkHtml(pageUrl);

  const buttonMap = new Map<string, { label: string; variant: "SUB" | "DUB" }>();
  for (const m of html.matchAll(/<a([^>]+data-id=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi)) {
    const [, attrs, dataId, inner] = m;
    const variant: "SUB" | "DUB" = attrs.includes("lg_2") ? "DUB" : "SUB";
    buttonMap.set(dataId.trim(), { label: plainText(inner), variant });
  }

  const mirrors: RawMirror[] = [];
  const seen = new Set<string>();

  for (const m of html.matchAll(/video\[(\d+)\]\s*=\s*['"]\s*<iframe[^>]+src=['"]([^'"]+)['"]/gi)) {
    const idx = m[1];
    const embedUrl = jkResolveUrl(m[2]);
    if (seen.has(embedUrl)) continue;
    seen.add(embedUrl);
    const btn = buttonMap.get(idx);
    mirrors.push({
      serverName: btn?.label || jkInferName(embedUrl),
      embedUrl,
      variant: btn?.variant ?? "SUB",
      referer: pageUrl,
      size: null,
    });
  }

  const varServersIdx = html.indexOf("var servers");
  if (varServersIdx >= 0) {
    const slice = html.slice(varServersIdx, varServersIdx + 24000);
    const arrMatch = slice.match(/\[[\s\S]*?\]/);
    if (arrMatch) {
      try {
        const parsed = JSON.parse(arrMatch[0]) as Array<{
          remote?: string;
          server?: string;
          lang?: number;
          size?: string;
        }>;
        for (const item of parsed) {
          const decoded = item.remote ? decodeBase64Utf8(item.remote)?.trim() : null;
          if (!decoded || !(decoded.startsWith("http://") || decoded.startsWith("https://"))) continue;
          if (seen.has(decoded)) continue;
          seen.add(decoded);
          mirrors.push({
            serverName: item.server?.trim() || jkInferName(decoded),
            embedUrl: decoded,
            variant: item.lang === 2 ? "DUB" : "SUB",
            referer: pageUrl,
            size: item.size?.trim() || null,
          });
        }
      } catch {
        // Ignore malformed servers JSON
      }
    }
  }

  mirrors.sort((a, b) => jkMirrorPriority(a) - jkMirrorPriority(b));
  return mirrors;
}

// ============================================================================
// Video Extractors & HLS/MP4 Proxy
// ============================================================================

async function resolveAnimeMirror(
  requestUrl: URL,
  embedUrl: string,
  referer: string,
  serverHint: string,
) {
  if (!isPublicHttpUrl(embedUrl)) {
    throw new Error("URL de servidor inválida o bloqueada");
  }
  const lower = embedUrl.toLowerCase();

  // 1. ZillaHLS
  const zillaParsed = new URL(embedUrl);
  const segs = zillaParsed.pathname.split("/").filter(Boolean);
  const playIdx = segs.indexOf("play");
  const zillaHash = playIdx >= 0 ? segs[playIdx + 1] : undefined;
  const isZilla =
    lower.includes("zilla-networks.com/play/") ||
    (serverHint.toLowerCase() === "hls" && !!zillaHash && /^[0-9a-f]{32}$/i.test(zillaHash));

  if (isZilla && zillaHash) {
    const m3u8Url = `${zillaParsed.origin}/m3u8/${zillaHash}`;
    const zillaRef = `${zillaParsed.origin}/`;
    const resp = await fetchTimeout(m3u8Url, {
      headers: { Referer: zillaRef, "User-Agent": BROWSER_UA },
    });
    if (!resp.ok) throw new Error(`ZillaHLS respondió ${resp.status}`);
    const text = await resp.text();
    if (!text.includes("#EXTM3U")) throw new Error("Respuesta ZillaHLS no es M3U8");

    // Probe the first init/media segment to catch 403 anti-bot blocks early and allow mirror fallback
    const mapMatch = text.match(/#EXT-X-MAP:[^\n]*URI="([^"]+)"/i);
    const firstLine = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith("#"));
    const probeTarget = mapMatch?.[1] ?? firstLine;
    if (probeTarget) {
      const absProbe = new URL(probeTarget, resp.url || m3u8Url).href;
      const probeResp = await fetchTimeout(absProbe, {
        headers: { Referer: zillaRef, "User-Agent": BROWSER_UA, Range: "bytes=0-511" },
      });
      if (!probeResp.ok && probeResp.status !== 206) {
        throw new Error(`ZillaHLS bloqueó el segmento (${probeResp.status})`);
      }
    }

    return {
      kind: "Hls" as const,
      streamUrl: proxyVideoUrl(requestUrl, m3u8Url, zillaRef),
      directUrl: m3u8Url,
      referer: zillaRef,
      serverName: "HLS (Zilla)",
      quality: "HD",
    };
  }

  // 2. JKPlayer (Magi / Desu / Desuka)
  if (
    lower.includes("/jkplayer/umv") ||
    lower.includes("/jkplayer/um") ||
    lower.includes("/jkplayer/jk")
  ) {
    const resp = await fetchTimeout(embedUrl, {
      headers: { Referer: referer || `${JKANIME_ORIGIN}/`, "User-Agent": BROWSER_UA },
    });
    if (!resp.ok) throw new Error(`JKPlayer respondió ${resp.status}`);
    const html = await resp.text();

    let foundUrl: string | null = null;
    let kind: "Hls" | "Mp4" = "Hls";

    const srcM3u8 = html.match(/<source[^>]+src=['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i)?.[1];
    const loadSrc = html.match(/hls\.loadSource\(\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i)?.[1];
    if (srcM3u8) {
      foundUrl = srcM3u8;
      kind = "Hls";
    } else if (loadSrc) {
      foundUrl = loadSrc;
      kind = "Hls";
    } else {
      for (const m of html.matchAll(/atob\(\s*['"]([A-Za-z0-9+/=]+)['"]\s*\)/g)) {
        const decoded = decodeBase64Utf8(m[1])?.trim();
        if (decoded && /^https?:\/\//i.test(decoded) && (decoded.includes(".m3u8") || decoded.includes(".mp4"))) {
          foundUrl = decoded;
          kind = decoded.toLowerCase().includes(".mp4") && !decoded.toLowerCase().includes(".m3u8") ? "Mp4" : "Hls";
          break;
        }
      }
      if (!foundUrl) {
        const srcMp4 = html.match(/<source[^>]+src=['"](https?:\/\/[^'"]+\.mp4[^'"]*)['"]/i)?.[1];
        const fileProp = html.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.(?:m3u8|mp4)[^'"]*)['"]/i)?.[1];
        if (srcMp4) {
          foundUrl = srcMp4;
          kind = "Mp4";
        } else if (fileProp) {
          foundUrl = fileProp;
          kind = fileProp.toLowerCase().includes(".mp4") && !fileProp.toLowerCase().includes(".m3u8") ? "Mp4" : "Hls";
        }
      }
    }

    if (!foundUrl || !isPublicHttpUrl(foundUrl)) {
      throw new Error("No se encontró el stream dentro de JKPlayer");
    }
    const nextRef = `${new URL(embedUrl).origin}/`;
    return {
      kind,
      streamUrl: proxyVideoUrl(requestUrl, foundUrl, nextRef),
      directUrl: foundUrl,
      referer: nextRef,
      serverName: serverHint || "JKPlayer",
      quality: null,
    };
  }

  // 3. MP4Upload
  if (lower.includes("mp4upload.com/embed-") || (serverHint.toLowerCase() === "mp4upload" && lower.includes("embed-"))) {
    const resp = await fetchTimeout(embedUrl, {
      headers: { Referer: referer || `${ANIMEAV1_ORIGIN}/`, "User-Agent": BROWSER_UA },
    });
    if (!resp.ok) throw new Error(`MP4Upload respondió ${resp.status}`);
    const html = await resp.text();
    const mp4Url =
      html.match(/player\.src\(\s*\{[\s\S]*?src\s*:\s*["'](https?:\/\/[^"']+\.mp4(?:\?[^"']*)?)["']/i)?.[1] ??
      html.match(/src\s*:\s*["'](https?:\/\/[^"']+\.mp4(?:\?[^"']*)?)["']/i)?.[1];
    if (!mp4Url || !isPublicHttpUrl(mp4Url)) {
      throw new Error("No se encontró el MP4 en MP4Upload");
    }
    const nextRef = `${new URL(embedUrl).origin}/`;
    return {
      kind: "Mp4" as const,
      streamUrl: proxyVideoUrl(requestUrl, mp4Url, nextRef),
      directUrl: mp4Url,
      referer: nextRef,
      serverName: "MP4Upload",
      quality: null,
    };
  }

  throw new Error(`Servidor no soportado en web (${serverHint || "embed"})`);
}

function rewriteHlsPlaylist(text: string, baseUrl: string, requestUrl: URL, referer: string): string {
  return text
    .split(/\r?\n/)
    .map((rawLine) => {
      const line = rawLine.trim();
      if (!line) return rawLine;
      if (line.startsWith("#")) {
        return rawLine.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
          try {
            const abs = new URL(uri, baseUrl).href;
            return `URI="${proxyVideoUrl(requestUrl, abs, referer)}"`;
          } catch {
            return `URI="${uri}"`;
          }
        });
      }
      try {
        const abs = new URL(line, baseUrl).href;
        return proxyVideoUrl(requestUrl, abs, referer);
      } catch {
        return rawLine;
      }
    })
    .join("\n");
}

async function proxyAnimeMedia(request: Request, requestUrl: URL): Promise<Response> {
  const targetUrl = requestUrl.searchParams.get("u")?.trim() ?? "";
  const referer = requestUrl.searchParams.get("r")?.trim() ?? "";
  if (!isPublicHttpUrl(targetUrl)) {
    return animeJson({ error: "URL de medio inválida o bloqueada" }, 403);
  }
  if (referer && !isPublicHttpUrl(referer)) {
    return animeJson({ error: "Referer inválido" }, 400);
  }

  const reqHeaders = new Headers({
    "User-Agent": BROWSER_UA,
    "Accept-Encoding": "identity",
  });
  if (referer) reqHeaders.set("Referer", referer);
  const range = request.headers.get("Range");
  if (range) reqHeaders.set("Range", range);
  const ifRange = request.headers.get("If-Range");
  if (ifRange) reqHeaders.set("If-Range", ifRange);

  const upstream = await fetchTimeout(
    targetUrl,
    { method: request.method === "HEAD" ? "HEAD" : "GET", headers: reqHeaders },
    20000,
  );

  if (!upstream.ok && upstream.status !== 206 && upstream.status !== 416) {
    return new Response(null, { status: upstream.status, headers: ANIME_CORS_HEADERS });
  }

  const ct = (upstream.headers.get("content-type") ?? "").toLowerCase();
  const targetLower = targetUrl.toLowerCase();
  const isMaybeM3u8 =
    ct.includes("mpegurl") || targetLower.includes(".m3u8") || targetLower.includes("/m3u8/");

  if (isMaybeM3u8 && request.method !== "HEAD") {
    const text = await upstream.text();
    if (text.trimStart().startsWith("#EXTM3U")) {
      const rewritten = rewriteHlsPlaylist(text, upstream.url || targetUrl, requestUrl, referer);
      return new Response(rewritten, {
        status: 200,
        headers: {
          ...ANIME_CORS_HEADERS,
          "Content-Type": "application/vnd.apple.mpegurl",
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response(text, { status: upstream.status, headers: ANIME_CORS_HEADERS });
  }

  const outHeaders = new Headers(ANIME_CORS_HEADERS);
  for (const h of ["content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const val = upstream.headers.get(h);
    if (val) outHeaders.set(h, val);
  }
  const finalPath = (upstream.url || targetUrl).split(/[?#]/)[0].toLowerCase();
  const outType =
    finalPath.endsWith(".mp4") || finalPath.endsWith(".html")
      ? "video/mp4"
      : ct.startsWith("video/") || ct.startsWith("audio/") || ct.startsWith("text/vtt")
        ? ct
        : isMaybeM3u8
          ? "application/vnd.apple.mpegurl"
          : "application/octet-stream";
  outHeaders.set("Content-Type", outType);

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}

// ============================================================================
// Worker Route Dispatcher
// ============================================================================

export async function handleAnimeWorkerRoute(
  request: Request,
  url: URL,
  v1Route: string,
  withEdgeCache: (req: Request, handler: () => Promise<Response>) => Promise<Response>,
): Promise<Response | null> {
  if (!v1Route.startsWith("/v1/anime/")) return null;

  const provider = (url.searchParams.get("provider") ?? "animeav1").trim().toLowerCase();

  if (v1Route === "/v1/anime/home") {
    return withEdgeCache(request, async () => {
      const data = provider === "jkanime" ? await jkAnimeHome(url) : await animeAv1Home(url);
      return animeJson(data, 200, 120);
    });
  }

  if (v1Route === "/v1/anime/search") {
    const query = url.searchParams.get("q") ?? "";
    const page = Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1);
    return withEdgeCache(request, async () => {
      const data =
        provider === "jkanime"
          ? await jkAnimeSearch(url, query, page)
          : await animeAv1Search(url, query, page);
      return animeJson(data, 200, 120);
    });
  }

  if (v1Route === "/v1/anime/details") {
    const slug = (url.searchParams.get("slug") ?? "").trim();
    if (!slug) return animeJson({ error: "Falta slug" }, 400);
    return withEdgeCache(request, async () => {
      const data =
        provider === "jkanime" ? await jkAnimeDetails(url, slug) : await animeAv1Details(url, slug);
      return animeJson(data, 200, 120);
    });
  }

  if (v1Route === "/v1/anime/mirrors") {
    const slug = (url.searchParams.get("slug") ?? "").trim();
    const ep = (url.searchParams.get("ep") ?? "").trim();
    if (!slug || !ep) return animeJson({ error: "Falta slug o episodio" }, 400);
    return withEdgeCache(request, async () => {
      const mirrors =
        provider === "jkanime" ? await jkAnimeMirrors(slug, ep) : await animeAv1Mirrors(slug, ep);
      return animeJson({ mirrors }, 200, 60);
    });
  }

  if (v1Route === "/v1/anime/resolve") {
    const embedUrl = url.searchParams.get("embed") ?? "";
    const referer = url.searchParams.get("referer") ?? "";
    const serverHint = url.searchParams.get("server") ?? "";
    if (!embedUrl) return animeJson({ error: "Falta parámetro embed" }, 400);
    const resolved = await resolveAnimeMirror(url, embedUrl, referer, serverHint);
    return animeJson(resolved, 200, 0);
  }

  if (v1Route === "/v1/anime/proxy") {
    return proxyAnimeMedia(request, url);
  }

  return animeJson({ error: "Ruta de anime no encontrada" }, 404);
}
