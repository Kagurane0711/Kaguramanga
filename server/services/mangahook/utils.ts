import type { load } from 'cheerio';
import type { MangaChapterItem } from '../../types.ts';
import { BROWSER_UA, MANGAKAKALOT_BASE } from './constants.ts';

export function toProxyImageUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/proxy/image')) return rawUrl;
  const absolute = rawUrl.startsWith('//')
    ? `https:${rawUrl}`
    : rawUrl.startsWith('/')
      ? `${MANGAKAKALOT_BASE}${rawUrl}`
      : rawUrl;
  return `/api/proxy/image?url=${encodeURIComponent(absolute)}`;
}

export function getExternalBase(): string | null {
  const raw = process.env.MANGAHOOK_API_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

export function getExternalHeaders(): Record<string, string> {
  const key = process.env.MANGAHOOK_API_KEY?.trim();
  return key ? { 'x-api-key': key } : {};
}

export class UpstreamHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'UpstreamHttpError';
    this.status = status;
  }
}

export async function fetchHtml(url: string, retries = 1): Promise<string> {
  let lastStatus = 0;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${MANGAKAKALOT_BASE}/`,
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (res.ok) {
      return await res.text();
    }
    lastStatus = res.status;
    if ((res.status === 429 || res.status === 503) && attempt < retries) {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
      continue;
    }
    break;
  }
  throw new UpstreamHttpError(`MangaHook upstream HTTP ${lastStatus} for ${url}`, lastStatus);
}

export async function fetchJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
      Referer: `${MANGAKAKALOT_BASE}/`,
      ...headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new UpstreamHttpError(`MangaHook upstream HTTP ${res.status} for ${url}`, res.status);
  }
  return (await res.json()) as T;
}

export function formatCompactCount(num?: number): string {
  if (num === undefined || num === null || !Number.isFinite(num)) return '—';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function extractSlugFromHref(href?: string): string {
  if (!href) return '';
  try {
    const pathname = href.startsWith('http') ? new URL(href).pathname : href;
    const parts = pathname.split('/').filter(Boolean);
    const mangaIdx = parts.indexOf('manga');
    if (mangaIdx >= 0 && parts[mangaIdx + 1]) {
      return parts[mangaIdx + 1].trim();
    }
    return parts[parts.length - 1]?.trim() || '';
  } catch {
    return '';
  }
}

export function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

export function parseChapterNumber(name?: string): number | null {
  if (!name) return null;
  const cleaned = name.replace(/\s+/g, ' ').trim();
  const explicitMatch = cleaned.match(/\b(?:chapter|chap|ch)\.?\s*(\d+(?:\.\d+)?)/i);
  if (explicitMatch) {
    const n = Number(explicitMatch[1]);
    if (Number.isFinite(n)) return n;
  }
  const fallbackMatch = cleaned.match(/^\s*(\d+(?:\.\d+)?)(?:\b|:|-)/);
  if (fallbackMatch) {
    const n = Number(fallbackMatch[1]);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function parseDateMs(raw?: string): number {
  if (!raw || raw === '—') return 0;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

export function pickNewestDateLabel(primary?: string, chapters: MangaChapterItem[] = []): string {
  const primaryLabel = primary && primary !== '—' ? primary : '—';
  let bestMs = parseDateMs(primaryLabel);
  let bestLabel = primaryLabel;
  for (const ch of chapters) {
    const ms = parseDateMs(ch.createdAt);
    if (ms > bestMs) {
      bestMs = ms;
      bestLabel = ch.createdAt;
    }
  }
  return bestLabel;
}

export function sortChaptersDesc(chapters: MangaChapterItem[]): MangaChapterItem[] {
  return chapters
    .map((item, idx) => ({
      item,
      idx,
      num: parseChapterNumber(item.name),
      dateMs: parseDateMs(item.createdAt),
    }))
    .sort((a, b) => {
      if (a.num !== null && b.num !== null && a.num !== b.num) {
        return b.num - a.num;
      }
      if (a.dateMs !== b.dateMs) {
        return b.dateMs - a.dateMs;
      }
      if (a.num !== null && b.num === null) return -1;
      if (a.num === null && b.num !== null) return 1;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

export function mergeChapterSources(
  hookChapters: MangaChapterItem[],
  mdChapters: MangaChapterItem[]
): MangaChapterItem[] {
  if (hookChapters.length === 0) return sortChaptersDesc(mdChapters);
  if (mdChapters.length === 0) return sortChaptersDesc(hookChapters);

  const hookNumbers = new Set<number>();
  const hookTitles = new Set<string>();
  for (const ch of hookChapters) {
    const num = parseChapterNumber(ch.name);
    if (num !== null) hookNumbers.add(num);
    hookTitles.add(ch.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  }

  const merged = [...hookChapters];
  for (const ch of mdChapters) {
    const num = parseChapterNumber(ch.name);
    if (num !== null) {
      if (hookNumbers.has(num)) continue;
      hookNumbers.add(num);
      merged.push(ch);
      continue;
    }
    const normalizedTitle = ch.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normalizedTitle || hookTitles.has(normalizedTitle)) continue;
    hookTitles.add(normalizedTitle);
    merged.push(ch);
  }

  return sortChaptersDesc(dedupeById(merged));
}

const DAY_MS = 86_400_000;

/**
 * Separates clearly misnumbered/stale upstream outlier chapters at the top of a
 * descending chapter list (e.g. batch-imported Chapter 41/42/62 dated months older
 * than the real Chapter 40) without hiding genuinely newer chapters.
 */
export function splitMisnumberedChapters(
  chapters: MangaChapterItem[],
  mdMaxChapter?: number | null
): { chapterList: MangaChapterItem[]; misnumberedChapters: MangaChapterItem[] } {
  if (chapters.length < 3) {
    return { chapterList: chapters, misnumberedChapters: [] };
  }

  const parsed = chapters.map((item) => ({
    item,
    num: parseChapterNumber(item.name),
    dateMs: parseDateMs(item.createdAt),
  }));

  const hasMdMax =
    typeof mdMaxChapter === 'number' && Number.isFinite(mdMaxChapter) && mdMaxChapter > 0;
  const latestMdAnchorMs = hasMdMax
    ? parsed.reduce(
        (best, entry) =>
          entry.num !== null && entry.num <= mdMaxChapter && entry.dateMs > best
            ? entry.dateMs
            : best,
        0
      )
    : 0;

  const misnumberedChapters: MangaChapterItem[] = [];
  let cutIndex = 0;

  // Scan strictly from the top (newest chapter number down) so mid-series re-uploads
  // and decimal extras are never misclassified.
  for (let i = 0; i < parsed.length; i++) {
    const candidate = parsed[i];
    if (candidate.num === null || candidate.dateMs <= 0) break;

    if (hasMdMax) {
      if (candidate.num <= mdMaxChapter) break;
      const isStaleAboveMd =
        latestMdAnchorMs > 0 && latestMdAnchorMs - candidate.dateMs >= 7 * DAY_MS;
      if (!isStaleAboveMd) break;
      misnumberedChapters.push(candidate.item);
      cutIndex = i + 1;
      continue;
    }

    const candFloor = Math.floor(candidate.num);
    const newerLowerIntegers = new Set<number>();
    for (let j = i + 1; j < parsed.length; j++) {
      const other = parsed[j];
      if (other.num === null || other.dateMs <= 0) continue;
      const otherFloor = Math.floor(other.num);
      if (otherFloor < candFloor && other.dateMs - candidate.dateMs >= 30 * DAY_MS) {
        newerLowerIntegers.add(otherFloor);
        if (newerLowerIntegers.size >= 2) break;
      }
    }
    if (newerLowerIntegers.size < 2) break;
    misnumberedChapters.push(candidate.item);
    cutIndex = i + 1;
  }

  if (misnumberedChapters.length === 0) {
    return { chapterList: chapters, misnumberedChapters: [] };
  }

  return {
    chapterList: chapters.slice(cutIndex),
    misnumberedChapters,
  };
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  eacute: 'é',
};

function decodeHtmlEntities(input: string): string {
  let out = input;
  // Run up to 2 passes to handle double-encoded entities like &amp;#039;
  for (let pass = 0; pass < 2; pass++) {
    const next = out.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith('#x')) {
        const cp = parseInt(lower.slice(2), 16);
        return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
          ? String.fromCodePoint(cp)
          : '';
      }
      if (lower.startsWith('#')) {
        const cp = parseInt(lower.slice(1), 10);
        return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
          ? String.fromCodePoint(cp)
          : '';
      }
      return NAMED_HTML_ENTITIES[lower] ?? match;
    });
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Strips HTML entities, inline/block HTML tags, Markdown links (including empty
 * `[Name]()` links), divider rules (`___`, `---`), and formatting artifacts from
 * upstream manga synopses.
 */
export function cleanSynopsis(
  raw?: string,
  options: { preserveNewlines?: boolean } = {}
): string {
  if (!raw) return '';
  const { preserveNewlines = false } = options;

  let text = decodeHtmlEntities(raw);

  // Convert break/block HTML tags into newlines before stripping remaining tags
  text = text
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*hr\s*\/?>/gi, '\n')
    .replace(/<\/?\s*(?:p|div|li|h[1-6]|blockquote)\b[^>]*>/gi, '\n')
    // Strip remaining HTML tags without touching text like "<3" or "< 10"
    .replace(/<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^<>]*)?\/?>/g, '');

  // Strip Markdown links (including empty `[Name]()`) and reference links
  text = text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
    // Replace horizontal divider rules (e.g. "___", "---", "***") with a break
    .replace(/_{3,}|-{3,}|={3,}|~{3,}|\*{3,}/g, '\n')
    // Remove common Markdown formatting markers while keeping normal prose hyphens/underscores
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>)\s*/gm, '')
    .replace(/[`*]/g, '');

  if (preserveNewlines) {
    return text
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return text.replace(/\s+/g, ' ').trim();
}

export function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function scoreTitleMatch(candidate: string, targets: string[]): number {
  const cNorm = normalizeTitle(candidate);
  if (!cNorm) return 0;
  const cTokens = new Set(cNorm.split(' ').filter((w) => w.length > 1));
  let best = 0;

  for (const target of targets) {
    const tNorm = normalizeTitle(target);
    if (!tNorm) continue;
    if (cNorm === tNorm) return 1;
    if (cNorm.includes(tNorm) || tNorm.includes(cNorm)) {
      const lenRatio =
        Math.min(cNorm.length, tNorm.length) / Math.max(cNorm.length, tNorm.length);
      best = Math.max(best, lenRatio);
    }
    const tTokens = tNorm.split(' ').filter((w) => w.length > 1);
    if (tTokens.length === 0) continue;
    const hits = tTokens.filter((w) => cTokens.has(w)).length;
    const jaccard = hits / Math.max(tTokens.length, cTokens.size);
    const coverage = hits / tTokens.length;
    best = Math.max(best, jaccard * 0.6 + coverage * 0.4);
  }
  return best;
}

export function parsePagination($: ReturnType<typeof load>): {
  totalStories: number;
  totalPages: number;
} {
  const qtyText = $('.panel_page_number .group_qty').text();
  const totalMatch = qtyText.match(/Total:\s*([\d,]+)/i);
  const totalStories = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : 0;

  const lastHrefText = $('.panel_page_number .page_last').text();
  const lastMatch = lastHrefText.match(/Last\((\d+)\)/i);
  let totalPages = lastMatch ? Number(lastMatch[1]) : 0;

  if (!totalPages) {
    $('.panel_page_number .group_page a').each((_, el) => {
      const txt = $(el).text().trim();
      if (/^\d+$/.test(txt)) {
        totalPages = Math.max(totalPages, Number(txt));
      }
      const href = $(el).attr('href') || '';
      const pageParam = href.match(/[?&]page=(\d+)/);
      if (pageParam) {
        totalPages = Math.max(totalPages, Number(pageParam[1]));
      }
    });
  }

  return {
    totalStories,
    totalPages: Math.max(1, totalPages || 1),
  };
}
