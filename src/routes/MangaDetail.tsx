import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { ArrowUpDown, Bookmark, BookOpen, CheckCircle2, ChevronLeft, Circle, RefreshCw } from 'lucide-react';
import Navbar from '../components/Navbar.tsx';
import Footer from '../components/Footer.tsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import useReaderPrefs, { SHELF_LABELS, type ReadingShelf } from '../store/readerPrefs.ts';
import useUsers from '../store/users.ts';
import type { MangaDetailResponse } from '../types/manga.ts';

export default function MangaDetail() {
  const { id } = useParams();
  const [manga, setManga] = useState<MangaDetailResponse | null>(null);
  useDocumentTitle(manga?.name);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chapterQuery, setChapterQuery] = useState('');
  const [sortAsc, setSortAsc] = useState(false);
  const lastFetchedAtRef = useRef<number>(0);
  const activeIdRef = useRef<string | undefined>(id);
  activeIdRef.current = id;

  const { bookmarks, history, toggleBookmark } = useUsers();
  const { readChapters, toggleChapterRead, shelves, setShelf } = useReaderPrefs();
  const readSet = useMemo(() => new Set(id ? readChapters[id] || [] : []), [readChapters, id]);
  const currentShelf: ReadingShelf = (id && shelves[id]) || 'reading';

  const loadDetail = useCallback(
    async (options: { refresh?: boolean; silent?: boolean } = {}) => {
      const targetId = id;
      if (!targetId) return;
      if (options.refresh) {
        setRefreshing(true);
      } else if (!options.silent) {
        setLoading(true);
      }
      if (!options.silent) setError(null);
      try {
        const { data } = await mangaApi.getDetail(targetId, { refresh: options.refresh });
        if (activeIdRef.current !== targetId) return;
        setManga(data);
        lastFetchedAtRef.current = Date.now();
        if (options.refresh && !options.silent) {
          toast.success('Chapter list is up to date.');
        }
      } catch (err) {
        if (activeIdRef.current !== targetId) return;
        if (!options.silent) {
          const msg = err instanceof Error ? err.message : 'Failed to load manga.';
          if (options.refresh) {
            toast.error('Could not refresh chapters right now.');
          } else {
            setError(msg);
          }
        }
      } finally {
        if (activeIdRef.current === targetId) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    if (!id) return;
    void loadDetail();
  }, [id, loadDetail]);

  useEffect(() => {
    if (!id) return;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchedAtRef.current > 5 * 60_000) {
        void loadDetail({ refresh: true, silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [id, loadDetail]);

  const isBookmarked = useMemo(
    () => bookmarks.some((b) => b.manga_id === id),
    [bookmarks, id]
  );

  const lastRead = useMemo(
    () => history.find((h) => h.manga_id === id),
    [history, id]
  );

  const uniqueChapters = useMemo(() => {
    if (!manga?.chapterList) return [];
    const seen = new Set<string>();
    return manga.chapterList.filter((ch) => {
      if (!ch.id || seen.has(ch.id)) return false;
      seen.add(ch.id);
      return true;
    });
  }, [manga]);

  const filteredChapters = useMemo(() => {
    const base = sortAsc ? [...uniqueChapters].reverse() : uniqueChapters;
    const q = chapterQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((ch) => ch.name.toLowerCase().includes(q));
  }, [uniqueChapters, sortAsc, chapterQuery]);

  const firstChapter = useMemo(() => {
    if (uniqueChapters.length === 0) return null;
    return uniqueChapters[uniqueChapters.length - 1];
  }, [uniqueChapters]);

  const handleBookmark = async () => {
    if (!manga || !id) return;
    try {
      const saved = await toggleBookmark({
        manga_id: id,
        title: manga.name,
        image: manga.imageUrl,
        latest_chapter: manga.chapterList[0]?.name || '',
      });
      if (saved) {
        toast.success('Saved to your library.');
      } else {
        toast.info('Removed from your library.');
      }
    } catch {
      toast.error('Could not update library bookmark.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back to Catalog</span>
          </Link>
        </div>

        {loading ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-8 animate-pulse grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-4 aspect-[3/4] bg-zinc-200 dark:bg-zinc-800 amoled:bg-zinc-900 rounded-xl" />
            <div className="md:col-span-8 space-y-4">
              <div className="h-8 bg-zinc-200 dark:bg-zinc-800 amoled:bg-zinc-900 rounded w-2/3" />
              <div className="h-4 bg-zinc-100 dark:bg-zinc-800/70 amoled:bg-zinc-900/70 rounded w-1/2" />
              <div className="h-32 bg-zinc-100 dark:bg-zinc-800/70 amoled:bg-zinc-900/70 rounded w-full" />
            </div>
          </div>
        ) : error || !manga ? (
          <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-12 text-center space-y-3">
            <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {error || 'Manga not found.'}
            </p>
            <Link
              to="/"
              className="inline-block px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg transition-colors"
            >
              Return Home
            </Link>
          </div>
        ) : (
          <>
            {/* Manga Header & Synopsis */}
            <section className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-6 sm:p-8">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
                <div className="md:col-span-4 lg:col-span-3 space-y-3">
                  <div className="aspect-[3/4] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-900 amoled:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900">
                    {manga.imageUrl ? (
                      <img
                        src={manga.imageUrl}
                        alt={manga.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                        <BookOpen className="w-10 h-10 text-zinc-400" />
                      </div>
                    )}
                  </div>

                  {lastRead ? (
                    <Link
                      to={`/read/${encodeURIComponent(manga.id)}/${encodeURIComponent(lastRead.chapter_id)}${
                        lastRead.page_index > 0 ? `?page=${lastRead.page_index + 1}` : ''
                      }`}
                      className="block w-full text-center py-2.5 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
                    >
                      Continue: {lastRead.chapter_name.split(':')[0]}
                      {lastRead.page_index > 0 ? ` · p.${lastRead.page_index + 1}` : ''}
                    </Link>
                  ) : firstChapter ? (
                    <Link
                      to={`/read/${encodeURIComponent(manga.id)}/${encodeURIComponent(firstChapter.id)}`}
                      className="block w-full text-center py-2.5 px-4 text-sm font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg transition-colors"
                    >
                      Start Reading
                    </Link>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => void handleBookmark()}
                    className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg border transition-colors cursor-pointer ${
                      isBookmarked
                        ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                        : 'bg-white text-zinc-800 border-zinc-300 hover:border-zinc-950 dark:bg-[#111114] dark:text-zinc-200 dark:border-zinc-700 dark:hover:border-zinc-400 amoled:bg-black amoled:border-zinc-800'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`} />
                    <span>{isBookmarked ? 'Saved in Library' : 'Save to Library'}</span>
                  </button>

                  {isBookmarked && id && (
                    <select
                      value={currentShelf}
                      onChange={(e) => {
                        setShelf(id, e.target.value as ReadingShelf);
                        toast.success(`Moved to ${SHELF_LABELS[e.target.value as ReadingShelf]}.`);
                      }}
                      aria-label="Reading status"
                      className="w-full py-2 px-3 text-xs font-semibold bg-white dark:bg-[#111114] amoled:bg-black text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-rose-500 cursor-pointer"
                    >
                      {(Object.keys(SHELF_LABELS) as ReadingShelf[]).map((shelfKey) => (
                        <option key={shelfKey} value={shelfKey}>
                          {SHELF_LABELS[shelfKey]}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="md:col-span-8 lg:col-span-9 space-y-5">
                  <div className="space-y-2">
                    <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 text-balance">
                      {manga.name}
                    </h1>

                    {/* Unboxed inline metadata with separators */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-zinc-600 dark:text-zinc-400">
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {(() => {
                          const authorEntries: Array<{ id?: string; name: string }> =
                            manga.authors && manga.authors.length > 0
                              ? manga.authors
                              : manga.author && !/^unknown(?:\s+author)?$/i.test(manga.author.trim())
                                ? manga.author
                                    .split(',')
                                    .map((part) => part.trim())
                                    .filter(Boolean)
                                    .map((name) => ({ name }))
                                : [];
                          if (authorEntries.length === 0) {
                            return manga.author || 'Unknown Author';
                          }
                          return authorEntries.map((entry, idx) => (
                            <span key={`${entry.id || entry.name}-${idx}`}>
                              <Link
                                to={`/author/${encodeURIComponent(entry.name)}${
                                  entry.id ? `?id=${encodeURIComponent(entry.id)}` : ''
                                }`}
                                state={{ fromManga: { id: manga.id, name: manga.name } }}
                                className="hover:text-rose-600 dark:hover:text-rose-400 underline-offset-4 hover:underline transition-colors"
                              >
                                {entry.name}
                              </Link>
                              {idx < authorEntries.length - 1 ? ', ' : null}
                            </span>
                          ));
                        })()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{manga.status}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums">{manga.view} follows</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-nums">Updated {manga.updated}</span>
                    </div>
                  </div>

                  {manga.genres.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                      <span className="font-semibold text-zinc-500 dark:text-zinc-400">Genres:</span>
                      {manga.genres.map((genre, idx) => (
                        <span key={`${genre}-${idx}`} className="inline-flex items-center gap-3">
                          <Link
                            to={`/genres/${encodeURIComponent(genre)}`}
                            className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-rose-600 dark:hover:text-rose-400 underline-offset-4 hover:underline transition-colors"
                          >
                            {genre}
                          </Link>
                          {idx < manga.genres.length - 1 && (
                            <span className="text-zinc-300 dark:text-zinc-700" aria-hidden="true">
                              /
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 amoled:border-zinc-900">
                    <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-2">Synopsis</h2>
                    <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 whitespace-pre-line">
                      {manga.description || 'No synopsis available for this manga.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Chapter List */}
            <section className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
                    Chapters
                  </h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums mt-0.5">
                    {uniqueChapters.length} available chapters
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="search"
                    value={chapterQuery}
                    onChange={(e) => setChapterQuery(e.target.value)}
                    placeholder="Filter chapter..."
                    className="px-3 py-2 text-xs bg-white dark:bg-[#111114] amoled:bg-black text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-zinc-950 dark:focus:border-zinc-400 w-44"
                  />
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => void loadDetail({ refresh: true })}
                    aria-label="Check for new chapters"
                    title="Check for new chapters"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 amoled:bg-zinc-900 amoled:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">{refreshing ? 'Checking...' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortAsc((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 amoled:bg-zinc-900 amoled:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>{sortAsc ? 'Oldest First' : 'Newest First'}</span>
                  </button>
                </div>
              </div>

              {manga.chapterList.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
                  No chapters available for this title yet.
                </p>
              ) : filteredChapters.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400 py-8 text-center">
                  No chapters match your filter.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 amoled:divide-zinc-900 max-h-[540px] overflow-y-auto">
                  {filteredChapters.map((ch, idx) => {
                    const isCurrent = lastRead?.chapter_id === ch.id;
                    const isRead = isCurrent || readSet.has(ch.id);
                    return (
                      <div
                        key={`${ch.id}-${idx}`}
                        className="flex items-center gap-2 py-2.5 px-2 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-800/60 amoled:hover:bg-zinc-950 transition-colors group"
                      >
                        <button
                          type="button"
                          onClick={() => id && toggleChapterRead(id, ch.id)}
                          aria-label={isRead ? `Mark ${ch.name} as unread` : `Mark ${ch.name} as read`}
                          title={isRead ? 'Read — click to mark unread' : 'Unread — click to mark read'}
                          className={`p-1 rounded-full shrink-0 transition-colors cursor-pointer ${
                            isRead
                              ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                              : 'text-zinc-300 dark:text-zinc-600 hover:text-zinc-500 dark:hover:text-zinc-400'
                          }`}
                        >
                          {isRead ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Circle className="w-4 h-4" />
                          )}
                        </button>
                        <Link
                          to={`/read/${encodeURIComponent(manga.id)}/${encodeURIComponent(ch.id)}`}
                          className="flex-1 min-w-0 flex items-center justify-between gap-4"
                        >
                          <span
                            className={`text-sm font-medium truncate ${
                              isCurrent
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : isRead
                                  ? 'text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-300'
                                  : 'text-zinc-900 dark:text-zinc-100 group-hover:text-rose-600 dark:group-hover:text-rose-400'
                            }`}
                          >
                            {ch.name}
                          </span>
                          <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums shrink-0">
                            {ch.view} · {ch.createdAt}
                          </span>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}

              {manga.misnumberedChapters && manga.misnumberedChapters.length > 0 && (
                <details className="pt-4 border-t border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900">
                  <summary className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer select-none">
                    {manga.misnumberedChapters.length} likely misnumbered chapter
                    {manga.misnumberedChapters.length === 1 ? '' : 's'} from source (hidden from main list)
                  </summary>
                  <div className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800/80 amoled:divide-zinc-900">
                    {manga.misnumberedChapters.map((ch, idx) => (
                      <Link
                        key={`mis-${ch.id}-${idx}`}
                        to={`/read/${encodeURIComponent(manga.id)}/${encodeURIComponent(ch.id)}`}
                        className="flex items-center justify-between gap-4 py-2 px-2 rounded-lg text-xs text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <span className="truncate font-medium">{ch.name}</span>
                        <span className="font-mono-nums shrink-0">
                          {ch.view} · {ch.createdAt}
                        </span>
                      </Link>
                    ))}
                  </div>
                </details>
              )}
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
