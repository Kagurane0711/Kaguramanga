import { load } from 'cheerio';
import type {
  ChapterDetailResponse,
  MangaChapterItem,
  MangaDetailResponse,
} from '../../types.ts';
import { canBypassCache, cachedFetch } from './cache.ts';
import { MANGAKAKALOT_BASE } from './constants.ts';
import { annotateChapterPages } from './imageMeta.ts';
import {
  extractMangaDexCover,
  extractMangaDexDescription,
  extractPrimaryTitle,
  fetchMangaDexChapterImages,
  fetchMangaDexChapters,
  fetchMangaDexSeries,
  fetchMangaDexStats,
  formatMangaDexStatus,
} from './mangadex.ts';
import { fetchAllChapters, resolveMdToHookSlug } from './resolver.ts';
import {
  UpstreamHttpError,
  cleanSynopsis,
  dedupeById,
  fetchHtml,
  fetchJson,
  formatCompactCount,
  formatShortDate,
  getExternalBase,
  getExternalHeaders,
  mergeChapterSources,
  parseChapterNumber,
  pickNewestDateLabel,
  sortChaptersDesc,
  splitMisnumberedChapters,
  toProxyImageUrl,
} from './utils.ts';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CachedChapterPages {
  images: ChapterDetailResponse['images'];
  totalPages: number;
  fallbackTitle: string;
  fallbackChapterName: string;
}

export async function fetchMangaDetail(
  id: string,
  options: { bypassCache?: boolean } = {}
): Promise<MangaDetailResponse> {
  const externalBase = getExternalBase();
  if (externalBase) {
    const data = await fetchJson<MangaDetailResponse>(
      `${externalBase}/api/manga/${encodeURIComponent(id)}`,
      getExternalHeaders()
    );
    return {
      ...data,
      id,
      imageUrl: toProxyImageUrl(data.imageUrl),
      description: cleanSynopsis(data.description, { preserveNewlines: true }),
      genres: Array.from(new Set((data.genres || []).map((g) => g.trim()).filter(Boolean))),
      chapterList: sortChaptersDesc(dedupeById(data.chapterList || [])),
    };
  }

  const cacheKey = `manga:${id}`;
  const bypass = Boolean(options.bypassCache && canBypassCache(cacheKey));

  return cachedFetch<MangaDetailResponse>(
    cacheKey,
    60_000,
    5 * 60_000,
    async () => {
      // MangaDex-indexed series (`md-<uuid>`): fast metadata + merged MangaHook & MangaDex chapters so daily drops never lag behind
      if (id.startsWith('md-')) {
        const mdUuid = id.slice(3);
        if (!UUID_PATTERN.test(mdUuid)) {
          throw new UpstreamHttpError('Series not found.', 404);
        }
        const [series, stats, mdChapters] = await Promise.all([
          fetchMangaDexSeries(mdUuid, { bypassCache: bypass }),
          fetchMangaDexStats([mdUuid]),
          fetchMangaDexChapters(mdUuid, { bypassCache: bypass }).catch(() => [] as MangaChapterItem[]),
        ]);
        const origin: 'manga' | 'manhwa' =
          series.attributes.originalLanguage === 'ko' ? 'manhwa' : 'manga';
        const title = extractPrimaryTitle(series, origin);
        const seenAuthors = new Set<string>();
        const authorsList: Array<{ id?: string; name: string }> = [];
        for (const r of series.relationships || []) {
          if (r.type !== 'author' && r.type !== 'artist') continue;
          const rawName = r.attributes?.name?.trim();
          if (!rawName) continue;
          const key = r.id || rawName.toLowerCase();
          if (seenAuthors.has(key)) continue;
          seenAuthors.add(key);
          authorsList.push(r.id ? { id: r.id, name: rawName } : { name: rawName });
        }
        const genres = Array.from(
          new Set(
            (series.attributes.tags || [])
              .map((t) => t.attributes?.name?.en?.trim())
              .filter((g): g is string => Boolean(g))
          )
        );

        let hookChapters: MangaChapterItem[] = [];
        const hookSlug = await resolveMdToHookSlug(mdUuid, series).catch(() => null);
        if (hookSlug) {
          hookChapters = await fetchAllChapters(hookSlug).catch(() => [] as MangaChapterItem[]);
        }

        const mergedChapters = mergeChapterSources(hookChapters, mdChapters);
        const mdMaxChapter = mdChapters.reduce<number | null>((max, ch) => {
          const num = parseChapterNumber(ch.name);
          if (num === null) return max;
          return max === null || num > max ? num : max;
        }, null);
        const { chapterList, misnumberedChapters } = splitMisnumberedChapters(
          mergedChapters,
          mdMaxChapter
        );
        const follows = stats[mdUuid];
        return {
          id,
          imageUrl: extractMangaDexCover(series),
          name: title,
          author: authorsList.length > 0 ? authorsList.map((a) => a.name).join(', ') : 'Unknown Author',
          ...(authorsList.length > 0 ? { authors: authorsList } : {}),
          status: formatMangaDexStatus(series.attributes.status),
          updated: pickNewestDateLabel(formatShortDate(series.attributes.updatedAt), chapterList),
          view: follows !== undefined ? formatCompactCount(follows) : '—',
          description:
            extractMangaDexDescription(series, { preserveNewlines: true }) ||
            'No synopsis available.',
          genres,
          chapterList,
          ...(misnumberedChapters.length > 0 ? { misnumberedChapters } : {}),
        };
      }

      const [html, apiChapters] = await Promise.all([
        fetchHtml(`${MANGAKAKALOT_BASE}/manga/${encodeURIComponent(id)}`),
        fetchAllChapters(id).catch(() => [] as MangaChapterItem[]),
      ]);

      const $ = load(html);
      const info = $('.manga-info-top');

      const rawCover =
        info.find('.manga-info-pic img').first().attr('data-src') ||
        info.find('.manga-info-pic img').first().attr('src') ||
        '';

      const name = info.find('.manga-info-text h1').first().text().trim() || id;

      let author = 'Unknown Author';
      let status = 'Ongoing';
      let updated = '—';
      let view = '—';
      const genres: string[] = [];

      info.find('.manga-info-text li').each((_, li) => {
        const text = $(li).text().replace(/\s+/g, ' ').trim();
        if (/^Author\(s\)/i.test(text)) {
          author = text.replace(/^Author\(s\)\s*:\s*/i, '').trim() || author;
        } else if (/^Status/i.test(text)) {
          status = text.replace(/^Status\s*:\s*/i, '').trim() || status;
        } else if (/^Last updated/i.test(text)) {
          updated = text.replace(/^Last updated\s*:\s*/i, '').trim() || updated;
        } else if (/^View/i.test(text)) {
          view = text.replace(/^View\s*:\s*/i, '').trim() || view;
        } else if ($(li).hasClass('genres') || /^Genres/i.test(text)) {
          $(li)
            .find('a')
            .each((__, a) => {
              const g = $(a).text().trim();
              if (g) genres.push(g);
            });
        }
      });

      const contentBox = $('#contentBox').clone();
      contentBox.find('h2').remove();
      const rawContent = contentBox.html() || contentBox.text();
      const description =
        cleanSynopsis(rawContent, { preserveNewlines: true }) || 'No synopsis available.';

      let chapterList = sortChaptersDesc(dedupeById(apiChapters));
      if (chapterList.length === 0) {
        const htmlChapters: MangaChapterItem[] = [];
        $('.chapter-list .row').each((_, row) => {
          const a = $(row).find('a').first();
          const chHref = a.attr('href') || '';
          const chSlug = chHref.split('/').filter(Boolean).pop() || '';
          if (!chSlug) return;
          htmlChapters.push({
            id: chSlug,
            path: `/chapter/${id}/${chSlug}`,
            name: a.text().trim(),
            view: $(row).find('span').eq(1).text().trim() || '—',
            createdAt: $(row).find('span').eq(2).text().trim() || '—',
          });
        });
        chapterList = sortChaptersDesc(dedupeById(htmlChapters));
      }

      const uniqueGenres = Array.from(new Set(genres));
      const slugAuthors =
        author && !/^unknown(?:\s+author)?$/i.test(author.trim())
          ? author
              .split(',')
              .map((part) => part.trim())
              .filter(Boolean)
              .map((part) => ({ name: part }))
          : [];
      const { chapterList: cleanChapters, misnumberedChapters } =
        splitMisnumberedChapters(chapterList);

      return {
        id,
        imageUrl: toProxyImageUrl(rawCover),
        name,
        author,
        ...(slugAuthors.length > 0 ? { authors: slugAuthors } : {}),
        status,
        updated: pickNewestDateLabel(updated, cleanChapters),
        view,
        description,
        genres: uniqueGenres,
        chapterList: cleanChapters,
        ...(misnumberedChapters.length > 0 ? { misnumberedChapters } : {}),
      };
    },
    { bypassCache: bypass }
  );
}

export async function fetchChapterDetail(
  mangaId: string,
  chapterId: string
): Promise<ChapterDetailResponse> {
  const externalBase = getExternalBase();
  if (externalBase) {
    const data = await fetchJson<ChapterDetailResponse>(
      `${externalBase}/api/manga/${encodeURIComponent(mangaId)}/${encodeURIComponent(chapterId)}`,
      getExternalHeaders()
    );
    const images = (data.images || []).map((img, idx) => ({
      ...img,
      page: img.page ?? idx + 1,
      image: toProxyImageUrl(img.image),
    }));
    return {
      ...data,
      mangaImage: data.mangaImage ? toProxyImageUrl(data.mangaImage) : '',
      chapterListIds: dedupeById(data.chapterListIds || []),
      images,
      totalPages: data.totalPages ?? images.length,
    };
  }

  const pageCacheKey = `chapter-pages:${mangaId}:${chapterId}`;
  const [pagesData, detail] = await Promise.all([
    cachedFetch<CachedChapterPages>(pageCacheKey, 15 * 60_000, 2 * 60 * 60_000, async () => {
      if (chapterId.startsWith('mdch-')) {
        const chUuid = chapterId.slice(5);
        if (!UUID_PATTERN.test(chUuid)) {
          throw new UpstreamHttpError('Chapter not found.', 404);
        }
        const rawImages = await fetchMangaDexChapterImages(chUuid);
        const images = rawImages.map((img, idx) => ({ ...img, page: idx + 1 }));
        return {
          images,
          totalPages: images.length,
          fallbackTitle: mangaId.replace(/^md-/, ''),
          fallbackChapterName: 'Chapter',
        };
      }

      let effectiveMangaSlug = mangaId;
      if (mangaId.startsWith('md-')) {
        const resolved = await resolveMdToHookSlug(mangaId.slice(3));
        if (!resolved) {
          throw new Error('Could not resolve chapter source for this series.');
        }
        effectiveMangaSlug = resolved;
      }

      const html = await fetchHtml(
        `${MANGAKAKALOT_BASE}/manga/${encodeURIComponent(effectiveMangaSlug)}/${encodeURIComponent(chapterId)}`
      );
      const $ = load(html);
      const rawUrls: string[] = [];
      const rawImages: ChapterDetailResponse['images'] = [];

      $('.container-chapter-reader img').each((idx, img) => {
        const raw = ($(img).attr('src') || $(img).attr('data-src') || '').trim();
        if (!raw || raw.includes('404-avatar')) return;
        const absolute = raw.startsWith('//')
          ? `https:${raw}`
          : raw.startsWith('/')
            ? `${MANGAKAKALOT_BASE}${raw}`
            : raw;
        rawUrls.push(absolute);
        rawImages.push({
          title: $(img).attr('title')?.trim() || $(img).attr('alt')?.trim() || `Page ${idx + 1}`,
          image: toProxyImageUrl(absolute),
        });
      });

      const { images, totalPages } = await annotateChapterPages(rawUrls, rawImages);
      const h1Text = $('h1').first().text().trim();
      return {
        images,
        totalPages,
        fallbackTitle: effectiveMangaSlug.replace(/-/g, ' '),
        fallbackChapterName: h1Text || chapterId.replace(/-/g, ' '),
      };
    }),
    fetchMangaDetail(mangaId).catch(() => null),
  ]);

  const matchedChapter = detail?.chapterList.find((c) => c.id === chapterId);
  const currentChapter =
    matchedChapter?.name ||
    (pagesData.fallbackChapterName.replace(detail?.name || '', '').trim() ||
      pagesData.fallbackChapterName);

  return {
    title: detail?.name || pagesData.fallbackTitle,
    currentChapter,
    mangaImage: detail?.imageUrl || '',
    chapterListIds: dedupeById(
      (detail?.chapterList || []).map((ch) => ({
        id: ch.id,
        name: ch.name,
      }))
    ),
    images: pagesData.images,
    totalPages: pagesData.totalPages,
  };
}
