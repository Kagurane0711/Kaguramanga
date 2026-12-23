import { load } from 'cheerio';
import type { MangaChapterItem, MangaListItem } from '../../types.ts';
import {
  getCachedSlugMatch,
  mdToHookSlugCache,
  setCachedSlugMatch,
  type ResolvedHookCard,
} from './cache.ts';
import { MANGAKAKALOT_BASE } from './constants.ts';
import {
  extractCandidateTitles,
  fetchMangaDexSeries,
  type MangaDexListItem,
} from './mangadex.ts';
import {
  dedupeById,
  extractSlugFromHref,
  fetchHtml,
  fetchJson,
  formatCompactCount,
  formatShortDate,
  scoreTitleMatch,
  sortChaptersDesc,
  toProxyImageUrl,
} from './utils.ts';

interface MirrorChaptersApiResponse {
  success: boolean;
  data?: {
    chapters?: Array<{
      chapter_name: string;
      chapter_slug: string;
      chapter_num: number;
      updated_at?: string;
      view?: number;
    }>;
    pagination?: {
      total: number;
      limit: number;
      offset: number;
      has_more: boolean;
    };
  };
}

export function parseStorySearchCard(
  $: ReturnType<typeof load>,
  el: Parameters<ReturnType<typeof load>>[0]
): MangaListItem | null {
  const card = $(el);
  const link = card.find('h3.story_name a, a').first();
  const href = link.attr('href') || '';
  const id = extractSlugFromHref(href);
  const title = card.find('h3.story_name a').first().text().trim() || link.text().trim();
  if (!id || !title) return null;

  const imgEl = card.find('img').first();
  const rawImage = imgEl.attr('src') || imgEl.attr('data-src') || '';
  const chapter = card.find('.story_chapter a').first().text().trim() || 'Latest';

  let view = '—';
  let description = '';
  card.find('.story_item_right span').each((__, sp) => {
    const txt = $(sp).text().replace(/\s+/g, ' ').trim();
    if (/^View\s*:/i.test(txt)) {
      view = txt.replace(/^View\s*:\s*/i, '').trim() || '—';
    } else if (/^Author\(s\)/i.test(txt)) {
      description = txt;
    }
  });

  return {
    id,
    image: toProxyImageUrl(rawImage),
    title,
    chapter,
    view,
    description,
  };
}

export async function resolveOnMangaHook(
  cacheId: string,
  candidateTitles: string[]
): Promise<ResolvedHookCard | null> {
  const cached = getCachedSlugMatch(cacheId);
  if (cached.hit) return cached.value;

  const triedSlugs = new Set<string>();
  for (const query of candidateTitles.slice(0, 2)) {
    const slugQuery = query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!slugQuery || triedSlugs.has(slugQuery)) continue;
    triedSlugs.add(slugQuery);

    try {
      const html = await fetchHtml(
        `${MANGAKAKALOT_BASE}/search/story/${encodeURIComponent(slugQuery)}`
      );
      const $ = load(html);
      let bestCard: ResolvedHookCard | null = null;
      let bestScore = 0;

      $('.panel_story_list .story_item')
        .slice(0, 6)
        .each((_, el) => {
          const parsed = parseStorySearchCard($, el);
          if (!parsed) return;
          const score = scoreTitleMatch(parsed.title, candidateTitles);
          if (score > bestScore) {
            bestScore = score;
            bestCard = {
              id: parsed.id,
              image: parsed.image,
              title: parsed.title,
              chapter: parsed.chapter,
              view: parsed.view,
            };
          }
        });

      if (bestCard && bestScore >= 0.55) {
        setCachedSlugMatch(cacheId, bestCard);
        return bestCard;
      }
    } catch {
      // Try next candidate title on transient search error
    }
  }

  setCachedSlugMatch(cacheId, null);
  return null;
}

export async function fetchAllChapters(slug: string): Promise<MangaChapterItem[]> {
  const limit = 500;
  let offset = 0;
  const collected: NonNullable<NonNullable<MirrorChaptersApiResponse['data']>['chapters']> = [];

  for (let i = 0; i < 6; i++) {
    const res = await fetchJson<MirrorChaptersApiResponse>(
      `${MANGAKAKALOT_BASE}/api/manga/${encodeURIComponent(slug)}/chapters?limit=${limit}&offset=${offset}`
    );
    const batch = res.data?.chapters || [];
    collected.push(...batch);
    if (!res.data?.pagination?.has_more || batch.length === 0) break;
    offset += limit;
  }

  return sortChaptersDesc(
    dedupeById(
      collected.map((ch) => ({
        id: ch.chapter_slug,
        path: `/chapter/${slug}/${ch.chapter_slug}`,
        name: ch.chapter_name,
        view: ch.view !== undefined ? formatCompactCount(ch.view) : '—',
        createdAt: formatShortDate(ch.updated_at),
      }))
    )
  );
}

export async function resolveMdToHookSlug(
  mdUuid: string,
  item?: MangaDexListItem
): Promise<string | null> {
  const cachedSlug = mdToHookSlugCache.get(mdUuid);
  if (cachedSlug) return cachedSlug;

  const series = item || (await fetchMangaDexSeries(mdUuid).catch(() => null));
  if (!series) return null;
  const origin: 'manga' | 'manhwa' = series.attributes.originalLanguage === 'ko' ? 'manhwa' : 'manga';
  const candidates = extractCandidateTitles(series, origin);
  if (candidates.length === 0) return null;

  const match = await resolveOnMangaHook(`${origin}:${mdUuid}`, candidates);
  if (match?.id) {
    if (mdToHookSlugCache.size >= 2000) {
      const oldestKey = mdToHookSlugCache.keys().next().value;
      if (oldestKey) mdToHookSlugCache.delete(oldestKey);
    }
    mdToHookSlugCache.set(mdUuid, match.id);
    return match.id;
  }
  return null;
}
