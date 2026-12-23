import { load } from 'cheerio';
import type { MangaListItem, SearchResponse } from '../../types.ts';
import { cachedFetch } from './cache.ts';
import { MANGADEX_API_BASE, MANGAKAKALOT_BASE } from './constants.ts';
import {
  fetchMangaDexStats,
  mapMangaDexItemsToList,
  type MangaDexListResponse,
} from './mangadex.ts';
import { parseStorySearchCard } from './resolver.ts';
import {
  dedupeById,
  fetchHtml,
  fetchJson,
  getExternalBase,
  getExternalHeaders,
  parsePagination,
  toProxyImageUrl,
} from './utils.ts';

async function searchMangaDex(queryStr: string, page: number): Promise<SearchResponse> {
  const limit = 24;
  const offset = Math.min((page - 1) * limit, 10_000 - limit);
  const qs = new URLSearchParams();
  qs.set('title', queryStr.trim());
  qs.set('limit', String(limit));
  qs.set('offset', String(offset));
  qs.append('includes[]', 'cover_art');
  qs.append('contentRating[]', 'safe');
  qs.append('contentRating[]', 'suggestive');
  qs.append('availableTranslatedLanguage[]', 'en');
  qs.set('hasAvailableChapters', 'true');
  qs.set('order[relevance]', 'desc');

  const res = await fetch(`${MANGADEX_API_BASE}/manga?${qs.toString()}`, {
    headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    throw new Error(`Search catalog HTTP ${res.status}`);
  }
  const mdData = (await res.json()) as MangaDexListResponse;
  const items = mdData.data || [];
  const stats = await fetchMangaDexStats(items.map((i) => i.id));
  const mangaList = mapMangaDexItemsToList(items, stats, 'manga');
  const totalPages = Math.max(
    1,
    Math.min(Math.ceil((mdData.total || mangaList.length) / limit), Math.floor(10_000 / limit))
  );
  return { mangaList, metaData: { totalPages } };
}

export async function searchManga(queryStr: string, page = 1): Promise<SearchResponse> {
  const cleanPage = Math.max(1, Number(page) || 1);
  const externalBase = getExternalBase();
  if (externalBase) {
    const data = await fetchJson<SearchResponse>(
      `${externalBase}/api/search/${encodeURIComponent(queryStr)}?page=${cleanPage}`,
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

  const slugQuery = queryStr
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!slugQuery) {
    return { mangaList: [], metaData: { totalPages: 1 } };
  }

  const cacheKey = `search:${slugQuery}:${cleanPage}`;
  return cachedFetch<SearchResponse>(cacheKey, 3 * 60_000, 15 * 60_000, async () => {
    try {
      const html = await fetchHtml(
        `${MANGAKAKALOT_BASE}/search/story/${encodeURIComponent(slugQuery)}?page=${cleanPage}`,
        0
      );
      const $ = load(html);

      const mangaList: MangaListItem[] = [];
      $('.panel_story_list .story_item').each((_, el) => {
        const parsed = parseStorySearchCard($, el);
        if (parsed) mangaList.push(parsed);
      });

      const unique = dedupeById(mangaList);
      if (unique.length > 0) {
        const { totalPages } = parsePagination($);
        return {
          mangaList: unique,
          metaData: { totalPages },
        };
      }
    } catch (err) {
      console.warn('MangaHook search fallback to MangaDex:', err);
    }

    return searchMangaDex(queryStr, cleanPage);
  });
}
