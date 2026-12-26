import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar.tsx';
import Footer from '../components/Footer.tsx';
import MangaCard from '../components/MangaCard.tsx';
import SearchBar from '../components/SearchBar.tsx';
import Pagination from '../components/Pagination.tsx';
import CatalogSkeletonGrid from '../components/CatalogSkeletonGrid.tsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import type { MangaListItem } from '../types/manga.ts';

export default function SearchPage() {
  const { query = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1));
  const queryParam = searchParams.get('q') || '';
  const decodedQuery = useMemo(() => {
    if (!query) return queryParam;
    try {
      return decodeURIComponent(query);
    } catch {
      return query;
    }
  }, [query, queryParam]);
  useDocumentTitle(decodedQuery.trim() ? `Search: ${decodedQuery.trim()}` : 'Search Manga');

  const [results, setResults] = useState<MangaListItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!decodedQuery.trim()) {
      setResults([]);
      setTotalPages(1);
      return;
    }
    let active = true;
    setLoading(true);
    mangaApi
      .search(decodedQuery, page)
      .then(({ data }) => {
        if (!active) return;
        setResults(Array.isArray(data.mangaList) ? data.mangaList : []);
        setTotalPages(data.metaData?.totalPages || 1);
      })
      .catch(() => {
        if (active) setResults([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [decodedQuery, page]);

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="max-w-2xl space-y-4">
          <h1 className="font-display text-3xl font-bold text-zinc-950 dark:text-zinc-50">
            Search Manga
          </h1>
          <SearchBar
            initialQuery={decodedQuery}
            placeholder="Type a manga title (e.g. One Piece, Chainsaw Man)..."
          />
        </div>

        {!decodedQuery.trim() ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Enter a manga title above to search the catalog.
            </p>
          </div>
        ) : loading ? (
          <CatalogSkeletonGrid />
        ) : results.length === 0 ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              No results found for "{decodedQuery}".
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50">
                Results for "{decodedQuery}"
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
                {results.length} matches on page {page}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {results.map((manga) => (
                <MangaCard key={manga.id} manga={manga} />
              ))}
            </div>

            <Pagination
              page={page}
              totalPages={totalPages}
              showJump={false}
              onPageChange={(targetPage) => {
                const next = new URLSearchParams(searchParams);
                next.set('page', String(targetPage));
                setSearchParams(next);
              }}
            />
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
