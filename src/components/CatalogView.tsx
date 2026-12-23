import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Navbar from './Navbar.tsx';
import Footer from './Footer.tsx';
import MangaCard from './MangaCard.tsx';
import SearchBar from './SearchBar.tsx';
import PageJumpControl from './PageJumpControl.tsx';
import CatalogSkeletonGrid from './CatalogSkeletonGrid.tsx';
import { mangaApi } from '../services/api.ts';
import type { MangaListItem, MangaListMetaData } from '../types/manga.ts';

interface CatalogViewProps {
  origin: 'manga' | 'manhwa';
}

const ORIGIN_COPY = {
  manga: {
    featuredBadge: 'Most Read Today',
    metricUnit: 'follows',
    fallbackDescription: 'Explore chapters and artwork from this series.',
    searchPlaceholder: undefined,
    genreAriaLabel: 'Filter by genre',
    headingAll: 'Manga Catalog',
    headingGenrePrefix: 'Genre',
    errorMessage: 'Unable to load manga catalog.',
    emptyMessage: 'No manga found for the selected filters.',
  },
  manhwa: {
    featuredBadge: 'Most Read Manhwa Today',
    metricUnit: 'follows',
    fallbackDescription:
      'Full-color Korean manhwa chapters ready to read in vertical strip or single-page mode.',
    searchPlaceholder: 'Search manhwa, webtoons, or titles...',
    genreAriaLabel: 'Filter manhwa by genre',
    headingAll: 'Manhwa Catalog',
    headingGenrePrefix: 'Manhwa Genre',
    errorMessage: 'Unable to load manhwa catalog.',
    emptyMessage: 'No manhwa found for the selected filters.',
  },
} as const;

const DEFAULT_TYPES = [
  { id: 'latest', type: 'Latest' },
  { id: 'topview', type: 'Top Read' },
  { id: 'newest', type: 'Newest' },
];

const DEFAULT_STATES = [
  { id: 'all', type: 'All' },
  { id: 'Ongoing', type: 'Ongoing' },
  { id: 'Completed', type: 'Completed' },
];

export default function CatalogView({ origin }: CatalogViewProps) {
  const copy = ORIGIN_COPY[origin];
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const type = searchParams.get('type') || 'latest';
  const state = searchParams.get('state') || 'all';
  const category = searchParams.get('category') || 'all';

  const [items, setItems] = useState<MangaListItem[]>([]);
  const [dailyFeatured, setDailyFeatured] = useState<MangaListItem | null>(null);
  const [metaData, setMetaData] = useState<MangaListMetaData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    let active = true;
    setDailyFeatured(null);
    mangaApi
      .getFeatured(origin)
      .then(({ data }) => {
        if (active && data.featured) {
          setDailyFeatured(data.featured);
        }
      })
      .catch(() => {
        // Gracefully falls back to top catalog item below
      });
    return () => {
      active = false;
    };
  }, [origin]);

  const loadCatalog = useCallback(async () => {
    const requestId = ++requestSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const fetcher = origin === 'manhwa' ? mangaApi.getManhwaList : mangaApi.getList;
      const { data } = await fetcher({ page, type, state, category });
      if (requestId !== requestSeqRef.current) return;

      const nextMeta = data.metaData || null;
      const nextTotalPages = nextMeta?.totalStories
        ? Math.max(1, Math.ceil(nextMeta.totalStories / 24))
        : Math.max(1, nextMeta?.totalPages || 1);

      setItems(Array.isArray(data.mangaList) ? data.mangaList : []);
      setMetaData(nextMeta ? { ...nextMeta, totalPages: nextTotalPages } : null);

      if (page > nextTotalPages) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('page', String(nextTotalPages));
            return next;
          },
          { replace: true }
        );
      }
    } catch (err) {
      if (requestId !== requestSeqRef.current) return;
      setError(err instanceof Error ? err.message : copy.errorMessage);
    } finally {
      if (requestId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [origin, page, type, state, category, copy.errorMessage, setSearchParams]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const updateFilter = (patch: Record<string, string | number>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => next.set(k, String(v)));
    if (!('page' in patch)) {
      next.set('page', '1');
    }
    setSearchParams(next);
  };

  const featured =
    page === 1 && category === 'all' ? dailyFeatured || items[0] || null : null;
  const totalPages = metaData?.totalStories
    ? Math.max(1, Math.ceil(metaData.totalStories / 24))
    : Math.max(1, metaData?.totalPages || 1);

  const typeOptions = metaData?.type || DEFAULT_TYPES;
  const stateOptions = metaData?.state || DEFAULT_STATES;

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Featured Spotlight */}
        {featured && (!loading || Boolean(dailyFeatured)) && (
          <section className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl overflow-hidden">
            <div className="flex flex-col sm:flex-row items-stretch">
              <div className="flex-1 min-w-0 p-6 sm:p-7 lg:p-8 flex flex-col justify-between gap-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <span className="text-rose-600 dark:text-rose-500 font-semibold">
                      {copy.featuredBadge}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-nums">{featured.chapter}</span>
                    {featured.view && featured.view !== '—' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-nums">
                          {featured.view} {copy.metricUnit}
                        </span>
                      </>
                    )}
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 text-balance max-w-2xl">
                    {featured.title}
                  </h1>
                  <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-3 max-w-2xl">
                    {featured.description || copy.fallbackDescription}
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <Link
                    to={`/manga/${encodeURIComponent(featured.id)}`}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap"
                  >
                    Read Series
                  </Link>
                </div>
              </div>

              <div className="flex justify-center px-6 pb-6 sm:p-0 sm:flex sm:items-stretch shrink-0">
                <Link
                  to={`/manga/${encodeURIComponent(featured.id)}`}
                  aria-label={`Read ${featured.title}`}
                  className="group block w-44 aspect-[3/4] rounded-xl sm:rounded-none sm:aspect-auto sm:w-48 sm:min-h-[256px] md:w-52 md:min-h-[276px] lg:w-[240px] lg:min-h-[320px] bg-zinc-100 dark:bg-zinc-900 amoled:bg-zinc-950 relative overflow-hidden"
                >
                  {featured.image && (
                    <img
                      src={featured.image}
                      alt={featured.title}
                      fetchPriority="high"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full sm:absolute sm:inset-0 object-cover object-center group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  )}
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Search & Filter Toolbar */}
        <section className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-5">
              <SearchBar placeholder={copy.searchPlaceholder} />
            </div>

            <div className="lg:col-span-7 flex flex-wrap items-center justify-between lg:justify-end gap-3">
              {/* Type Segmented Control */}
              <div className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-900 amoled:bg-[#0e0e11] amoled:border amoled:border-zinc-900 rounded-lg">
                {typeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateFilter({ type: opt.id })}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      type.toLowerCase() === opt.id.toLowerCase()
                        ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50 amoled:bg-zinc-900 amoled:text-white'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    {opt.type}
                  </button>
                ))}
              </div>

              {/* State Segmented Control */}
              <div className="inline-flex items-center p-1 bg-zinc-100 dark:bg-zinc-900 amoled:bg-[#0e0e11] amoled:border amoled:border-zinc-900 rounded-lg">
                {stateOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateFilter({ state: opt.id })}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      state.toLowerCase() === opt.id.toLowerCase()
                        ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50 amoled:bg-zinc-900 amoled:text-white'
                        : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    {opt.type}
                  </button>
                ))}
              </div>

              {/* Genre Select */}
              <select
                value={category}
                onChange={(e) => updateFilter({ category: e.target.value })}
                aria-label={copy.genreAriaLabel}
                className="px-3 py-2 text-xs font-medium bg-zinc-50 dark:bg-[#111114] amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-zinc-950 dark:focus:border-zinc-400"
              >
                {(metaData?.category || [{ id: 'all', type: 'All Genres' }]).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.id === 'all' ? 'All Genres' : cat.type}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Catalog Grid */}
        <section className="space-y-6">
          <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
              {category === 'all' ? copy.headingAll : `${copy.headingGenrePrefix}: ${category}`}
            </h2>
            {!loading && metaData?.totalStories ? (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
                {metaData.totalStories.toLocaleString()} titles
              </span>
            ) : null}
          </div>

          {loading ? (
            <CatalogSkeletonGrid />
          ) : error ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{error}</p>
              <button
                type="button"
                onClick={() => void loadCatalog()}
                className="px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">{copy.emptyMessage}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                {items.map((item) => (
                  <MangaCard key={item.id} manga={item} />
                ))}
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-center gap-4 pt-4">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    updateFilter({ page: page - 1 });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg text-zinc-800 dark:text-zinc-200 hover:border-zinc-950 dark:hover:border-zinc-400 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous</span>
                </button>

                <PageJumpControl
                  page={page}
                  totalPages={totalPages}
                  onJump={(targetPage) => {
                    updateFilter({ page: targetPage });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => {
                    updateFilter({ page: page + 1 });
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg text-zinc-800 dark:text-zinc-200 hover:border-zinc-950 dark:hover:border-zinc-400 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
