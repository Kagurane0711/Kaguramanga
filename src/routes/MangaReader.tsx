import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Minimize, Pause, Play } from 'lucide-react';
import ReaderEndNav from '../components/reader/ReaderEndNav.tsx';
import { AUTO_SCROLL_SPEEDS } from '../components/reader/ReaderSettingsPopover.tsx';
import ReaderTopBar from '../components/reader/ReaderTopBar.tsx';
import { useAutoScroll } from '../components/reader/useAutoScroll.ts';
import { useFullscreen } from '../components/reader/useFullscreen.ts';
import { useNextChapterGesture } from '../components/reader/useNextChapterGesture.ts';
import { useStripPageTracker } from '../components/reader/useStripPageTracker.ts';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import useReaderPrefs, {
  type AutoScrollSpeed,
  type ReadingMode,
} from '../store/readerPrefs.ts';
import useUsers from '../store/users.ts';
import type { ChapterDetailResponse } from '../types/manga.ts';

export default function MangaReader() {
  const { id, ch } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { recordProgress } = useUsers();
  const {
    mode,
    width,
    fitMode,
    zoom,
    autoScrollEnabled,
    autoScrollSpeed,
    setMode,
    setWidth,
    setFitMode,
    setZoom,
    resetZoom,
    setAutoScrollEnabled,
    setAutoScrollSpeed,
    markChapterRead,
  } = useReaderPrefs();

  const [chapterData, setChapterData] = useState<ChapterDetailResponse | null>(null);
  const [mangaImage, setMangaImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [failedPages, setFailedPages] = useState<Record<number, number>>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const pendingResumePageRef = useRef<number | null>(null);
  const lastSavedProgressKeyRef = useRef('');
  const nextChapterImgPreloadRef = useRef('');
  const isSwipeMode = mode === 'swipe_ltr' || mode === 'swipe_rtl';
  const pageParam = searchParams.get('page');

  useDocumentTitle(
    chapterData?.title
      ? chapterData.currentChapter
        ? `${chapterData.title} · ${chapterData.currentChapter}`
        : chapterData.title
      : 'Reader'
  );

  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreen({
    settingsOpen,
  });

  const { autoScroll, stopAutoScroll, toggleAutoScroll } = useAutoScroll({
    enabled: autoScrollEnabled,
    mode,
    speed: autoScrollSpeed,
    loading,
    error,
  });

  const images = chapterData?.images || [];

  const logicalPages = useMemo(() => {
    if (images.length === 0) return [] as number[][];
    const groups: number[][] = [];
    const byPage = new Map<number, number[]>();

    images.forEach((img, idx) => {
      const pageNum = typeof img.page === 'number' && img.page > 0 ? img.page : idx + 1;
      let bucket = byPage.get(pageNum);
      if (!bucket) {
        bucket = [];
        byPage.set(pageNum, bucket);
        groups.push(bucket);
      }
      bucket.push(idx);
    });
    return groups;
  }, [images]);

  const totalPages =
    chapterData?.totalPages && chapterData.totalPages > 0
      ? chapterData.totalPages
      : logicalPages.length;
  const activePageIndex =
    logicalPages.length > 0 ? Math.min(pageIndex, logicalPages.length - 1) : 0;
  const isOnLastPage =
    logicalPages.length > 0 && activePageIndex >= logicalPages.length - 1;

  const { stripContainerRef, scheduleStripMeasure } = useStripPageTracker({
    mode,
    loading,
    error,
    logicalPageCount: logicalPages.length,
    failedPages,
    setPageIndex,
    suppressMeasureRef: pendingResumePageRef,
  });

  const chapterOrder = useMemo(() => {
    const raw = chapterData?.chapterListIds || [];
    const seen = new Set<string>();
    return raw.filter((item) => {
      if (!item.id || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [chapterData]);
  const currentIdx = chapterOrder.findIndex((item) => item.id === ch);
  // chapterListIds is ordered newest -> oldest
  const nextChapter = currentIdx > 0 ? chapterOrder[currentIdx - 1] : null;
  const prevChapter =
    currentIdx >= 0 && currentIdx < chapterOrder.length - 1
      ? chapterOrder[currentIdx + 1]
      : null;

  const goToChapter = useCallback(
    (chapterId: string) => {
      if (!id) return;
      navigate(`/read/${encodeURIComponent(id)}/${encodeURIComponent(chapterId)}`);
    },
    [id, navigate]
  );

  const changePage = useCallback(
    (delta: number) => {
      if (logicalPages.length === 0) return;
      pendingResumePageRef.current = null;
      setPageIndex((prev) => {
        const clampedPrev = Math.min(logicalPages.length - 1, Math.max(0, prev));
        const next = Math.min(logicalPages.length - 1, Math.max(0, clampedPrev + delta));
        if (id && ch && chapterData && next !== clampedPrev) {
          lastSavedProgressKeyRef.current = `${id}:${ch}:${next}`;
          void recordProgress({
            manga_id: id,
            manga_title: chapterData.title,
            manga_image: mangaImage,
            chapter_id: ch,
            chapter_name: chapterData.currentChapter,
            page_index: next,
          });
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return next;
      });
    },
    [logicalPages.length, id, ch, chapterData, mangaImage, recordProgress]
  );

  const jumpToPage = useCallback(
    (pageNumber: number) => {
      const count = logicalPages.length || totalPages;
      if (count <= 0) return;
      const targetIdx = Math.max(0, Math.min(count - 1, Math.floor(pageNumber) - 1));
      pendingResumePageRef.current = null;
      setPageIndex(targetIdx);
      if (mode === 'strip') {
        const node = stripContainerRef.current?.querySelector<HTMLElement>(
          `[data-logical-page="${targetIdx}"]`
        );
        if (node) {
          const top = Math.max(0, node.getBoundingClientRect().top + window.scrollY - (isFullscreen ? 0 : 60));
          window.scrollTo({ top, behavior: 'smooth' });
        }
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (id && ch && chapterData) {
        lastSavedProgressKeyRef.current = `${id}:${ch}:${targetIdx}`;
        void recordProgress({
          manga_id: id,
          manga_title: chapterData.title,
          manga_image: mangaImage,
          chapter_id: ch,
          chapter_name: chapterData.currentChapter,
          page_index: targetIdx,
        });
      }
    },
    [logicalPages.length, totalPages, mode, stripContainerRef, isFullscreen, id, ch, chapterData, mangaImage, recordProgress]
  );

  const {
    nextPullProgress,
    resetGestureState,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  } = useNextChapterGesture({
    loading,
    error,
    mode,
    isSwipeMode,
    isOnLastPage,
    logicalPageCount: logicalPages.length,
    nextChapter,
    settingsOpen,
    zoom,
    onGoToChapter: goToChapter,
    onChangePage: changePage,
  });

  useEffect(() => {
    if (!id || !ch) return;
    let active = true;
    setLoading(true);
    setError(null);
    setPageIndex(0);
    setFailedPages({});
    stopAutoScroll();
    resetGestureState();
    preloadedUrlsRef.current.clear();
    nextChapterImgPreloadRef.current = '';

    const parsedParam = pageParam !== null ? Number(pageParam) : NaN;
    const savedHistory = useUsers
      .getState()
      .history.find((h) => h.manga_id === id && h.chapter_id === ch);
    const requestedIdx =
      Number.isInteger(parsedParam) && parsedParam >= 1
        ? parsedParam - 1
        : savedHistory && savedHistory.page_index > 0
          ? savedHistory.page_index
          : 0;

    mangaApi
      .getChapter(id, ch)
      .then((chapRes) => {
        if (!active) return;
        const pageSet = new Set<number>();
        (chapRes.data.images || []).forEach((img, idx) => {
          pageSet.add(typeof img.page === 'number' && img.page > 0 ? img.page : idx + 1);
        });
        const maxIdx = Math.max(0, pageSet.size - 1);
        const initialIdx = Math.max(0, Math.min(requestedIdx, maxIdx));

        setChapterData(chapRes.data);
        const cover = chapRes.data.mangaImage || '';
        setMangaImage(cover);
        setPageIndex(initialIdx);
        pendingResumePageRef.current = initialIdx > 0 ? initialIdx : null;
        if (initialIdx === 0) {
          window.scrollTo({ top: 0 });
        }
        markChapterRead(id, ch);
        lastSavedProgressKeyRef.current = `${id}:${ch}:${initialIdx}`;
        void recordProgress({
          manga_id: id,
          manga_title: chapRes.data.title,
          manga_image: cover,
          chapter_id: ch,
          chapter_name: chapRes.data.currentChapter,
          page_index: initialIdx,
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load chapter.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, ch, pageParam, recordProgress, markChapterRead, stopAutoScroll, resetGestureState]);

  // Restore scroll position to resumed logical page in Scroll mode
  useEffect(() => {
    if (loading || error || mode !== 'strip' || logicalPages.length === 0) return;
    const targetIdx = pendingResumePageRef.current;
    if (targetIdx === null || targetIdx <= 0) return;

    const alignToTarget = () => {
      const node = stripContainerRef.current?.querySelector<HTMLElement>(
        `[data-logical-page="${targetIdx}"]`
      );
      if (!node) return;
      const top = Math.max(
        0,
        node.getBoundingClientRect().top + window.scrollY - (isFullscreen ? 0 : 60)
      );
      window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
      setPageIndex(targetIdx);
    };

    const finishResume = () => {
      pendingResumePageRef.current = null;
      window.removeEventListener('wheel', finishResume);
      window.removeEventListener('touchstart', finishResume);
    };

    window.addEventListener('wheel', finishResume, { passive: true, once: true });
    window.addEventListener('touchstart', finishResume, { passive: true, once: true });

    const rafId = window.requestAnimationFrame(() => {
      alignToTarget();
    });
    const settleTimer = window.setTimeout(() => {
      if (pendingResumePageRef.current === targetIdx) {
        alignToTarget();
        finishResume();
      }
    }, 350);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      window.removeEventListener('wheel', finishResume);
      window.removeEventListener('touchstart', finishResume);
    };
  }, [loading, error, mode, logicalPages.length, stripContainerRef, isFullscreen]);

  // Debounced reading progress persistence in Scroll mode
  useEffect(() => {
    if (
      loading ||
      error ||
      mode !== 'strip' ||
      !id ||
      !ch ||
      !chapterData ||
      pendingResumePageRef.current !== null
    ) {
      return;
    }
    const progressKey = `${id}:${ch}:${activePageIndex}`;
    if (lastSavedProgressKeyRef.current === progressKey) return;

    const timer = window.setTimeout(() => {
      lastSavedProgressKeyRef.current = progressKey;
      void recordProgress({
        manga_id: id,
        manga_title: chapterData.title,
        manga_image: mangaImage,
        chapter_id: ch,
        chapter_name: chapterData.currentChapter,
        page_index: activePageIndex,
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [loading, error, mode, id, ch, chapterData, mangaImage, activePageIndex, recordProgress]);

  // Background-prefetch the next chapter metadata so switching chapters is instant
  useEffect(() => {
    if (!id || !nextChapter?.id || loading) return;
    mangaApi.prefetchChapter(id, nextChapter.id);
  }, [id, nextChapter?.id, loading]);

  // Preload the first 2 images of the next chapter when approaching the end
  useEffect(() => {
    if (!id || !nextChapter?.id || loading || error || logicalPages.length === 0) return;
    if (activePageIndex < Math.max(0, logicalPages.length - 3)) return;
    const key = `${id}:${nextChapter.id}`;
    if (nextChapterImgPreloadRef.current === key) return;
    nextChapterImgPreloadRef.current = key;

    void mangaApi
      .getChapter(id, nextChapter.id)
      .then(({ data }) => {
        for (const item of (data.images || []).slice(0, 2)) {
          if (!item?.image) continue;
          const img = new Image();
          img.decoding = 'async';
          img.referrerPolicy = 'no-referrer';
          img.src = item.image;
        }
      })
      .catch(() => {
        // Ignore background preload errors
      });
  }, [id, nextChapter?.id, loading, error, logicalPages.length, activePageIndex]);

  // Preload adjacent logical pages (next 2, previous 1) in Swipe mode for instant turns
  useEffect(() => {
    if (!isSwipeMode || loading || error || logicalPages.length === 0) return;
    const targets = [
      activePageIndex + 1,
      activePageIndex + 2,
      activePageIndex - 1,
    ].filter((idx) => idx >= 0 && idx < logicalPages.length);

    for (const targetPage of targets) {
      const indices = logicalPages[targetPage] || [];
      for (const imgIdx of indices) {
        const rawUrl = images[imgIdx]?.image;
        if (!rawUrl || preloadedUrlsRef.current.has(rawUrl)) continue;
        preloadedUrlsRef.current.add(rawUrl);
        const preload = new Image();
        preload.decoding = 'async';
        preload.referrerPolicy = 'no-referrer';
        preload.src = rawUrl;
      }
    }
  }, [isSwipeMode, loading, error, logicalPages, activePageIndex, images]);

  // Reader keyboard shortcuts: arrows (Swipe), N/P or [/] (chapters), Space (auto-scroll)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (isSwipeMode) {
        if (e.key === 'ArrowRight') {
          changePage(mode === 'swipe_rtl' ? -1 : 1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          changePage(mode === 'swipe_rtl' ? 1 : -1);
          return;
        }
      }

      if ((e.key === 'n' || e.key === 'N' || e.key === ']') && nextChapter) {
        goToChapter(nextChapter.id);
        return;
      }
      if ((e.key === 'p' || e.key === 'P' || e.key === '[') && prevChapter) {
        goToChapter(prevChapter.id);
        return;
      }
      if (e.key === ' ' && mode === 'strip' && autoScrollEnabled && !loading && !error) {
        e.preventDefault();
        toggleAutoScroll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    isSwipeMode,
    mode,
    changePage,
    nextChapter,
    prevChapter,
    goToChapter,
    autoScrollEnabled,
    loading,
    error,
    toggleAutoScroll,
  ]);

  const handleModeChange = useCallback(
    (nextMode: ReadingMode) => {
      setMode(nextMode);
      if (nextMode !== 'strip') {
        stopAutoScroll();
        window.scrollTo({ top: 0 });
      }
    },
    [setMode, stopAutoScroll]
  );

  const widthClass = useMemo(() => {
    if (width === 'compact') return 'max-w-xl';
    if (width === 'wide') return 'max-w-5xl';
    if (width === 'full') return 'max-w-none';
    return 'max-w-3xl';
  }, [width]);

  const retryPage = useCallback((idx: number) => {
    setFailedPages((prev) => ({
      ...prev,
      [idx]: Math.abs(prev[idx] || 0) + 1,
    }));
  }, []);

  const markPageFailed = useCallback((idx: number) => {
    setFailedPages((prev) => ({
      ...prev,
      [idx]: -(Math.abs(prev[idx] || 0) + 1),
    }));
  }, []);

  const getPageSrc = (rawSrc: string, idx: number) => {
    const attempt = failedPages[idx] || 0;
    if (attempt <= 0) return rawSrc;
    const sep = rawSrc.includes('?') ? '&' : '?';
    return `${rawSrc}${sep}retry=${attempt}`;
  };

  const handleToggleFullscreen = useCallback(() => {
    setSettingsOpen(false);
    toggleFullscreen();
  }, [toggleFullscreen]);

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      {!isFullscreen ? (
        <ReaderTopBar
          mangaId={id}
          chapterId={ch}
          title={chapterData?.title}
          currentChapter={chapterData?.currentChapter}
          chapterOrder={chapterOrder}
          onGoToChapter={goToChapter}
          settingsOpen={settingsOpen}
          onToggleSettings={() => setSettingsOpen((prev) => !prev)}
          onCloseSettings={() => setSettingsOpen(false)}
          mode={mode}
          onModeChange={handleModeChange}
          width={width}
          onWidthChange={setWidth}
          fitMode={fitMode}
          onFitModeChange={setFitMode}
          zoom={zoom}
          onZoomChange={setZoom}
          onResetZoom={resetZoom}
          currentPage={activePageIndex + 1}
          totalPages={totalPages}
          onJumpToPage={jumpToPage}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          autoScrollEnabled={autoScrollEnabled}
          onAutoScrollEnabledChange={setAutoScrollEnabled}
          autoScrollSpeed={autoScrollSpeed}
          onAutoScrollSpeedChange={setAutoScrollSpeed}
        />
      ) : (
        <button
          type="button"
          onClick={exitFullscreen}
          aria-label="Exit fullscreen"
          title="Exit fullscreen (F or Esc)"
          className="fixed top-3 right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full bg-white/85 dark:bg-[#18181b]/85 amoled:bg-black/85 hover:bg-white dark:hover:bg-[#18181b] amoled:hover:bg-black text-zinc-800 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-700/80 amoled:border-zinc-800 backdrop-blur shadow-lg opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
        >
          <Minimize className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Exit</span>
        </button>
      )}

      <main
        className={`flex-1 flex flex-col items-center ${
          isFullscreen
            ? `px-0 py-0${isSwipeMode ? ' justify-center' : ''}`
            : 'px-2 sm:px-4 py-6'
        }`}
      >
        {loading ? (
          <div className="py-24 flex flex-col items-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-zinc-300 dark:border-zinc-700 amoled:border-zinc-800 border-t-rose-500 animate-spin" />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">Loading chapter pages...</p>
          </div>
        ) : error ? (
          <div className="my-16 max-w-md w-full bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-8 text-center space-y-4">
            <p className="text-sm text-zinc-700 dark:text-zinc-200">{error}</p>
            <Link
              to={id ? `/manga/${encodeURIComponent(id)}` : '/'}
              className="inline-block px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors"
            >
              Back to Series
            </Link>
          </div>
        ) : images.length === 0 ? (
          <div className="my-16 max-w-md w-full bg-white dark:bg-[#18181b] amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-2xl p-8 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-zinc-400 dark:text-zinc-500 mx-auto" />
            <p className="text-sm text-zinc-600 dark:text-zinc-300">
              No internal images available for this chapter.
            </p>
            <Link
              to={id ? `/manga/${encodeURIComponent(id)}` : '/'}
              className="inline-block px-4 py-2 text-xs font-semibold bg-zinc-950 hover:bg-rose-600 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 rounded-lg transition-colors"
            >
              Choose Another Chapter
            </Link>
          </div>
        ) : mode === 'strip' ? (
          <div className={`w-full ${widthClass} flex flex-col items-center`}>
            <div
              ref={stripContainerRef}
              className="w-full flex flex-col items-center transition-[width] duration-150"
              style={zoom !== 1 ? { width: `${Math.round(zoom * 100)}%`, maxWidth: '100%' } : undefined}
            >
              {images.map((img, idx) => {
                const logicalIdx = Math.max(
                  0,
                  (typeof img.page === 'number' && img.page > 0 ? img.page : idx + 1) - 1
                );
                return (failedPages[idx] || 0) < 0 ? (
                  <div
                    key={`${img.image}-${idx}-err`}
                    data-logical-page={logicalIdx}
                    className="w-full py-16 bg-white dark:bg-[#18181b] amoled:bg-[#0a0a0c] border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 flex flex-col items-center justify-center gap-3 text-center"
                  >
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Page {logicalIdx + 1} failed to load from upstream CDN.
                    </p>
                    <button
                      type="button"
                      onClick={() => retryPage(idx)}
                      className="px-3 py-1.5 text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-white dark:border-zinc-700 amoled:bg-zinc-900 amoled:border-zinc-800 rounded-lg transition-colors"
                    >
                      Retry Page {logicalIdx + 1}
                    </button>
                  </div>
                ) : (
                  <img
                    key={`${img.image}-${idx}-${failedPages[idx] || 0}`}
                    data-logical-page={logicalIdx}
                    src={getPageSrc(img.image, idx)}
                    alt={img.title || `Page ${logicalIdx + 1}`}
                    width={img.width}
                    height={img.height}
                    style={
                      img.width && img.height
                        ? { aspectRatio: `${img.width} / ${img.height}` }
                        : undefined
                    }
                    loading={
                      idx < 4 ||
                      (pendingResumePageRef.current !== null &&
                        Math.abs(logicalIdx - pendingResumePageRef.current) <= 1)
                        ? 'eager'
                        : 'lazy'
                    }
                    decoding="async"
                    fetchPriority={idx === 0 ? 'high' : undefined}
                    referrerPolicy="no-referrer"
                    onLoad={scheduleStripMeasure}
                    onError={() => markPageFailed(idx)}
                    className="w-full h-auto block select-none bg-zinc-100 dark:bg-zinc-900 amoled:bg-black"
                  />
                );
              })}
            </div>

            {autoScrollEnabled && (
              <div className="fixed bottom-4 right-4 z-30 flex items-center gap-1.5 bg-white/95 dark:bg-[#18181b]/95 amoled:bg-black/95 backdrop-blur border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 rounded-full px-2.5 py-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={toggleAutoScroll}
                  aria-label={autoScroll ? 'Pause auto-scroll' : 'Start auto-scroll'}
                  title={autoScroll ? 'Pause auto-scroll' : 'Start auto-scroll'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    autoScroll
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700'
                  }`}
                >
                  {autoScroll ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{autoScroll ? 'Pause' : 'Auto'}</span>
                </button>
                <select
                  value={autoScrollSpeed}
                  onChange={(e) => setAutoScrollSpeed(Number(e.target.value) as AutoScrollSpeed)}
                  aria-label="Auto-scroll speed"
                  className="px-1.5 py-1 text-[11px] font-mono-nums font-semibold bg-transparent text-zinc-700 dark:text-zinc-200 focus:outline-none cursor-pointer"
                >
                  {AUTO_SCROLL_SPEEDS.map((spd) => (
                    <option key={spd} value={spd} className="bg-white dark:bg-zinc-900">
                      {spd}x
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <div
            className={`w-full ${
              isFullscreen &&
              fitMode === 'height' &&
              (logicalPages[activePageIndex]?.length ?? 0) <= 1
                ? 'max-w-none'
                : widthClass
            } flex flex-col items-center gap-4`}
          >
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchCancel}
              className={`relative w-full shrink-0 bg-zinc-100 dark:bg-zinc-900 amoled:bg-black touch-pan-y ${
                isFullscreen
                  ? ''
                  : 'border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-lg'
              } ${zoom > 1 ? 'overflow-x-auto overflow-y-hidden' : 'overflow-hidden'}`}
            >
              {(() => {
                const group = logicalPages[activePageIndex] || [];
                const isMultiSlice = group.length > 1;
                return (
                  <div
                    className={isMultiSlice ? 'flex flex-col items-center w-full' : 'w-full'}
                    style={
                      isMultiSlice && zoom !== 1
                        ? { width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }
                        : undefined
                    }
                  >
                    {group.map((imgIdx) => {
                      const imgItem = images[imgIdx];
                      if ((failedPages[imgIdx] || 0) < 0) {
                        return (
                          <div
                            key={`${imgItem?.image || imgIdx}-${imgIdx}-err`}
                            className="w-full py-24 flex flex-col items-center justify-center gap-3 text-center"
                          >
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              Page {activePageIndex + 1} failed to load from upstream CDN.
                            </p>
                            <button
                              type="button"
                              onClick={() => retryPage(imgIdx)}
                              className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-zinc-100 text-zinc-900 border border-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-white dark:border-zinc-700 amoled:bg-zinc-900 amoled:border-zinc-800 rounded-lg transition-colors"
                            >
                              Retry Page {activePageIndex + 1}
                            </button>
                          </div>
                        );
                      }
                      return (
                        <img
                          key={`${imgItem?.image}-${imgIdx}-${failedPages[imgIdx] || 0}`}
                          src={imgItem?.image ? getPageSrc(imgItem.image, imgIdx) : ''}
                          alt={imgItem?.title || `Page ${activePageIndex + 1}`}
                          width={imgItem?.width}
                          height={imgItem?.height}
                          decoding="async"
                          fetchPriority="high"
                          referrerPolicy="no-referrer"
                          onError={() => markPageFailed(imgIdx)}
                          style={
                            !isMultiSlice && zoom !== 1
                              ? { width: `${Math.round(zoom * 100)}%`, maxWidth: 'none' }
                              : undefined
                          }
                          className={
                            isMultiSlice
                              ? 'block w-full h-auto select-none'
                              : fitMode === 'width' || zoom !== 1
                                ? 'block mx-auto w-full h-auto select-none'
                                : isFullscreen
                                  ? 'block mx-auto w-auto max-w-full max-h-[100dvh] h-auto object-contain select-none'
                                  : 'block mx-auto w-auto max-w-full max-h-[85vh] h-auto object-contain select-none'
                          }
                        />
                      );
                    })}
                  </div>
                );
              })()}
              <button
                type="button"
                aria-label={mode === 'swipe_rtl' ? 'Next page' : 'Previous page'}
                onClick={() => changePage(mode === 'swipe_rtl' ? 1 : -1)}
                className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize focus:outline-none"
              />
              <button
                type="button"
                aria-label={mode === 'swipe_rtl' ? 'Previous page' : 'Next page'}
                onClick={() => changePage(mode === 'swipe_rtl' ? -1 : 1)}
                className="absolute inset-y-0 right-0 w-1/3 cursor-e-resize focus:outline-none"
              />
            </div>
          </div>
        )}

        {!loading && !error && (
          <ReaderEndNav
            widthClass={widthClass}
            prevChapter={prevChapter}
            nextChapter={nextChapter}
            isSwipeMode={isSwipeMode}
            isFullscreen={isFullscreen}
            nextPullProgress={nextPullProgress}
            activePageIndex={activePageIndex}
            totalPages={totalPages}
            onGoToChapter={goToChapter}
          />
        )}
      </main>
    </div>
  );
}
