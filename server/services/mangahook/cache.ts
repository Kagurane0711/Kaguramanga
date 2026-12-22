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

const responseCache = new Map<string, CacheEntry<unknown>>();
export const inFlightRequests = new Map<string, Promise<unknown>>();
const forceRefreshCooldowns = new Map<string, number>();
const FORCE_REFRESH_COOLDOWN_MS = 15_000;

export function getCached<T>(key: string): T | null {
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.freshUntil) {
    if (Date.now() > hit.staleUntil) {
      responseCache.delete(key);
    }
    return null;
  }
  return hit.value as T;
}

export function setCached<T>(key: string, value: T, freshMs: number, staleMs = freshMs * 4) {
  if (responseCache.size > 300) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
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
  if (forceRefreshCooldowns.size >= 500) {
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
  return { hit: true, value: entry.value };
}

export function setCachedSlugMatch(key: string, value: ResolvedHookCard | null) {
  if (slugMatchCache.size > 2000) {
    const firstKey = slugMatchCache.keys().next().value;
    if (firstKey) slugMatchCache.delete(firstKey);
  }
  slugMatchCache.set(key, { value, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });
}
