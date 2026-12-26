import type { MangaListItem } from '../../types.ts';
import { cachedFetch } from './cache.ts';
import { fetchMangaList } from './catalog.ts';
import {
  fetchMangaDexJson,
  fetchMangaDexStats,
  getMangaDexTagMap,
  mapMangaDexItemsToList,
  type MangaDexChapterRef,
  type MangaDexListItem,
  type MangaDexListResponse,
} from './mangadex.ts';

export interface DailyFeaturedResponse {
  featured: MangaListItem | null;
  window: '24h' | '72h' | 'popular';
}

export async function fetchDailyFeaturedSeries(
  origin: 'manga' | 'manhwa' = 'manga'
): Promise<DailyFeaturedResponse> {
  const cacheKey = `featured:daily:${origin}`;
  return cachedFetch<DailyFeaturedResponse>(cacheKey, 10 * 60_000, 30 * 60_000, async () => {
    const tagMap = await getMangaDexTagMap();
    const longStripId = origin === 'manga' ? tagMap.get('long-strip') : undefined;

    const buildMangaQs = (extra: (qs: URLSearchParams) => void) => {
      const qs = new URLSearchParams();
      qs.append('includes[]', 'cover_art');
      qs.append('contentRating[]', 'safe');
      qs.append('contentRating[]', 'suggestive');
      qs.append('originalLanguage[]', origin === 'manhwa' ? 'ko' : 'ja');
      if (longStripId) {
        qs.append('excludedTags[]', longStripId);
      }
      qs.set('order[followedCount]', 'desc');
      extra(qs);
      return qs;
    };

    const hydrateWinner = async (
      winner: MangaDexListItem,
      latestChapterMap?: Map<string, string>
    ): Promise<MangaListItem> => {
      const stats = await fetchMangaDexStats([winner.id]);
      const [mapped] = mapMangaDexItemsToList([winner], stats, origin);
      const publishedCh = latestChapterMap?.get(winner.id);
      if (publishedCh && (!winner.attributes.lastChapter || !mapped.chapter.startsWith('Chapter '))) {
        return { ...mapped, chapter: `Chapter ${publishedCh}` };
      }
      return mapped;
    };

    try {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 19);
      const fetchChapterPage = async (offset: number) => {
        const cqs = new URLSearchParams();
        cqs.append('translatedLanguage[]', 'en');
        cqs.set('includeExternalUrl', '0');
        cqs.set('publishAtSince', since24h);
        cqs.set('order[publishAt]', 'desc');
        cqs.set('limit', '100');
        cqs.set('offset', String(offset));
        try {
          const json = await fetchMangaDexJson<{ data?: MangaDexChapterRef[]; total?: number }>(
            `/chapter?${cqs.toString()}`,
            8_000,
            'Featured chapters'
          );
          return { data: json.data || [], total: json.total || 0 };
        } catch {
          return { data: [] as MangaDexChapterRef[], total: 0 };
        }
      };

      const firstPage = await fetchChapterPage(0);
      const chapters = [...firstPage.data];
      if (firstPage.total > 100) {
        const secondPage = await fetchChapterPage(100);
        chapters.push(...secondPage.data);
      }

      const latestChapterByManga = new Map<string, string>();
      const activeIds: string[] = [];
      for (const ch of chapters) {
        const mangaId = ch.relationships?.find((r) => r.type === 'manga')?.id;
        if (!mangaId) continue;
        if (!latestChapterByManga.has(mangaId)) {
          activeIds.push(mangaId);
          latestChapterByManga.set(mangaId, ch.attributes?.chapter?.trim() || '');
        }
        if (activeIds.length >= 100) break;
      }

      if (activeIds.length > 0) {
        const mqs = buildMangaQs((qs) => {
          for (const id of activeIds) qs.append('ids[]', id);
          qs.set('limit', '10');
        });
        const mjson = await fetchMangaDexJson<MangaDexListResponse>(
          `/manga?${mqs.toString()}`,
          8_000,
          'Featured 24h'
        );
        const winner = mjson.data?.[0];
        if (winner) {
          return {
            featured: await hydrateWinner(winner, latestChapterByManga),
            window: '24h',
          };
        }
      }
    } catch (err) {
      console.warn(`Daily 24h featured lookup fallback for ${origin}:`, err);
    }

    try {
      const since72h = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString().slice(0, 19);
      const mqs = buildMangaQs((qs) => {
        qs.append('availableTranslatedLanguage[]', 'en');
        qs.set('hasAvailableChapters', 'true');
        qs.set('updatedAtSince', since72h);
        qs.set('limit', '5');
      });
      const mjson = await fetchMangaDexJson<MangaDexListResponse>(
        `/manga?${mqs.toString()}`,
        8_000,
        'Featured 72h'
      );
      const winner = mjson.data?.[0];
      if (winner) {
        return {
          featured: await hydrateWinner(winner),
          window: '72h',
        };
      }
    } catch (err) {
      console.warn(`72h featured lookup fallback for ${origin}:`, err);
    }

    const top = await fetchMangaList(
      { page: 1, type: 'topview', state: 'all', category: 'all', origin },
      { prefetchNext: false }
    );
    return {
      featured: top.mangaList[0] || null,
      window: 'popular',
    };
  });
}

export function warmCatalogCaches(): void {
  void fetchDailyFeaturedSeries('manga').catch(() => {});
  void fetchDailyFeaturedSeries('manhwa').catch(() => {});
  void fetchMangaList(
    { page: 1, type: 'latest', state: 'all', category: 'all', origin: 'manga' },
    { prefetchNext: false }
  ).catch(() => {});
  void fetchMangaList(
    { page: 1, type: 'latest', state: 'all', category: 'all', origin: 'manhwa' },
    { prefetchNext: false }
  ).catch(() => {});
}

let catalogSchedulerStarted = false;

export function startCatalogRefreshScheduler(intervalMs = 15 * 60_000): void {
  if (catalogSchedulerStarted || process.env.VERCEL) return;
  catalogSchedulerStarted = true;
  const timer = setInterval(() => {
    warmCatalogCaches();
  }, intervalMs);
  timer.unref?.();
}
