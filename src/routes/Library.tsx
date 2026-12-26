import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Download, Search, Trash2, Upload } from 'lucide-react';
import { toast } from 'react-toastify';
import Navbar from '../components/Navbar.tsx';
import Footer from '../components/Footer.tsx';
import DeleteAccountModal from '../components/DeleteAccountModal.tsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import useLoginModal from '../store/loginModal.ts';
import useReaderPrefs, { SHELF_LABELS, type ReadingShelf } from '../store/readerPrefs.ts';
import useUsers from '../store/users.ts';

type ShelfFilter = 'all' | ReadingShelf;
type LibrarySort = 'recent' | 'last_read' | 'title';

export default function Library() {
  useDocumentTitle('Library');
  const navigate = useNavigate();
  const {
    user,
    bookmarks,
    history,
    ensureAuthLoaded,
    toggleBookmark,
    importGuestLibrary,
    signOut,
    deleteAccount,
  } = useUsers();
  const { shelves, readChapters, setShelf, importLibraryPrefs } = useReaderPrefs();
  const openLoginModal = useLoginModal((state) => state.openLoginModal);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [shelfFilter, setShelfFilter] = useState<ShelfFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<LibrarySort>('recent');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void ensureAuthLoaded().catch(() => {});
  }, [ensureAuthLoaded]);

  const lastReadByManga = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of history) {
      map.set(item.manga_id, item.updated_at);
    }
    return map;
  }, [history]);

  const shelfCounts = useMemo(() => {
    const counts: Record<ShelfFilter, number> = {
      all: bookmarks.length,
      reading: 0,
      plan_to_read: 0,
      completed: 0,
      dropped: 0,
    };
    for (const bm of bookmarks) {
      const shelf: ReadingShelf = shelves[bm.manga_id] || 'reading';
      counts[shelf] += 1;
    }
    return counts;
  }, [bookmarks, shelves]);

  const filteredBookmarks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = bookmarks.filter((bm) => {
      const shelf: ReadingShelf = shelves[bm.manga_id] || 'reading';
      if (shelfFilter !== 'all' && shelf !== shelfFilter) return false;
      if (q && !bm.title.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'last_read') {
        const aRead = lastReadByManga.get(a.manga_id) || '';
        const bRead = lastReadByManga.get(b.manga_id) || '';
        if (aRead !== bRead) return bRead.localeCompare(aRead);
      }
      return b.created_at.localeCompare(a.created_at);
    });
  }, [bookmarks, shelves, shelfFilter, searchQuery, sortBy, lastReadByManga]);

  const handleRemoveBookmark = async (mangaId: string, title: string) => {
    await toggleBookmark({ manga_id: mangaId, title, image: '' });
    toast.info(`Removed "${title}" from library.`);
  };

  const handleExportBackup = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks,
      history,
      shelves,
      readChapters,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kagura-library-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success('Library backup downloaded.');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Backup file is too large (max 2 MB).');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        toast.error('Invalid library backup format.');
        return;
      }
      const data = parsed as Record<string, unknown>;
      importLibraryPrefs({
        shelves:
          data.shelves && typeof data.shelves === 'object' && !Array.isArray(data.shelves)
            ? (data.shelves as Record<string, unknown>)
            : undefined,
        readChapters:
          data.readChapters &&
          typeof data.readChapters === 'object' &&
          !Array.isArray(data.readChapters)
            ? (data.readChapters as Record<string, unknown>)
            : undefined,
      });
      const result = importGuestLibrary({
        bookmarks: Array.isArray(data.bookmarks) ? data.bookmarks : undefined,
        history: Array.isArray(data.history) ? data.history : undefined,
      });
      if (result.skippedRemote) {
        toast.info('Imported local shelves and read chapters. Synced account items were kept.');
      } else {
        toast.success(
          `Imported ${result.bookmarksAdded} saved series and ${result.historyAdded} history entries.`
        );
      }
    } catch {
      toast.error('Could not read backup JSON file.');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    toast.info('Signed out.');
    navigate('/');
  };

  const handleDeleteAccount = async () => {
    await deleteAccount();
    setDeleteModalOpen(false);
    toast.success('Your account and all synced data have been permanently deleted.');
    navigate('/');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        {/* Account Banner */}
        <section className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
          <div>
            <h1 className="font-display text-2xl font-bold text-zinc-950 dark:text-zinc-50">
              {user ? `${user.given_name} ${user.family_name}`.trim() : 'Your Reading Library'}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              {user
                ? `${user.email} · Synced to your account`
                : 'Stored locally in your browser. Sign in to sync bookmarks across sessions.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 hover:border-zinc-950 dark:hover:border-zinc-400 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-900 amoled:bg-black border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 hover:border-zinc-950 dark:hover:border-zinc-400 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Import</span>
            </button>
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-4 py-2 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 amoled:bg-zinc-900 amoled:hover:bg-zinc-800 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
                >
                  Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50/70 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-950/60 border border-rose-200 dark:border-rose-900/70 rounded-lg whitespace-nowrap transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Account</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={openLoginModal}
                className="px-4 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-rose-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-rose-600 dark:hover:text-white rounded-lg whitespace-nowrap transition-colors cursor-pointer"
              >
                Sign In to Sync
              </button>
            )}
          </div>
        </section>

        {/* Continue Reading History */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
              Continue Reading
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
              {history.length} recent
            </span>
          </div>

          {history.length === 0 ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-10 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No reading history yet. Open any chapter to track your progress automatically.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {history.map((item) => (
                <Link
                  key={item.manga_id}
                  to={`/read/${encodeURIComponent(item.manga_id)}/${encodeURIComponent(item.chapter_id)}${
                    item.page_index > 0 ? `?page=${item.page_index + 1}` : ''
                  }`}
                  className="flex items-center gap-4 bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-3.5 hover:border-zinc-400 dark:hover:border-zinc-600 amoled:hover:border-zinc-700 transition-colors group"
                >
                  <div className="w-16 h-22 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-900 amoled:bg-[#0e0e11] shrink-0">
                    {item.manga_image ? (
                      <img
                        src={item.manga_image}
                        alt={item.manga_title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                        <BookOpen className="w-5 h-5 text-zinc-400" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 truncate">
                      {item.manga_title}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-300 truncate">{item.chapter_name}</p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 font-mono-nums">
                      {item.page_index > 0
                        ? `Page ${item.page_index + 1} · Resume →`
                        : 'Resume reading →'}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Saved Bookmarks */}
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 pb-3">
            <div className="flex items-baseline gap-3">
              <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-zinc-50">
                Saved Manga
              </h2>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono-nums">
                {filteredBookmarks.length} of {bookmarks.length}
              </span>
            </div>

            {bookmarks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter library..."
                    aria-label="Filter saved manga"
                    className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#111114] amoled:bg-black text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-rose-500 w-44"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LibrarySort)}
                  aria-label="Sort saved manga"
                  className="px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#111114] amoled:bg-black text-zinc-800 dark:text-zinc-200 border border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-rose-500 cursor-pointer"
                >
                  <option value="recent">Recently Saved</option>
                  <option value="last_read">Last Read</option>
                  <option value="title">Title (A–Z)</option>
                </select>
              </div>
            )}
          </div>

          {bookmarks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'reading', 'plan_to_read', 'completed', 'dropped'] as ShelfFilter[]).map(
                (key) => {
                  const active = shelfFilter === key;
                  const label = key === 'all' ? 'All' : SHELF_LABELS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setShelfFilter(key)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors cursor-pointer ${
                        active
                          ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                          : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 dark:bg-[#18181b] dark:text-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-600 amoled:bg-black'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-mono-nums text-[10px] opacity-75">
                        {shelfCounts[key]}
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          )}

          {bookmarks.length === 0 ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Your saved library is empty.
              </p>
              <Link
                to="/"
                className="inline-block text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
              >
                Browse manga catalog &rarr;
              </Link>
            </div>
          ) : filteredBookmarks.length === 0 ? (
            <div className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl p-10 text-center">
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                No saved titles match your current shelf or filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {filteredBookmarks.map((bm) => {
                const shelf: ReadingShelf = shelves[bm.manga_id] || 'reading';
                return (
                  <div
                    key={bm.manga_id}
                    className="bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-xl overflow-hidden flex flex-col transition-colors"
                  >
                    <Link
                      to={`/manga/${encodeURIComponent(bm.manga_id)}`}
                      className="aspect-[3/4] bg-zinc-100 dark:bg-zinc-900 amoled:bg-[#0e0e11] overflow-hidden block"
                    >
                      {bm.image ? (
                        <img
                          src={bm.image}
                          alt={bm.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                        />
                      ) : (
                        <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                          <BookOpen className="w-6 h-6 text-zinc-400" />
                        </div>
                      )}
                    </Link>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <Link
                        to={`/manga/${encodeURIComponent(bm.manga_id)}`}
                        className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-100 hover:text-rose-600 dark:hover:text-rose-400 line-clamp-2"
                      >
                        {bm.title}
                      </Link>
                      <div className="space-y-2">
                        <select
                          value={shelf}
                          onChange={(e) => setShelf(bm.manga_id, e.target.value as ReadingShelf)}
                          aria-label={`Shelf for ${bm.title}`}
                          className="w-full px-2 py-1 text-[11px] font-medium bg-zinc-50 dark:bg-zinc-900 amoled:bg-black text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 rounded-md focus:outline-none focus:border-rose-500 cursor-pointer"
                        >
                          {(Object.keys(SHELF_LABELS) as ReadingShelf[]).map((key) => (
                            <option key={key} value={key}>
                              {SHELF_LABELS[key]}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center justify-between pt-1.5 border-t border-zinc-100 dark:border-zinc-800 amoled:border-zinc-900">
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono-nums">
                            {bm.latest_chapter || 'Saved'}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${bm.title}`}
                            onClick={() => void handleRemoveBookmark(bm.manga_id, bm.title)}
                            className="p-1 text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Footer />

      <DeleteAccountModal
        open={deleteModalOpen}
        email={user?.email || ''}
        bookmarksCount={bookmarks.length}
        historyCount={history.length}
        onClose={() => setDeleteModalOpen(false)}
        onConfirmDelete={handleDeleteAccount}
      />
    </div>
  );
}
