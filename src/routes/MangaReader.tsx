import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, Minimize } from 'lucide-react';
import ReaderEndNav from '../components/reader/ReaderEndNav.tsx';
import ReaderTopBar from '../components/reader/ReaderTopBar.tsx';
import StripView from '../components/reader/StripView.tsx';
import SwipeView from '../components/reader/SwipeView.tsx';
import { preloadImage } from '../components/reader/readerUtils.ts';
import { useAutoScroll } from '../components/reader/useAutoScroll.ts';
import { useFullscreen } from '../components/reader/useFullscreen.ts';
import { useNextChapterGesture } from '../components/reader/useNextChapterGesture.ts';
import { useReaderShortcuts } from '../components/reader/useReaderShortcuts.ts';
import { useStripPageTracker } from '../components/reader/useStripPageTracker.ts';
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts';
import { mangaApi } from '../services/api.ts';
import useReaderPrefs, { type ReadingMode } from '../store/readerPrefs.ts';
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
  const isOnFirstPage =
    logicalPages.length > 0 && activePageIndex <= 0;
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
    prevPullProgress,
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
    isOnFirstPage,
    isOnLastPage,
    logicalPageCount: logicalPages.length,
    prevChapter,
    nextChapter,
    settingsOpen,
    zoom,
    resumePendingRef: pendingResumePageRef,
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
          if (item?.image) preloadImage(item.image);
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
        preloadImage(rawUrl);
      }
    }
  }, [isSwipeMode, loading, error, logicalPages, activePageIndex, images]);

  useReaderShortcuts({
    mode,
    isSwipeMode,
    autoScrollEnabled,
    loading,
    error,
    nextChapter,
    prevChapter,
    onChangePage: changePage,
    onGoToChapter: goToChapter,
    onToggleAutoScroll: toggleAutoScroll,
  });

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
          onModeChange={handleModeChange}
          currentPage={activePageIndex + 1}
          totalPages={totalPages}
          onJumpToPage={jumpToPage}
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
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
          <StripView
            images={images}
            widthClass={widthClass}
            zoom={zoom}
            failedPages={failedPages}
            stripContainerRef={stripContainerRef}
            resumeTargetPage={pendingResumePageRef.current}
            autoScrollEnabled={autoScrollEnabled}
            autoScroll={autoScroll}
            autoScrollSpeed={autoScrollSpeed}
            onToggleAutoScroll={toggleAutoScroll}
            onAutoScrollSpeedChange={setAutoScrollSpeed}
            onImageLoad={scheduleStripMeasure}
            onRetryPage={retryPage}
            onMarkPageFailed={markPageFailed}
          />
        ) : (
          <SwipeView
            images={images}
            group={logicalPages[activePageIndex] || []}
            activePageIndex={activePageIndex}
            mode={mode}
            widthClass={widthClass}
            fitMode={fitMode}
            zoom={zoom}
            isFullscreen={isFullscreen}
            failedPages={failedPages}
            onChangePage={changePage}
            onRetryPage={retryPage}
            onMarkPageFailed={markPageFailed}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
          />
        )}

        {!loading && !error && (
          <ReaderEndNav
            widthClass={widthClass}
            prevChapter={prevChapter}
            nextChapter={nextChapter}
            isSwipeMode={isSwipeMode}
            isFullscreen={isFullscreen}
            prevPullProgress={prevPullProgress}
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
