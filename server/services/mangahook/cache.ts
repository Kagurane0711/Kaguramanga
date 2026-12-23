export interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

export interface ResolvedHookCard {
  id: string;
  image: string;
  title: string;
  chapter: string;
  view: string;
}

interface SlugCacheEntry {
  value: ResolvedHookCard | null;
  expiresAt: number;
}

const MAX_RESPONSE_CACHE_ENTRIES = 300;
const MAX_SLUG_CACHE_ENTRIES = 2000;
const MAX_COOLDOWN_ENTRIES = 500;

const responseCache = new Map<string, CacheEntry<unknown>>();
export const inFlightRequests = new Map<string, Promise<unknown>>();
const forceRefreshCooldowns = new Map<string, number>();
const FORCE_REFRESH_COOLDOWN_MS = 15_000;

function promoteLru<K, V>(map: Map<K, V>, key: K, value: V) {
  map.delete(key);
  map.set(key, value);
}

export function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  const now = Date.now();
  if (now > hit.freshUntil) {
    if (now > hit.staleUntil) {
      responseCache.delete(key);
    }
    return null;
  }
  promoteLru(responseCache, key, hit);
  return hit.value as T;
}

export function setCached<T>(key: string, value: T, freshMs: number, staleMs = freshMs * 4) {
  if (responseCache.has(key)) {
    responseCache.delete(key);
  } else if (responseCache.size >= MAX_RESPONSE_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  const now = Date.now();
  responseCache.set(key, {
    value,
    freshUntil: now + freshMs,
    staleUntil: now + Math.max(freshMs, staleMs),
  });
}

export function canBypassCache(key: string): boolean {
  const now = Date.now();
  const last = forceRefreshCooldowns.get(key) || 0;
  if (now - last < FORCE_REFRESH_COOLDOWN_MS) {
    return false;
  }
  if (forceRefreshCooldowns.has(key)) {
    forceRefreshCooldowns.delete(key);
  } else if (forceRefreshCooldowns.size >= MAX_COOLDOWN_ENTRIES) {
    const oldestKey = forceRefreshCooldowns.keys().next().value;
    if (oldestKey) forceRefreshCooldowns.delete(oldestKey);
  }
  forceRefreshCooldowns.set(key, now);
  return true;
}

export async function cachedFetch<T>(
  key: string,
  freshMs: number,
  staleMs: number,
  fetcher: () => Promise<T>,
  options: { bypassCache?: boolean } = {}
): Promise<T> {
  const now = Date.now();
  const hit = responseCache.get(key) as CacheEntry<T> | undefined;

  if (!options.bypassCache && hit && now < hit.freshUntil) {
    promoteLru(responseCache, key, hit);
    return hit.value;
  }

  const startRefresh = (): Promise<T> => {
    const existing = inFlightRequests.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const promise = fetcher()
      .then((value) => {
        setCached(key, value, freshMs, staleMs);
        return value;
      })
      .finally(() => {
        inFlightRequests.delete(key);
      });
    inFlightRequests.set(key, promise);
    return promise;
  };

  // Serve stale immediately while refreshing in the background (unless explicit bypass requested)
  if (!options.bypassCache && hit && now < hit.staleUntil) {
    promoteLru(responseCache, key, hit);
    void startRefresh().catch(() => {
      // Keep serving stale entry until staleUntil expires
    });
    return hit.value;
  }

  return startRefresh();
}

const slugMatchCache = new Map<string, SlugCacheEntry>();
export const mdToHookSlugCache = new Map<string, string>();

export function getCachedSlugMatch(key: string): { hit: boolean; value: ResolvedHookCard | null } {
  const entry = slugMatchCache.get(key);
  if (!entry) return { hit: false, value: null };
  if (Date.now() > entry.expiresAt) {
    slugMatchCache.delete(key);
    return { hit: false, value: null };
  }
  promoteLru(slugMatchCache, key, entry);
  return { hit: true, value: entry.value };
}

export function setCachedSlugMatch(key: string, value: ResolvedHookCard | null) {
  if (slugMatchCache.has(key)) {
    slugMatchCache.delete(key);
  } else if (slugMatchCache.size >= MAX_SLUG_CACHE_ENTRIES) {
    const oldestKey = slugMatchCache.keys().next().value;
    if (oldestKey) slugMatchCache.delete(oldestKey);
  }
  slugMatchCache.set(key, { value, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
}
