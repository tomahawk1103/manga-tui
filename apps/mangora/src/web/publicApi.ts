/// <reference types="vite/client" />

export const VERCEL_MIRROR_API = "https://mangora-api.vercel.app/";
export const CLOUDFLARE_WORKER_API = "https://mangora-public-api.tomahawk1103.workers.dev/";

export const DEFAULT_PUBLIC_API_BASES: readonly string[] = [
  VERCEL_MIRROR_API,
  CLOUDFLARE_WORKER_API,
];

export const API_OVERRIDE_STORAGE_KEY = "mangora.web.apiOverride.v1";
export const API_COOLDOWN_STORAGE_KEY = "mangora.web.apiCooldown.v1";
export const API_COOLDOWN_MS = 5 * 60 * 1000;

const cooldownMap = new Map<string, number>();
let cooldownLoaded = false;
let activeApiBase: string | null = null;
let queryOverrideChecked = false;

function baseHref(): string {
  return typeof document !== "undefined" ? document.baseURI : "https://localhost/";
}

export function normalizeApiBase(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("./")) {
    return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
      return null;
    }
    const path = parsed.pathname.endsWith("/") ? parsed.pathname : `${parsed.pathname}/`;
    return `${parsed.origin}${path}`;
  } catch {
    return null;
  }
}

function readStorage(storage: Storage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage | undefined, key: string, value: string | null): void {
  if (!storage) return;
  try {
    if (value === null) {
      storage.removeItem(key);
    } else {
      storage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

function resolveUserApiOverride(): string | null {
  if (typeof window === "undefined") return null;
  const local = window.localStorage;
  if (!queryOverrideChecked) {
    queryOverrideChecked = true;
    try {
      const param = new URLSearchParams(window.location.search).get("api");
      if (param !== null) {
        const clean = param.trim().toLowerCase();
        if (clean === "reset" || clean === "clear") {
          writeStorage(local, API_OVERRIDE_STORAGE_KEY, null);
          return null;
        }
        const normalized = normalizeApiBase(param);
        if (normalized) {
          writeStorage(local, API_OVERRIDE_STORAGE_KEY, normalized);
          return normalized;
        }
      }
    } catch {
      // Ignore malformed location search
    }
  }
  const saved = readStorage(local, API_OVERRIDE_STORAGE_KEY);
  return saved ? normalizeApiBase(saved) : null;
}

export function getConfiguredApiBases(): string[] {
  if (import.meta.env.MODE === "mangaoni") {
    return ["./api/mangaoni/"];
  }

  const out: string[] = [];
  const pushUnique = (raw: string | null | undefined) => {
    if (!raw) return;
    const norm = normalizeApiBase(raw);
    if (norm && !out.includes(norm)) {
      out.push(norm);
    }
  };

  pushUnique(resolveUserApiOverride());
  pushUnique(import.meta.env.VITE_MANGORA_API_URL || import.meta.env.VITE_MANGAONI_API_URL);

  const rawFallbacks = import.meta.env.VITE_MANGORA_FALLBACK_API_URLS;
  if (typeof rawFallbacks === "string" && rawFallbacks.trim()) {
    for (const part of rawFallbacks.split(",")) {
      pushUnique(part);
    }
  }

  for (const def of DEFAULT_PUBLIC_API_BASES) {
    pushUnique(def);
  }

  return out.length > 0 ? out : [CLOUDFLARE_WORKER_API];
}

function ensureCooldownLoaded(): void {
  if (cooldownLoaded) return;
  cooldownLoaded = true;
  if (typeof window === "undefined") return;
  const raw = readStorage(window.sessionStorage, API_COOLDOWN_STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const now = Date.now();
    if (parsed && typeof parsed === "object") {
      for (const [key, val] of Object.entries(parsed)) {
        if (typeof val === "number" && val > now) {
          cooldownMap.set(key, val);
        }
      }
    }
  } catch {
    // Ignore corrupt session cache
  }
}

function persistCooldowns(): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const obj: Record<string, number> = {};
  for (const [k, exp] of cooldownMap.entries()) {
    if (exp > now) {
      obj[k] = exp;
    } else {
      cooldownMap.delete(k);
    }
  }
  writeStorage(
    window.sessionStorage,
    API_COOLDOWN_STORAGE_KEY,
    Object.keys(obj).length > 0 ? JSON.stringify(obj) : null,
  );
}

export function isApiBaseCooledDown(base: string): boolean {
  ensureCooldownLoaded();
  const exp = cooldownMap.get(base);
  if (exp === undefined) return false;
  if (exp <= Date.now()) {
    cooldownMap.delete(base);
    persistCooldowns();
    return false;
  }
  return true;
}

export function markApiBaseUnhealthy(base: string): void {
  ensureCooldownLoaded();
  cooldownMap.set(base, Date.now() + API_COOLDOWN_MS);
  if (activeApiBase === base) {
    activeApiBase = null;
  }
  persistCooldowns();
}

export function markApiBaseHealthy(base: string): void {
  ensureCooldownLoaded();
  const had = cooldownMap.delete(base);
  activeApiBase = base;
  if (had) {
    persistCooldowns();
  }
}

export function getOrderedApiCandidates(): string[] {
  const configured = getConfiguredApiBases();
  const healthy: string[] = [];
  const cooled: string[] = [];

  for (const base of configured) {
    if (isApiBaseCooledDown(base)) {
      cooled.push(base);
    } else {
      healthy.push(base);
    }
  }

  if (activeApiBase && healthy.includes(activeApiBase)) {
    return [activeApiBase, ...healthy.filter((b) => b !== activeApiBase), ...cooled];
  }
  return [...healthy, ...cooled];
}

export function getActiveApiBase(): string {
  const candidates = getOrderedApiCandidates();
  return candidates[0] ?? CLOUDFLARE_WORKER_API;
}

export function buildPublicApiUrl(
  endpoint: string,
  params?: Record<string, string | number | null | undefined>,
  baseOverride?: string,
): URL {
  const base = baseOverride ?? getActiveApiBase();
  const resolvedBase = new URL(base.replace(/\/?$/, "/"), baseHref());
  const url = new URL(endpoint.replace(/^\/+/, ""), resolvedBase);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== null && value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url;
}

export function rewriteProxyUrlForActiveApi(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed, baseHref());
  } catch {
    return trimmed;
  }

  const marker = parsed.pathname.indexOf("/v1/");
  if (marker < 0) return trimmed;
  const routeSuffix = parsed.pathname.slice(marker);
  if (!routeSuffix.startsWith("/v1/image") && !routeSuffix.startsWith("/v1/anime/proxy/")) {
    return trimmed;
  }

  const active = getActiveApiBase();
  const activeResolved = new URL(active.replace(/\/?$/, "/"), baseHref());
  const configured = getConfiguredApiBases();
  const matchedBase = configured.find((base) => {
    const resolved = new URL(base.replace(/\/?$/, "/"), baseHref());
    return (
      parsed.origin === resolved.origin &&
      parsed.pathname.startsWith(resolved.pathname.replace(/\/?$/, "/"))
    );
  });

  if (!matchedBase) return trimmed;
  if (matchedBase === active && !isApiBaseCooledDown(matchedBase)) {
    return trimmed;
  }
  if (!isApiBaseCooledDown(matchedBase) && matchedBase === active) {
    return trimmed;
  }
  // Only rewrite if the matched base is cooled down or we switched away from it
  if (!isApiBaseCooledDown(matchedBase) && !activeApiBase) {
    return trimmed;
  }

  const rewritten = new URL(routeSuffix.replace(/^\/+/, ""), activeResolved);
  rewritten.search = parsed.search;
  return rewritten.href;
}

class ApiResponseError extends Error {}

export async function fetchPublicApiJson<T>(
  endpoint: string,
  params?: Record<string, string | number | null | undefined>,
  options?: { init?: RequestInit; timeoutMs?: number },
): Promise<T> {
  const candidates = getOrderedApiCandidates();
  const totalTimeout = options?.timeoutMs ?? 15000;
  const externalSignal = options?.init?.signal;
  let lastError: Error | null = null;

  for (let idx = 0; idx < candidates.length; idx += 1) {
    const base = candidates[idx];
    const hasMore = idx < candidates.length - 1;
    const stepTimeout = hasMore ? Math.min(totalTimeout, 7500) : totalTimeout;

    if (externalSignal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }

    const url = buildPublicApiUrl(endpoint, params, base);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), stepTimeout);
    const onAbort = () => controller.abort();
    if (externalSignal) {
      externalSignal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        cache: "no-cache",
        ...options?.init,
        signal: controller.signal,
      });

      const rawText = await response.text();
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (response.ok) {
        if (parsed === null) {
          markApiBaseUnhealthy(base);
          lastError = new Error("El servidor devolvió una respuesta no válida.");
          continue;
        }
        markApiBaseHealthy(base);
        return parsed as T;
      }

      const apiError =
        parsed &&
        typeof parsed === "object" &&
        typeof (parsed as { error?: unknown }).error === "string"
          ? (parsed as { error: string }).error.trim()
          : "";

      if (response.status >= 520 && response.status <= 530) {
        markApiBaseUnhealthy(base);
        lastError = new Error(apiError || `Error de red/edge (${response.status}).`);
        continue;
      }

      if (apiError) {
        markApiBaseHealthy(base);
        throw new ApiResponseError(apiError);
      }

      if (response.status >= 500) {
        markApiBaseUnhealthy(base);
        lastError = new Error(`El servidor respondió con el código ${response.status}.`);
        continue;
      }

      markApiBaseHealthy(base);
      throw new ApiResponseError(`El servidor respondió con el código ${response.status}.`);
    } catch (err) {
      if (externalSignal?.aborted) {
        throw err instanceof Error ? err : new DOMException("Aborted", "AbortError");
      }
      if (err instanceof ApiResponseError) {
        throw err;
      }
      markApiBaseUnhealthy(base);
      lastError =
        err instanceof Error
          ? err
          : new Error("No se pudo conectar con el servidor API.");
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  }

  throw lastError ?? new Error("No se pudo conectar con el servidor API.");
}
