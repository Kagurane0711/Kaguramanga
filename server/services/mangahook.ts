export { GENRE_OPTIONS } from './mangahook/constants.ts';
export { toProxyImageUrl } from './mangahook/utils.ts';
export { fetchMangaList } from './mangahook/catalog.ts';
export {
  fetchDailyFeaturedSeries,
  startCatalogRefreshScheduler,
  warmCatalogCaches,
  type DailyFeaturedResponse,
} from './mangahook/featured.ts';
export { fetchChapterDetail, fetchMangaDetail } from './mangahook/details.ts';
export { searchManga } from './mangahook/search.ts';
export { fetchAuthorWorks, searchAuthors } from './mangahook/author.ts';
