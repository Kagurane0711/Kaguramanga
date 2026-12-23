import type {
  ChapterDetailResponse,
  MangaChapterItem,
  MangaListItem,
} from '../../types.ts';
import { cachedFetch, getCached, setCached } from './cache.ts';
import { MANGADEX_API_BASE } from './constants.ts';
import {
  dedupeById,
  formatCompactCount,
  formatShortDate,
  normalizeTitle,
  parseDateMs,
  sortChaptersDesc,
  toProxyImageUrl,
} from './utils.ts';

export interface MangaDexTag {
  id: string;
  attributes: {
    name: Record<string, string>;
    group: string;
  };
}

export interface MangaDexListItem {
  id: string;
  attributes: {
    title: Record<string, string>;
    altTitles?: Array<Record<string, string>>;
    description?: Record<string, string>;
    originalLanguage?: string;
    lastChapter?: string | null;
    status?: string;
    updatedAt?: string;
    tags?: MangaDexTag[];
  };
  relationships?: Array<{
    type: string;
    attributes?: {
      fileName?: string;
      name?: string;
    };
  }>;
}

export interface MangaDexListResponse {
  data: MangaDexListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface MangaDexFeedChapter {
  id: string;
  attributes: {
    volume?: string | null;
    chapter?: string | null;
    title?: string | null;
    pages?: number;
    externalUrl?: string | null;
    publishAt?: string;
    readableAt?: string;
    updatedAt?: string;
  };
}

interface MangaDexAtHomeResponse {
  baseUrl: string;
  chapter?: {
    hash: string;
    data?: string[];
    dataSaver?: string[];
  };
}

export interface MangaDexChapterRef {
  attributes?: {
    chapter?: string | null;
  };
  relationships?: Array<{
    id: string;
    type: string;
  }>;
}

export async function getMangaDexTagMap(): Promise<Map<string, string>> {
  const cached = getCached<Map<string, string>>('md:tags');
  if (cached) return cached;

  const res = await fetch(`${MANGADEX_API_BASE}/manga/tag`, {
    headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`MangaDex tag HTTP ${res.status}`);
  const json = (await res.json()) as { data?: MangaDexTag[] };
  const map = new Map<string, string>();
  for (const tag of json.data || []) {
    const en = tag.attributes?.name?.en;
    if (!en) continue;
    const slug = en
      .toLowerCase()
      .replace(/['’`]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    map.set(slug, tag.id);
    map.set(en.toLowerCase(), tag.id);
  }
  setCached('md:tags', map, 24 * 60 * 60 * 1000);
  return map;
}

export function extractCandidateTitles(item: MangaDexListItem, origin: 'manga' | 'manhwa'): string[] {
  const primaryEn = item.attributes.title?.en;
  const primaryOther = Object.values(item.attributes.title || {});
  const altEn = (item.attributes.altTitles || [])
    .map((a) => a.en)
    .filter((v): v is string => Boolean(v));
  const altRomanized = (item.attributes.altTitles || [])
    .map((a) => (origin === 'manhwa' ? a['ko-ro'] : a['ja-ro']))
    .filter((v): v is string => Boolean(v));

  const ordered =
    origin === 'manhwa'
      ? [...altEn, primaryEn, ...primaryOther, ...altRomanized]
      : [primaryEn, ...altEn, ...primaryOther, ...altRomanized];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const t of ordered) {
    if (!t || !/[a-zA-Z]{2,}/.test(t)) continue;
    const key = normalizeTitle(t);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(t.trim());
  }
  return result;
}

export function extractMangaDexCover(item: MangaDexListItem): string {
  const rel = (item.relationships || []).find((r) => r.type === 'cover_art');
  const fileName = rel?.attributes?.fileName;
  if (!fileName) return '';
  return toProxyImageUrl(`https://uploads.mangadex.org/covers/${item.id}/${fileName}.512.jpg`);
}

export function extractMangaDexDescription(item: MangaDexListItem): string {
  const raw =
    item.attributes.description?.en ||
    Object.values(item.attributes.description || {})[0] ||
    '';
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractPrimaryTitle(item: MangaDexListItem, origin: 'manga' | 'manhwa'): string {
  const candidates = extractCandidateTitles(item, origin);
  if (candidates.length > 0) return candidates[0];
  const primary = item.attributes.title?.en || Object.values(item.attributes.title || {})[0];
  return primary?.trim() || 'Untitled';
}

export function formatMangaDexStatus(status?: string): string {
  if (!status) return 'Ongoing';
  const s = status.toLowerCase();
  if (s === 'completed') return 'Completed';
  if (s === 'hiatus') return 'Hiatus';
  if (s === 'cancelled') return 'Cancelled';
  return 'Ongoing';
}

export async function fetchMangaDexStats(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  try {
    const qs = new URLSearchParams();
    for (const id of ids) qs.append('manga[]', id);
    const res = await fetch(`${MANGADEX_API_BASE}/statistics/manga?${qs.toString()}`, {
      headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(3_500),
    });
    if (!res.ok) return {};
    const json = (await res.json()) as {
      statistics?: Record<string, { follows?: number }>;
    };
    const out: Record<string, number> = {};
    for (const [id, stat] of Object.entries(json.statistics || {})) {
      if (typeof stat?.follows === 'number') {
        out[id] = stat.follows;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function fetchMangaDexSeries(
  mdUuid: string,
  options: { bypassCache?: boolean } = {}
): Promise<MangaDexListItem> {
  return cachedFetch<MangaDexListItem>(
    `md:series:${mdUuid}`,
    2 * 60_000,
    10 * 60_000,
    async () => {
      const qs = new URLSearchParams();
      qs.append('includes[]', 'cover_art');
      qs.append('includes[]', 'author');
      qs.append('includes[]', 'artist');
      const res = await fetch(`${MANGADEX_API_BASE}/manga/${encodeURIComponent(mdUuid)}?${qs.toString()}`, {
        headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        throw new Error(`MangaDex series HTTP ${res.status}`);
      }
      const json = (await res.json()) as { data?: MangaDexListItem };
      if (!json.data) throw new Error('MangaDex series not found');
      return json.data;
    },
    options
  );
}

export async function fetchMangaDexChapters(
  mdUuid: string,
  options: { bypassCache?: boolean } = {}
): Promise<MangaChapterItem[]> {
  return cachedFetch<MangaChapterItem[]>(
    `md:chapters:${mdUuid}`,
    60_000,
    5 * 60_000,
    async () => {
      const fetchFeedBatch = async (
        orderField: 'chapter' | 'publishAt',
        limit: number,
        offset: number
      ): Promise<{ data: MangaDexFeedChapter[]; total: number }> => {
        const qs = new URLSearchParams();
        qs.append('translatedLanguage[]', 'en');
        qs.set('includeExternalUrl', '0');
        qs.set(`order[${orderField}]`, 'desc');
        qs.set('limit', String(limit));
        qs.set('offset', String(offset));
        const res = await fetch(
          `${MANGADEX_API_BASE}/manga/${encodeURIComponent(mdUuid)}/feed?${qs.toString()}`,
          {
            headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
            signal: AbortSignal.timeout(10_000),
          }
        );
        if (!res.ok) return { data: [], total: 0 };
        const json = (await res.json()) as { data?: MangaDexFeedChapter[]; total?: number };
        return {
          data: json.data || [],
          total: typeof json.total === 'number' ? json.total : 0,
        };
      };

      // Fetch newest chapter-ordered page and newest publishAt batch in parallel so daily drops always show immediately
      const [firstPage, latestPublished] = await Promise.all([
        fetchFeedBatch('chapter', 500, 0),
        fetchFeedBatch('publishAt', 50, 0).catch(() => ({ data: [] as MangaDexFeedChapter[], total: 0 })),
      ]);

      const collected: MangaDexFeedChapter[] = [...latestPublished.data, ...firstPage.data];
      const maxPages = 4; // Up to 2,000 English chapters while keeping latency bounded
      if (firstPage.total > 500) {
        const extraOffsets: number[] = [];
        for (let pageIdx = 1; pageIdx < maxPages; pageIdx++) {
          const nextOffset = pageIdx * 500;
          if (nextOffset >= firstPage.total) break;
          extraOffsets.push(nextOffset);
        }
        const extraBatches = await Promise.all(
          extraOffsets.map((off) =>
            fetchFeedBatch('chapter', 500, off).catch(() => ({
              data: [] as MangaDexFeedChapter[],
              total: 0,
            }))
          )
        );
        for (const batch of extraBatches) {
          collected.push(...batch.data);
        }
      }

      const raw = collected.filter(
        (c) => !c.attributes.externalUrl && (c.attributes.pages ?? 0) > 0
      );

      // Deduplicate same chapter number by keeping the upload with the most pages (tie-break by newest date)
      const byChapterKey = new Map<string, MangaDexFeedChapter>();
      for (const ch of raw) {
        const key = ch.attributes.chapter?.trim() || ch.id;
        const existing = byChapterKey.get(key);
        if (!existing) {
          byChapterKey.set(key, ch);
          continue;
        }
        const chPages = ch.attributes.pages ?? 0;
        const exPages = existing.attributes.pages ?? 0;
        const chDate = parseDateMs(
          ch.attributes.readableAt || ch.attributes.publishAt || ch.attributes.updatedAt
        );
        const exDate = parseDateMs(
          existing.attributes.readableAt ||
            existing.attributes.publishAt ||
            existing.attributes.updatedAt
        );
        if (chPages > exPages || (chPages === exPages && chDate > exDate)) {
          byChapterKey.set(key, ch);
        }
      }

      const mapped: MangaChapterItem[] = Array.from(byChapterKey.values()).map((ch) => {
        const chNum = ch.attributes.chapter?.trim();
        const chTitle = ch.attributes.title?.trim();
        const baseName = chNum ? `Chapter ${chNum}` : 'Oneshot';
        const fullName = chTitle ? `${baseName}: ${chTitle}` : baseName;
        return {
          id: `mdch-${ch.id}`,
          path: `/chapter/md-${mdUuid}/mdch-${ch.id}`,
          name: fullName,
          view: `${ch.attributes.pages ?? 0}p`,
          createdAt: formatShortDate(
            ch.attributes.readableAt || ch.attributes.publishAt || ch.attributes.updatedAt
          ),
        };
      });

      return sortChaptersDesc(mapped);
    },
    options
  );
}

export async function fetchMangaDexChapterImages(
  chapterUuid: string
): Promise<ChapterDetailResponse['images']> {
  const res = await fetch(
    `${MANGADEX_API_BASE}/at-home/server/${encodeURIComponent(chapterUuid)}`,
    {
      headers: { 'User-Agent': 'KaguraMangaReader/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    }
  );
  if (!res.ok) {
    throw new Error(`MangaDex chapter server HTTP ${res.status}`);
  }
  const json = (await res.json()) as MangaDexAtHomeResponse;
  const baseUrl = (json.baseUrl || '').replace(/\/+$/, '');
  const hash = json.chapter?.hash || '';
  const files = json.chapter?.data || json.chapter?.dataSaver || [];
  const mode = json.chapter?.data?.length ? 'data' : 'data-saver';
  if (!baseUrl || !hash) return [];

  return files.map((file, idx) => ({
    title: `Page ${idx + 1}`,
    image: toProxyImageUrl(`${baseUrl}/${mode}/${hash}/${file}`),
  }));
}

export function mapMangaDexItemsToList(
  items: MangaDexListItem[],
  stats: Record<string, number>,
  origin: 'manga' | 'manhwa'
): MangaListItem[] {
  return dedupeById(
    items.map((item) => {
      const follows = stats[item.id];
      const lastCh = item.attributes.lastChapter?.trim();
      const chapter = lastCh
        ? `Chapter ${lastCh}`
        : formatMangaDexStatus(item.attributes.status);
      return {
        id: `md-${item.id}`,
        image: extractMangaDexCover(item),
        title: extractPrimaryTitle(item, origin),
        chapter,
        view: follows !== undefined ? formatCompactCount(follows) : '—',
        description: extractMangaDexDescription(item),
      };
    })
  );
}
