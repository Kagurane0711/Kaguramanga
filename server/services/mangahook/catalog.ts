import { load } from 'cheerio';
import type { MangaListItem, MangaListMetaData, MangaListResponse } from '../../types.ts';
import { cachedFetch, getCached, inFlightRequests, setBoundedLru, setCached } from './cache.ts';
import {
  DEMOGRAPHIC_BUCKETS,
  DEMOGRAPHIC_SLUGS,
  GENRE_OPTIONS,
  MANGADEX_MAX_WINDOW,
  MANGAKAKALOT_BASE,
  resolveCategorySlug,
} from './constants.ts';
import {
  fetchMangaDexJson,
  fetchMangaDexStats,
  getMangaDexTagMap,
  mapMangaDexItemsToList,
  type MangaDexListItem,
  type MangaDexListResponse,
} from './mangadex.ts';
import {
  cleanSynopsis,
  dedupeById,
  extractSlugFromHref,
  fetchHtml,
  fetchJson,
  getExternalBase,
  getExternalHeaders,
  parsePagination,
  toProxyImageUrl,
} from './utils.ts';

const CATALOG_FILTER_TYPES = [
  { id: 'latest', type: 'Latest', name: 'Latest' },
  { id: 'topview', type: 'Top Read', name: 'Top Read' },
  { id: 'newest', type: 'Newest', name: 'Newest' },
];

const CATALOG_FILTER_STATES = [
  { id: 'all', type: 'All', name: 'All' },
  { id: 'Ongoing', type: 'Ongoing', name: 'Ongoing' },
  { id: 'Completed', type: 'Completed', name: 'Completed' },
];

const latestTotalsByFilter = new Map<string, { totalStories: number; totalPages: number }>();

function recordLatestFilterTotal(filterKey: string, totalStories: number, pageSize = 24) {
  if (!Number.isFinite(totalStories) || totalStories < 0) return;
  const totalPages = Math.max(1, Math.ceil(totalStories / pageSize));
  setBoundedLru(latestTotalsByFilter, filterKey, { totalStories, totalPages }, 500);
  setCached(`md-total:${filterKey}`, totalStories, 2 * 60_000, 5 * 60_000);
}

function buildCatalogMetaData(totalStories: number, totalPages: number): MangaListMetaData {
  return {
    totalStories,
    totalPages,
    type: CATALOG_FILTER_TYPES,
    state: CATALOG_FILTER_STATES,
    category: GENRE_OPTIONS,
  };
}

async function fetchOriginSeparatedList(params: {
  page: number;
  type: string;
  state: string;
  categorySlug: string;
  origin: 'manga' | 'manhwa';
}): Promise<MangaListResponse> {
  const { page, type, state, categorySlug, origin } = params;
  const pageSize = 24;
  const tagMap = await getMangaDexTagMap();

  const baseQs = new URLSearchParams();
  baseQs.append('includes[]', 'cover_art');
  if (categorySlug === 'ecchi') {
    baseQs.append('contentRating[]', 'suggestive');
  } else if (categorySlug === 'mature') {
    baseQs.append('contentRating[]', 'suggestive');
    baseQs.append('contentRating[]', 'erotica');
  } else {
    baseQs.append('contentRating[]', 'safe');
    baseQs.append('contentRating[]', 'suggestive');
  }
  baseQs.append('availableTranslatedLanguage[]', 'en');
  baseQs.set('hasAvailableChapters', 'true');

  if (origin === 'manhwa') {
    // Strictly Korean Manhwa only
    baseQs.append('originalLanguage[]', 'ko');
  } else {
    // Strictly Japanese Manga only — exclude vertical Long Strip webtoons unless explicitly requested
    baseQs.append('originalLanguage[]', 'ja');
    const longStripId = tagMap.get('long-strip');
    if (longStripId && categorySlug !== 'long-strip' && categorySlug !== 'webtoons') {
      baseQs.append('excludedTags[]', longStripId);
    }
  }

  const orderKey =
    type === 'topview' || type === 'top read'
      ? 'followedCount'
      : type === 'newest'
        ? 'createdAt'
        : 'latestUploadedChapter';

  if (state === 'ongoing') {
    baseQs.append('status[]', 'ongoing');
  } else if (state === 'completed') {
    baseQs.append('status[]', 'completed');
  }

  if (
    categorySlug !== 'all' &&
    categorySlug !== 'manhwa' &&
    categorySlug !== 'ecchi' &&
    categorySlug !== 'mature'
  ) {
    if (DEMOGRAPHIC_SLUGS.has(categorySlug)) {
      baseQs.append('publicationDemographic[]', categorySlug);
    } else {
      const tagId = tagMap.get(categorySlug);
      if (tagId) {
        baseQs.append('includedTags[]', tagId);
      }
    }
  }

  const fetchMdSlice = async (
    offset: number,
    limit: number,
    dir: 'desc' | 'asc',
    demographic?: string
  ): Promise<MangaDexListResponse> => {
    const qs = new URLSearchParams(baseQs);
    const safeLimit = Math.max(1, Math.min(limit, 100));
    const safeOffset = Math.max(0, Math.min(offset, MANGADEX_MAX_WINDOW - safeLimit));
    qs.set('limit', String(safeLimit));
    qs.set('offset', String(safeOffset));
    qs.set(`order[${orderKey}]`, dir);
    if (demographic) {
      qs.append('publicationDemographic[]', demographic);
    }
    return fetchMangaDexJson<MangaDexListResponse>(
      `/manga?${qs.toString()}`,
      12_000,
      'Origin catalog'
    );
  };

  const fetchBucketWindow = async (
    demographic: string | undefined,
    bucketTotal: number,
    sliceStart: number,
    sliceCount: number
  ): Promise<MangaDexListItem[]> => {
    if (bucketTotal <= 0 || sliceCount <= 0) return [];
    const clampedStart = Math.max(0, Math.min(sliceStart, bucketTotal - 1));
    const sliceEnd = Math.min(clampedStart + sliceCount, bucketTotal);
    const count = sliceEnd - clampedStart;
    if (count <= 0) return [];

    if (clampedStart + count <= MANGADEX_MAX_WINDOW) {
      const data = await fetchMdSlice(clampedStart, count, 'desc', demographic);
      return data.data || [];
    }

    const ascOffset = Math.max(0, bucketTotal - sliceEnd);
    const data = await fetchMdSlice(ascOffset, count, 'asc', demographic);
    return [...(data.data || [])].reverse();
  };

  const requestedOffset = (page - 1) * pageSize;
  const filterKey = `${origin}:${type}:${state}:${categorySlug}`;

  let allItems: MangaDexListItem[] = [];
  let totalStories = 0;

  if (requestedOffset + pageSize <= MANGADEX_MAX_WINDOW) {
    const mdData = await fetchMdSlice(requestedOffset, pageSize, 'desc');
    allItems = mdData.data || [];
    totalStories =
      typeof mdData.total === 'number' && mdData.total >= 0 ? mdData.total : allItems.length;
    recordLatestFilterTotal(filterKey, totalStories, pageSize);
  } else {
    totalStories = await cachedFetch<number>(
      `md-total:${filterKey}`,
      2 * 60_000,
      5 * 60_000,
      async () => {
        const probe = await fetchMdSlice(0, 1, 'desc');
        const count = typeof probe.total === 'number' && probe.total >= 0 ? probe.total : 0;
        recordLatestFilterTotal(filterKey, count, pageSize);
        return count;
      }
    );

    const exactPages = Math.max(1, Math.ceil(totalStories / pageSize));
    if (page > exactPages) {
      return { mangaList: [], metaData: buildCatalogMetaData(totalStories, exactPages) };
    }
    const effectivePage = page;
    const start = (effectivePage - 1) * pageSize;
    const end = Math.min(start + pageSize, totalStories);
    const needed = Math.max(0, end - start);

    if (needed === 0) {
      allItems = [];
    } else if (start + needed <= MANGADEX_MAX_WINDOW) {
      const mdData = await fetchMdSlice(start, needed, 'desc');
      allItems = mdData.data || [];
      if (typeof mdData.total === 'number' && mdData.total >= 0) {
        totalStories = mdData.total;
        recordLatestFilterTotal(filterKey, totalStories, pageSize);
      }
    } else if (totalStories - start <= MANGADEX_MAX_WINDOW) {
      const ascOffset = Math.max(0, totalStories - end);
      const mdData = await fetchMdSlice(ascOffset, needed, 'asc');
      allItems = [...(mdData.data || [])].reverse();
      if (typeof mdData.total === 'number' && mdData.total >= 0) {
        totalStories = mdData.total;
        recordLatestFilterTotal(filterKey, totalStories, pageSize);
      }
    } else if (DEMOGRAPHIC_SLUGS.has(categorySlug)) {
      const mdData = await fetchMdSlice(MANGADEX_MAX_WINDOW - needed, needed, 'desc');
      allItems = mdData.data || [];
      if (typeof mdData.total === 'number' && mdData.total >= 0) {
        totalStories = mdData.total;
        recordLatestFilterTotal(filterKey, totalStories, pageSize);
      }
    } else {
      const topBoundary = Math.floor(MANGADEX_MAX_WINDOW / pageSize) * pageSize;
      const bottomBoundary = topBoundary;

      const bucketTotals = await cachedFetch<Array<{ demo: string; total: number }>>(
        `md-buckets:${filterKey}`,
        5 * 60_000,
        15 * 60_000,
        async () =>
          Promise.all(
            DEMOGRAPHIC_BUCKETS.map(async (demo) => {
              const probe = await fetchMdSlice(0, 1, 'desc', demo);
              return { demo, total: typeof probe.total === 'number' ? probe.total : 0 };
            })
          )
      );

      const sumBuckets = Math.max(
        1,
        bucketTotals.reduce((acc, b) => acc + b.total, 0)
      );

      const partitions = bucketTotals
        .filter((b) => b.total > 0)
        .map((b) => {
          const skipTop = Math.floor((b.total * topBoundary) / sumBuckets);
          const skipBottom = Math.floor((b.total * bottomBoundary) / sumBuckets);
          const midSize = Math.max(0, b.total - skipTop - skipBottom);
          return { ...b, skipTop, midSize };
        })
        .filter((b) => b.midSize > 0);

      let cursor = Math.max(0, start - topBoundary);
      let remaining = needed;
      const collected: MangaDexListItem[] = [];

      for (const part of partitions) {
        if (remaining <= 0) break;
        if (cursor >= part.midSize) {
          cursor -= part.midSize;
          continue;
        }
        const take = Math.min(remaining, part.midSize - cursor);
        const chunk = await fetchBucketWindow(part.demo, part.total, part.skipTop + cursor, take);
        collected.push(...chunk);
        remaining -= take;
        cursor = 0;
      }

      allItems = collected;
    }
  }

  const stats = await fetchMangaDexStats(allItems.map((i) => i.id));
  const mangaList = mapMangaDexItemsToList(allItems, stats, origin);
  const totalPages = Math.max(1, Math.ceil(totalStories / pageSize));

  return { mangaList, metaData: buildCatalogMetaData(totalStories, totalPages) };
}

export async function fetchMangaList(
  params: {
    page?: number;
    type?: string;
    state?: string;
    category?: string;
    origin?: 'manga' | 'manhwa';
  },
  options: { prefetchNext?: boolean } = { prefetchNext: true }
): Promise<MangaListResponse> {
  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const type = (params.type || 'latest').toLowerCase();
  const state = (params.state || 'all').toLowerCase();
  const category = params.category || 'all';
  const categorySlug = resolveCategorySlug(category);
  const origin: 'manga' | 'manhwa' =
    params.origin ||
    (categorySlug === 'manhwa' || categorySlug === 'webtoons' ? 'manhwa' : 'manga');

  const externalBase = getExternalBase();
  if (externalBase) {
    const qs = new URLSearchParams({
      page: String(page),
      type,
      state,
      category,
    });
    const data = await fetchJson<MangaListResponse>(
      `${externalBase}/api/mangaList?${qs.toString()}`,
      getExternalHeaders()
    );
    return {
      ...data,
      mangaList: (data.mangaList || []).map((m) => ({
        ...m,
        image: toProxyImageUrl(m.image),
      })),
    };
  }

  const filterKey = `${origin}:${type}:${state}:${categorySlug}`;
  const cachedTotal = latestTotalsByFilter.get(filterKey);
  if (cachedTotal && page > cachedTotal.totalPages) {
    return {
      mangaList: [],
      metaData: buildCatalogMetaData(cachedTotal.totalStories, cachedTotal.totalPages),
    };
  }

  const cacheKey = `list:${origin}:${page}:${type}:${state}:${categorySlug}`;
  const payload = await cachedFetch<MangaListResponse>(
    cacheKey,
    2 * 60_000,
    10 * 60_000,
    async () => {
      try {
        const separated = await fetchOriginSeparatedList({
          page,
          type,
          state,
          categorySlug,
          origin,
        });
        if (separated.mangaList.length > 0 || page > separated.metaData.totalPages) {
          return separated;
        }
      } catch (err) {
        console.warn(`Origin-separated ${origin} catalog fallback triggered:`, err);
      }

      let path: string;
      if (origin === 'manhwa') {
        const fallbackGenre = categorySlug === 'webtoons' ? 'webtoons' : 'manhwa';
        path = `/genre/${encodeURIComponent(fallbackGenre)}?page=${page}`;
      } else if (categorySlug !== 'all') {
        const qs = new URLSearchParams({ page: String(page) });
        if (type) qs.set('type', type);
        if (state !== 'all') qs.set('state', state);
        path = `/genre/${encodeURIComponent(categorySlug)}?${qs.toString()}`;
      } else {
        path = `/genre/manga?page=${page}`;
      }

      const html = await fetchHtml(`${MANGAKAKALOT_BASE}${path}`);
      const $ = load(html);

      const mangaList: MangaListItem[] = [];
      $('.list-comic-item-wrap').each((_, el) => {
        const card = $(el);
        const link = card.find('a.list-story-item, h3 a').first();
        const href = link.attr('href') || '';
        const id = extractSlugFromHref(href);
        const title = card.find('h3 a').first().text().trim() || link.attr('title')?.trim() || '';
        if (!id || !title) return;

        const imgEl = card.find('img').first();
        const rawImage = imgEl.attr('data-src') || imgEl.attr('src') || '';
        const chapter = card.find('.list-story-item-wrap-chapter').first().text().trim() || 'Latest';
        const view = card.find('.aye_icon').first().text().trim() || '—';
        const descEl = card.find('p').first();
        const description = cleanSynopsis(descEl.html() || descEl.text()).replace(
          /More\.?\s*$/i,
          ''
        ).trim();

        mangaList.push({
          id,
          image: toProxyImageUrl(rawImage),
          title,
          chapter,
          view,
          description,
        });
      });

      const uniqueMangaList = dedupeById(mangaList);
      const { totalStories, totalPages } = parsePagination($);
      return {
        mangaList: uniqueMangaList,
        metaData: buildCatalogMetaData(totalStories || uniqueMangaList.length, totalPages),
      };
    }
  );

  // Prefetch next page in the background on long-lived servers (skip on stateless Vercel serverless)
  if (
    !process.env.VERCEL &&
    options.prefetchNext !== false &&
    page < payload.metaData.totalPages &&
    page <= 10
  ) {
    const nextKey = `list:${origin}:${page + 1}:${type}:${state}:${categorySlug}`;
    if (!getCached(nextKey) && !inFlightRequests.has(nextKey)) {
      void fetchMangaList(
        { page: page + 1, type, state, category, origin },
        { prefetchNext: false }
      ).catch(() => {
        // Ignore background prefetch errors
      });
    }
  }

  const latestTotal = latestTotalsByFilter.get(filterKey);
  if (
    latestTotal &&
    (payload.metaData.totalStories !== latestTotal.totalStories ||
      payload.metaData.totalPages !== latestTotal.totalPages)
  ) {
    return {
      ...payload,
      metaData: {
        ...payload.metaData,
        totalStories: latestTotal.totalStories,
        totalPages: latestTotal.totalPages,
      },
    };
  }

  return payload;
}
