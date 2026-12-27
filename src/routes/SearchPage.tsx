import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, ChevronRight, UserRound } from 'lucide-react';
import Navbar from '../components/Navbar.tsx';
import Footer from '../components/Footer.tsx';
import MangaCard from '../components/MangaCard.tsx';
import SearchBar from '../components/SearchBar.tsx';
import Pagination from '../components/Pagination.tsx';
import CatalogSkeletonGrid from '../components/CatalogSkeletonGrid.tsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import type { AuthorSearchItem, MangaListItem } from '../types/manga.ts';

type SearchMode = 'manga' | 'author';

export default function SearchPage() {
  const { query = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const searchMode: SearchMode = searchParams.get('type') === 'author' ? 'author' : 'manga';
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

  useDocumentTitle(
    decodedQuery.trim()
      ? `${searchMode === 'author' ? 'Author Search' : 'Search'}: ${decodedQuery.trim()}`
      : searchMode === 'author'
        ? 'Search Authors & Artists'
        : 'Search Manga'
  );

  const [results, setResults] = useState<MangaListItem[]>([]);
  const [authors, setAuthors] = useState<AuthorSearchItem[]>([]);
  const [totalAuthors, setTotalAuthors] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!decodedQuery.trim()) {
      setResults([]);
      setAuthors([]);
      setTotalAuthors(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    if (searchMode === 'author') {
      mangaApi
        .searchAuthors(decodedQuery, page)
        .then(({ data }) => {
          if (!active) return;
          setAuthors(Array.isArray(data.authors) ? data.authors : []);
          setTotalAuthors(data.metaData?.total || 0);
          setTotalPages(Math.max(1, data.metaData?.totalPages || 1));
        })
        .catch(() => {
          if (active) {
            setAuthors([]);
            setTotalAuthors(0);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      mangaApi
        .search(decodedQuery, page)
        .then(({ data }) => {
          if (!active) return;
          setResults(Array.isArray(data.mangaList) ? data.mangaList : []);
          setTotalPages(Math.max(1, data.metaData?.totalPages || 1));
        })
        .catch(() => {
          if (active) setResults([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [decodedQuery, page, searchMode]);

  const switchMode = (nextMode: SearchMode) => {
    if (nextMode === searchMode) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('page');
    if (nextMode === 'author') {
      nextParams.set('type', 'author');
    } else {
      nextParams.delete('type');
    }
    setSearchParams(nextParams);
  };

  const handleSearchSubmit = (cleanQuery: string) => {
    const suffix = searchMode === 'author' ? '?type=author' : '';
    navigate(`/search/${encodeURIComponent(cleanQuery)}${suffix}`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="max-w-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="font-display text-3xl font-bold text-zinc-950 dark:text-zinc-50">
              {searchMode === 'author' ? 'Search Authors' : 'Search Manga'}
            </h1>

            <div
              role="tablist"
              aria-label="Search type"
              className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 amoled:bg-[#0e0e11] border border-zinc-200 dark:border-zinc-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === 'manga'}
                onClick={() => switchMode('manga')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  searchMode === 'manga'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Manga</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === 'author'}
                onClick={() => switchMode('author')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  searchMode === 'author'
                    ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <UserRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Author / Artist</span>
              </button>
            </div>
          </div>

          <SearchBar
            initialQuery={decodedQuery}
            searchMode={searchMode}
            onSubmitQuery={handleSearchSubmit}
            placeholder={
              searchMode === 'author'
                ? 'Type an author or artist name (e.g. Oda Eiichiro, Akinoko)...'
                : 'Type a manga title (e.g. One Piece, Chainsaw Man)...'
            }
          />
        </div>

        {!decodedQuery.trim() ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {searchMode === 'author'
                ? 'Enter an author or artist name above to browse their works.'
                : 'Enter a manga title above to search the catalog.'}
            </p>
          </div>
        ) : loading ? (
          <CatalogSkeletonGrid />
        ) : searchMode === 'author' ? (
          authors.length === 0 ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {`No authors found for "${decodedQuery}".`}
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50">
                  {`Authors matching "${decodedQuery}"`}
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
                  {`${totalAuthors || authors.length} ${(totalAuthors || authors.length) === 1 ? 'creator' : 'creators'}`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {authors.map((author) => (
                  <Link
                    key={author.id}
                    to={`/author/${encodeURIComponent(author.name)}?id=${encodeURIComponent(author.id)}`}
                    className="group flex items-center gap-3 p-4 bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl hover:border-rose-500/70 dark:hover:border-rose-500/70 transition-colors"
                  >
                    <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                      <UserRound className="w-5 h-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 truncate transition-colors">
                        {author.name}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                        {typeof author.worksCount === 'number' && author.worksCount > 0
                          ? `${author.worksCount} ${author.worksCount === 1 ? 'listed work' : 'listed works'}`
                          : 'View profile'}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-rose-600 dark:group-hover:text-rose-400 shrink-0 transition-colors" aria-hidden="true" />
                  </Link>
                ))}
              </div>

              {totalPages > 1 && (
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  showJump={false}
                  onPageChange={(targetPage) => {
                    const next = new URLSearchParams(searchParams);
                    next.set('page', String(targetPage));
                    setSearchParams(next);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}
            </div>
          )
        ) : results.length === 0 ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              {`No results found for "${decodedQuery}".`}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-zinc-50">
                {`Results for "${decodedQuery}"`}
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
                {`${results.length} matches on page ${page}`}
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
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
