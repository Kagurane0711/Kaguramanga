import type {
  AuthorSearchResponse,
  AuthorWorksResponse,
  ChapterDetailResponse,
  MangaDetailResponse,
  MangaListResponse,
  MetaOption,
  SearchResponse,
} from '../types/manga.ts';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export function resolveMediaUrl(url?: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (API_BASE_URL.startsWith('http://') || API_BASE_URL.startsWith('https://')) {
      try {
        return new URL(API_BASE_URL).origin + trimmed;
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed or non-HTTP(S) URLs
  }
  return '';
}

async function fetchJson<T>(
  path: string,
  params?: Record<string, string | number | undefined>
): Promise<T> {
  const base = API_BASE_URL.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let url = `${base}${cleanPath}`;

  if (params) {
    const search = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        search.set(k, String(v));
      }
    }
    const qs = search.toString();
    if (qs) url += `?${qs}`;
  }

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) {
    let message = `Request failed with status code ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message) message = body.message;
    } catch {
      // Keep default status message
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

interface ClientCacheEntry<T> {
  data: T;
  freshUntil: number;
  staleUntil: number;
}

const clientCache = new Map<string, ClientCacheEntry<unknown>>();
const clientInFlight = new Map<string, Promise<unknown>>();

function setClientCached<T>(key: string, data: T, freshMs: number, staleMs: number) {
  if (clientCache.has(key)) {
    clientCache.delete(key);
  } else if (clientCache.size >= 120) {
    const oldestKey = clientCache.keys().next().value;
    if (oldestKey) clientCache.delete(oldestKey);
  }
  const now = Date.now();
  clientCache.set(key, {
    data,
    freshUntil: now + freshMs,
    staleUntil: now + Math.max(freshMs, staleMs),
  });
}

function cachedClientGet<T>(
  key: string,
  freshMs: number,
  fetcher: () => Promise<T>,
  options: { bypassCache?: boolean; staleMs?: number } = {}
): Promise<{ data: T }> {
  const staleMs = options.staleMs ?? freshMs * 5;
  const now = Date.now();
  const hit = clientCache.get(key) as ClientCacheEntry<T> | undefined;

  if (!options.bypassCache && hit && now < hit.freshUntil) {
    // Promote LRU position
    clientCache.delete(key);
    clientCache.set(key, hit);
    return Promise.resolve({ data: hit.data });
  }

  const startRefresh = (): Promise<{ data: T }> => {
    const inflight = clientInFlight.get(key) as Promise<{ data: T }> | undefined;
    if (inflight) return inflight;

    const promise = fetcher()
      .then((data) => {
        setClientCached(key, data, freshMs, staleMs);
        return { data };
      })
      .finally(() => {
        clientInFlight.delete(key);
      });

    clientInFlight.set(key, promise);
    return promise;
  };

  // Client-side stale-while-revalidate: serve cached response instantly while refreshing in background
  if (!options.bypassCache && hit && now < hit.staleUntil) {
    clientCache.delete(key);
    clientCache.set(key, hit);
    void startRefresh().catch(() => {
      // Keep serving stale entry until staleUntil expires
    });
    return Promise.resolve({ data: hit.data });
  }

  return startRefresh();
}

const PAGE_SIZE = 24;
const latestFilterTotals = new Map<string, { totalStories: number; totalPages: number }>();

function syncListTotals(filterKey: string, data: MangaListResponse): MangaListResponse {
  const rawStories = data.metaData?.totalStories ?? 0;
  const computedPages =
    rawStories > 0
      ? Math.max(1, Math.ceil(rawStories / PAGE_SIZE))
      : Math.max(1, data.metaData?.totalPages || 1);

  if (rawStories > 0 || computedPages > 1) {
    latestFilterTotals.set(filterKey, {
      totalStories: rawStories,
      totalPages: computedPages,
    });
  }

  const latest = latestFilterTotals.get(filterKey);
  return {
    ...data,
    metaData: {
      ...data.metaData,
      totalStories: latest ? latest.totalStories : rawStories,
      totalPages: latest ? latest.totalPages : computedPages,
    },
  };
}

interface CatalogListParams {
  page?: number;
  type?: string;
  state?: string;
  category?: string;
}

async function fetchCatalogList(
  origin: 'manga' | 'manhwa',
  params: CatalogListParams = {}
) {
  const normalized = {
    page: params.page ?? 1,
    type: params.type ?? 'latest',
    state: params.state ?? 'all',
    category: params.category ?? 'all',
  };
  const endpoint = origin === 'manhwa' ? '/manhwaList' : '/mangaList';
  const filterKey = `${origin}:${normalized.type}:${normalized.state}:${normalized.category}`;
  const key = `${origin}List:${normalized.page}:${normalized.type}:${normalized.state}:${normalized.category}`;

  const result = await cachedClientGet<MangaListResponse>(
    key,
    60_000,
    async () => {
      const data = await fetchJson<MangaListResponse>(endpoint, normalized);
      return syncListTotals(filterKey, {
        ...data,
        mangaList: (data.mangaList || []).map((m) => ({
          ...m,
          image: resolveMediaUrl(m.image),
        })),
      });
    },
    { staleMs: 5 * 60_000 }
  );

  const latest = latestFilterTotals.get(filterKey);
  if (
    latest &&
    (result.data.metaData?.totalPages !== latest.totalPages ||
      result.data.metaData?.totalStories !== latest.totalStories)
  ) {
    return {
      data: {
        ...result.data,
        metaData: {
          ...result.data.metaData,
          totalStories: latest.totalStories,
          totalPages: latest.totalPages,
        },
      },
    };
  }
  return result;
}

export const mangaApi = {
  getGenres: async () => {
    return cachedClientGet<{ genres: MetaOption[] }>(
      'genres',
      60 * 60_000,
      () => fetchJson<{ genres: MetaOption[] }>('/genres'),
      { staleMs: 24 * 60 * 60_000 }
    );
  },

  getFeatured: async (origin: 'manga' | 'manhwa' = 'manga') => {
    const key = `featured:daily:${origin}`;
    return cachedClientGet<{
      featured: MangaListResponse['mangaList'][number] | null;
      window: '24h' | '72h' | 'popular';
    }>(
      key,
      5 * 60_000,
      async () => {
        const data = await fetchJson<{
          featured: MangaListResponse['mangaList'][number] | null;
          window: '24h' | '72h' | 'popular';
        }>('/featured', { origin });
        return {
          ...data,
          featured: data.featured
            ? {
                ...data.featured,
                image: resolveMediaUrl(data.featured.image),
              }
            : null,
        };
      },
      { staleMs: 15 * 60_000 }
    );
  },

  getList: (params: CatalogListParams = {}) => fetchCatalogList('manga', params),

  getManhwaList: (params: CatalogListParams = {}) => fetchCatalogList('manhwa', params),

  getDetail: async (id: string, options: { refresh?: boolean } = {}) => {
    const key = `detail:${id}`;
    return cachedClientGet<MangaDetailResponse>(
      key,
      60_000,
      async () => {
        const data = await fetchJson<MangaDetailResponse>(
          `/manga/${encodeURIComponent(id)}`,
          options.refresh ? { refresh: '1' } : undefined
        );
        return {
          ...data,
          imageUrl: resolveMediaUrl(data.imageUrl),
        };
      },
      { bypassCache: options.refresh, staleMs: 5 * 60_000 }
    );
  },

  getChapter: async (id: string, chapterId: string) => {
    const key = `chapter:${id}:${chapterId}`;
    return cachedClientGet<ChapterDetailResponse>(
      key,
      5 * 60_000,
      async () => {
        const data = await fetchJson<ChapterDetailResponse>(
          `/manga/${encodeURIComponent(id)}/${encodeURIComponent(chapterId)}`
        );
        return {
          ...data,
          mangaImage: resolveMediaUrl(data.mangaImage),
          images: (data.images || []).map((img) => ({
            ...img,
            image: resolveMediaUrl(img.image),
          })),
        };
      },
      { staleMs: 30 * 60_000 }
    );
  },

  prefetchChapter: (id: string, chapterId: string) => {
    void mangaApi.getChapter(id, chapterId).catch(() => {
      // Ignore background prefetch errors
    });
  },

  prefetchDetail: (id: string) => {
    if (!id) return;
    void mangaApi.getDetail(id).catch(() => {
      // Ignore hover prefetch errors
    });
  },

  search: async (query: string, page = 1) => {
    const key = `search:${query.trim().toLowerCase()}:${page}`;
    return cachedClientGet<SearchResponse>(
      key,
      2 * 60_000,
      async () => {
        const data = await fetchJson<SearchResponse>(
          `/search/${encodeURIComponent(query)}`,
          { page }
        );
        return {
          ...data,
          mangaList: (data.mangaList || []).map((m) => ({
            ...m,
            image: resolveMediaUrl(m.image),
          })),
        };
      },
      { staleMs: 10 * 60_000 }
    );
  },

  getAuthorWorks: async (params: { name?: string; id?: string; page?: number }) => {
    const cleanName = (params.name || '').trim();
    const cleanId = (params.id || '').trim();
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const key = `author:${cleanId || cleanName.toLowerCase()}:${page}`;
    return cachedClientGet<AuthorWorksResponse>(
      key,
      2 * 60_000,
      async () => {
        const data = await fetchJson<AuthorWorksResponse>('/author', {
          name: cleanName || undefined,
          id: cleanId || undefined,
          page,
        });
        return {
          ...data,
          mangaList: (data.mangaList || []).map((m) => ({
            ...m,
            image: resolveMediaUrl(m.image),
          })),
        };
      },
      { staleMs: 10 * 60_000 }
    );
  },

  searchAuthors: async (query: string, page = 1, limit?: number) => {
    const cleanQuery = query.trim();
    const cleanPage = Math.max(1, Math.floor(Number(page) || 1));
    const cleanLimit =
      limit !== undefined ? Math.max(1, Math.min(24, Math.floor(Number(limit) || 24))) : undefined;
    const key = `author-search:${cleanQuery.toLowerCase()}:${cleanPage}:${cleanLimit ?? 'default'}`;
    return cachedClientGet<AuthorSearchResponse>(
      key,
      2 * 60_000,
      async () =>
        fetchJson<AuthorSearchResponse>('/author/search', {
          q: cleanQuery,
          page: cleanPage,
          limit: cleanLimit,
        }),
      { staleMs: 10 * 60_000 }
    );
  },
};

const api = {
  get: fetchJson,
};

export default api;
