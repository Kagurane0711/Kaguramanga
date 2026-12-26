import type { AuthorSearchItem, AuthorSearchResponse, AuthorWorksResponse } from '../../types.ts';
import { cachedFetch } from './cache.ts';
import { MANGADEX_MAX_WINDOW } from './constants.ts';
import {
  fetchMangaDexJson,
  fetchMangaDexStats,
  mapMangaDexItemsToList,
  type MangaDexListItem,
  type MangaDexListResponse,
} from './mangadex.ts';
import { dedupeById, normalizeTitle, scoreTitleMatch } from './utils.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 24;

interface MangaDexAuthorItem {
  id: string;
  attributes?: {
    name?: string;
  };
  relationships?: Array<{
    id: string;
    type: string;
  }>;
}

interface MangaDexAuthorListResponse {
  data?: MangaDexAuthorItem[];
  total?: number;
}

function stripParenthetical(raw: string): string {
  return raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

async function resolveAuthorByName(name: string): Promise<MangaDexAuthorItem | null> {
  const cleanName = name.trim();
  if (!cleanName || /^unknown(?:\s+author)?$/i.test(cleanName)) return null;

  const json = await fetchMangaDexJson<MangaDexAuthorListResponse>(
    `/author?name=${encodeURIComponent(cleanName)}&limit=10`,
    8_000,
    'MangaDex author search'
  );
  const candidates = json.data || [];
  if (candidates.length === 0) return null;

  const targetNorm = normalizeTitle(cleanName);
  let best: MangaDexAuthorItem | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    const rawName = cand.attributes?.name?.trim() || '';
    if (!rawName) continue;
    const stripped = stripParenthetical(rawName);
    if (normalizeTitle(rawName) === targetNorm || normalizeTitle(stripped) === targetNorm) {
      return cand;
    }
    const score = scoreTitleMatch(stripped, [cleanName]);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  // Fallback to MangaDex's first search hit only when scoring isn't totally unrelated
  return best && bestScore >= 0.4 ? best : candidates[0] || null;
}

export async function searchAuthors(
  query: string,
  page = 1
): Promise<AuthorSearchResponse> {
  const cleanQuery = query.trim().slice(0, 120);
  const cleanPage = Math.max(1, Math.floor(Number(page) || 1));
  if (!cleanQuery) {
    return { authors: [], metaData: { total: 0, totalPages: 1 } };
  }

  const cacheKey = `author-search:${cleanQuery.toLowerCase()}:${cleanPage}`;
  return cachedFetch<AuthorSearchResponse>(
    cacheKey,
    2 * 60_000,
    10 * 60_000,
    async () => {
      const offset = (cleanPage - 1) * PAGE_SIZE;
      if (offset >= MANGADEX_MAX_WINDOW) {
        return { authors: [], metaData: { total: 0, totalPages: 1 } };
      }

      const json = await fetchMangaDexJson<MangaDexAuthorListResponse>(
        `/author?name=${encodeURIComponent(cleanQuery)}&limit=${PAGE_SIZE}&offset=${offset}`,
        8_000,
        'MangaDex author search'
      );

      const raw = json.data || [];
      const total = typeof json.total === 'number' && json.total >= 0 ? json.total : raw.length;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const targetNorm = normalizeTitle(cleanQuery);

      const mapped: AuthorSearchItem[] = raw
        .map((item) => {
          const name = item.attributes?.name?.trim() || '';
          const worksCount = (item.relationships || []).filter((r) => r.type === 'manga').length;
          return { id: item.id, name, worksCount };
        })
        .filter((item) => Boolean(item.id && item.name));

      // Bubble exact/strong matches and more prolific creators to the top of the page
      mapped.sort((a, b) => {
        const aExact = normalizeTitle(stripParenthetical(a.name)) === targetNorm ? 1 : 0;
        const bExact = normalizeTitle(stripParenthetical(b.name)) === targetNorm ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aScore = scoreTitleMatch(stripParenthetical(a.name), [cleanQuery]);
        const bScore = scoreTitleMatch(stripParenthetical(b.name), [cleanQuery]);
        if (Math.abs(aScore - bScore) >= 0.25) return bScore - aScore;
        if (a.worksCount !== b.worksCount) return b.worksCount - a.worksCount;
        return bScore - aScore;
      });

      return {
        authors: dedupeById(mapped),
        metaData: { total, totalPages },
      };
    }
  );
}

export async function fetchAuthorWorks(params: {
  name?: string;
  id?: string;
  page?: number;
}): Promise<AuthorWorksResponse> {
  const page = Math.max(1, Math.floor(Number(params.page) || 1));
  const cleanName = (params.name || '').trim().slice(0, 120);
  const rawId = (params.id || '').trim();
  const validId = UUID_PATTERN.test(rawId) ? rawId : '';

  if (!validId && (!cleanName || /^unknown(?:\s+author)?$/i.test(cleanName))) {
    return {
      author: { name: cleanName || 'Unknown Author' },
      mangaList: [],
      metaData: { totalStories: 0, totalPages: 1 },
    };
  }

  const cacheKey = `author:${validId || `name:${cleanName.toLowerCase()}`}:${page}`;
  return cachedFetch<AuthorWorksResponse>(
    cacheKey,
    2 * 60_000,
    10 * 60_000,
    async () => {
      let authorId = validId;
      let resolvedName = cleanName;

      if (!authorId) {
        const matched = await resolveAuthorByName(cleanName);
        if (!matched?.id) {
          return {
            author: { name: cleanName },
            mangaList: [],
            metaData: { totalStories: 0, totalPages: 1 },
          };
        }
        authorId = matched.id;
        resolvedName = cleanName || matched.attributes?.name?.trim() || cleanName;
      }

      const offset = (page - 1) * PAGE_SIZE;
      if (offset >= MANGADEX_MAX_WINDOW) {
        return {
          author: { id: authorId, name: resolvedName || 'Author' },
          mangaList: [],
          metaData: { totalStories: 0, totalPages: 1 },
        };
      }

      const qs = new URLSearchParams();
      qs.set('authorOrArtist', authorId);
      qs.append('includes[]', 'cover_art');
      qs.append('contentRating[]', 'safe');
      qs.append('contentRating[]', 'suggestive');
      qs.set('order[followedCount]', 'desc');
      qs.set('limit', String(PAGE_SIZE));
      qs.set('offset', String(offset));

      const mdData = await fetchMangaDexJson<MangaDexListResponse>(
        `/manga?${qs.toString()}`,
        10_000,
        'MangaDex author works'
      );

      if (!resolvedName) {
        const authorJson = await fetchMangaDexJson<{ data?: MangaDexAuthorItem }>(
          `/author/${encodeURIComponent(authorId)}`,
          5_000,
          'MangaDex author'
        ).catch(() => null);
        resolvedName = authorJson?.data?.attributes?.name?.trim() || 'Author';
      }

      const items: MangaDexListItem[] = mdData.data || [];
      const totalStories =
        typeof mdData.total === 'number' && mdData.total >= 0 ? mdData.total : items.length;
      const totalPages = Math.max(1, Math.ceil(totalStories / PAGE_SIZE));

      if (items.length === 0) {
        return {
          author: { id: authorId, name: resolvedName || 'Author' },
          mangaList: [],
          metaData: { totalStories, totalPages },
        };
      }

      const stats = await fetchMangaDexStats(items.map((item) => item.id));
      const mangaItems = items.filter((i) => i.attributes.originalLanguage !== 'ko');
      const manhwaItems = items.filter((i) => i.attributes.originalLanguage === 'ko');
      const byId = new Map(
        [
          ...mapMangaDexItemsToList(mangaItems, stats, 'manga'),
          ...mapMangaDexItemsToList(manhwaItems, stats, 'manhwa'),
        ].map((mapped) => [mapped.id, mapped])
      );

      // Preserve followedCount descending order returned by MangaDex
      const ordered = dedupeById(
        items
          .map((item) => byId.get(`md-${item.id}`))
          .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
      );

      return {
        author: { id: authorId, name: resolvedName || 'Author' },
        mangaList: ordered,
        metaData: { totalStories, totalPages },
      };
    }
  );
}
