import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, UserRound } from 'lucide-react';
import Navbar from '../components/Navbar.tsx';
import Footer from '../components/Footer.tsx';
import MangaCard from '../components/MangaCard.tsx';
import Pagination from '../components/Pagination.tsx';
import CatalogSkeletonGrid from '../components/CatalogSkeletonGrid.tsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import type { MangaListItem } from '../types/manga.ts';

interface AuthorLocationState {
  fromManga?: {
    id: string;
    name?: string;
  };
}

export default function AuthorPage() {
  const { name = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const authorId = searchParams.get('id') || '';
  const nameQuery = searchParams.get('name') || '';
  const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1));

  const fromManga = (location.state as AuthorLocationState | null)?.fromManga;
  const hasInAppHistory =
    typeof window !== 'undefined' &&
    typeof window.history.state?.idx === 'number' &&
    window.history.state.idx > 0;

  const decodedName = useMemo(() => {
    if (!name) return nameQuery.trim();
    try {
      return decodeURIComponent(name).trim();
    } catch {
      return name.trim();
    }
  }, [name, nameQuery]);

  const [resolvedName, setResolvedName] = useState(decodedName);
  const [mangaList, setMangaList] = useState<MangaListItem[]>([]);
  const [totalStories, setTotalStories] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const displayName = resolvedName || decodedName || 'Author';
  useDocumentTitle(`${displayName} · Author`);

  useEffect(() => {
    setResolvedName(decodedName);
  }, [decodedName]);

  useEffect(() => {
    if (!decodedName && !authorId) {
      setMangaList([]);
      setTotalStories(0);
      setTotalPages(1);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    mangaApi
      .getAuthorWorks({ name: decodedName, id: authorId, page })
      .then(({ data }) => {
        if (!active) return;
        if (data.author?.name) setResolvedName(data.author.name);
        setMangaList(Array.isArray(data.mangaList) ? data.mangaList : []);
        const nextTotalStories = data.metaData?.totalStories || 0;
        const nextTotalPages = Math.max(1, data.metaData?.totalPages || 1);
        setTotalStories(nextTotalStories);
        setTotalPages(nextTotalPages);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load author works.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [decodedName, authorId, page]);

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="space-y-4">
          {fromManga?.id ? (
            <Link
              to={`/manga/${encodeURIComponent(fromManga.id)}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors max-w-full"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {fromManga.name ? `Back to ${fromManga.name}` : 'Back to Manga'}
              </span>
            </Link>
          ) : hasInAppHistory ? (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
          ) : (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Back to Catalog</span>
            </Link>
          )}

          <div className="flex items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 amoled:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center shrink-0">
                <UserRound className="w-5 h-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Author / Artist
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-zinc-50 truncate">
                  {displayName}
                </h1>
              </div>
            </div>
            {!loading && !error && (decodedName || authorId) && (
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums shrink-0">
                {`${totalStories} ${totalStories === 1 ? 'title' : 'titles'}`}
              </span>
            )}
          </div>
        </div>

        {!decodedName && !authorId ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Select an author from any series page to browse their works.
            </p>
          </div>
        ) : loading ? (
          <CatalogSkeletonGrid />
        ) : error ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{error}</p>
            <Link
              to="/"
              className="inline-block px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg transition-colors"
            >
              Return Home
            </Link>
          </div>
        ) : mangaList.length === 0 ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-12 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              No titles found for "{displayName}".
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Try searching by title if this author uses an alternate romanization.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {mangaList.map((manga) => (
                <MangaCard key={manga.id} manga={manga} />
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
                  setSearchParams(next, { state: location.state });
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
