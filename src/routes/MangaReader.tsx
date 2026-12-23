import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  ScrollText,
  Settings,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { mangaApi } from '../services/api.ts';
import ThemeToggle from '../components/ThemeToggle.tsx';
import useReaderPrefs, {
  type AutoScrollSpeed,
  type PageWidth,
  type ReadingMode,
} from '../store/readerPrefs.ts';
import useUsers from '../store/users.ts';
import type { ChapterDetailResponse } from '../types/manga.ts';

const AUTO_SCROLL_SPEEDS: readonly AutoScrollSpeed[] = [1, 2, 3, 4, 5];
const SCROLL_WHEEL_THRESHOLD = 420;
const WHEEL_RESET_MS = 1200;
const TOUCH_PULL_UP_THRESHOLD = 110;
const SWIPE_NEXT_CHAPTER_THRESHOLD = 85;
const BOTTOM_SETTLE_MS = 200;

export default function MangaReader() {
  const { id, ch } = useParams();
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
  const [autoScroll, setAutoScroll] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [nextPullProgress, setNextPullProgress] = useState(0);
  const scrollRafRef = useRef<number | null>(null);
  const scrollRemainderRef = useRef(0);
  const stripContainerRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const advancingRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const bottomReachedAtRef = useRef<number | null>(null);
  const stripTouchStartRef = useRef<{ y: number; atBottom: boolean } | null>(null);
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const isSwipeMode = mode === 'swipe_ltr' || mode === 'swipe_rtl';

  useEffect(() => {
    if (!id || !ch) return;
    let active = true;
    setLoading(true);
    setError(null);
    setPageIndex(0);
    setFailedPages({});
    setAutoScroll(false);
    setNextPullProgress(0);
    advancingRef.current = false;
    wheelAccumRef.current = 0;
    bottomReachedAtRef.current = null;
    stripTouchStartRef.current = null;
    preloadedUrlsRef.current.clear();
    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = null;
    }

    mangaApi
      .getChapter(id, ch)
      .then((chapRes) => {
        if (!active) return;
        setChapterData(chapRes.data);
        const cover = chapRes.data.mangaImage || '';
        setMangaImage(cover);
        window.scrollTo({ top: 0 });
        markChapterRead(id, ch);
        void recordProgress({
          manga_id: id,
          manga_title: chapRes.data.title,
          manga_image: cover,
          chapter_id: ch,
          chapter_name: chapRes.data.currentChapter,
          page_index: 0,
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
  }, [id, ch, recordProgress, markChapterRead]);

  // Stop active auto-scrolling immediately if disabled in Settings
  useEffect(() => {
    if (!autoScrollEnabled && autoScroll) {
      setAutoScroll(false);
    }
  }, [autoScrollEnabled, autoScroll]);

  // Smooth auto-scroll loop for vertical strip / manhwa mode
  useEffect(() => {
    if (!autoScroll || !autoScrollEnabled || mode !== 'strip' || loading || error) {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      return;
    }

    let lastTime = performance.now();
    const pxPerSecond = autoScrollSpeed * 42;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY >= maxScroll - 2) {
        setAutoScroll(false);
        return;
      }

      const delta = pxPerSecond * dt + scrollRemainderRef.current;
      const wholePx = Math.floor(delta);
      scrollRemainderRef.current = delta - wholePx;
      if (wholePx > 0) {
        window.scrollBy({ top: wholePx, behavior: 'auto' });
      }
      scrollRafRef.current = requestAnimationFrame(tick);
    };

    scrollRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [autoScroll, autoScrollEnabled, mode, autoScrollSpeed, loading, error]);

  // Close settings popover on outside click or Escape
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  // Pause auto-scroll if user switches tab
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') {
        setAutoScroll(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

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

  const totalPages = chapterData?.totalPages && chapterData.totalPages > 0
    ? chapterData.totalPages
    : logicalPages.length;
  const activePageIndex =
    logicalPages.length > 0 ? Math.min(pageIndex, logicalPages.length - 1) : 0;
  const measureRafRef = useRef<number | null>(null);

  const measureCurrentStripPage = useCallback(() => {
    if (mode !== 'strip' || logicalPages.length === 0) return;
    const container = stripContainerRef.current;
    if (!container) return;

    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY <= 2) {
      setPageIndex((prev) => (prev === 0 ? prev : 0));
      return;
    }
    if (maxScroll > 0 && window.scrollY >= maxScroll - 4) {
      const lastIdx = logicalPages.length - 1;
      setPageIndex((prev) => (prev === lastIdx ? prev : lastIdx));
      return;
    }

    const nodes = container.querySelectorAll<HTMLElement>('[data-logical-page]');
    const spans = new Map<number, { top: number; bottom: number }>();

    for (const node of nodes) {
      const rect = node.getBoundingClientRect();
      if (rect.height <= 0) continue;
      const logicalIdx = Number(node.dataset.logicalPage);
      if (!Number.isInteger(logicalIdx)) continue;
      const existing = spans.get(logicalIdx);
      if (!existing) {
        spans.set(logicalIdx, { top: rect.top, bottom: rect.bottom });
      } else {
        existing.top = Math.min(existing.top, rect.top);
        existing.bottom = Math.max(existing.bottom, rect.bottom);
      }
    }

    if (spans.size === 0) return;

    const anchorY = window.innerHeight * 0.45;
    let matched: number | null = null;
    let lastAbove: number | null = null;

    const ordered = Array.from(spans.entries()).sort((a, b) => a[0] - b[0]);
    for (const [logicalIdx, span] of ordered) {
      if (span.top <= anchorY && span.bottom >= anchorY) {
        matched = logicalIdx;
        break;
      }
      if (span.top <= anchorY) {
        lastAbove = logicalIdx;
      }
    }

    const nextIdx = matched ?? lastAbove ?? ordered[0][0];
    setPageIndex((prev) => (prev === nextIdx ? prev : nextIdx));
  }, [mode, logicalPages.length]);

  const scheduleStripMeasure = useCallback(() => {
    if (measureRafRef.current !== null) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = null;
      measureCurrentStripPage();
    });
  }, [measureCurrentStripPage]);

  // Track the currently visible logical page while scrolling in vertical strip mode
  useEffect(() => {
    if (mode !== 'strip' || loading || error || logicalPages.length === 0) return;
    scheduleStripMeasure();

    window.addEventListener('scroll', scheduleStripMeasure, { passive: true });
    window.addEventListener('resize', scheduleStripMeasure, { passive: true });
    return () => {
      window.removeEventListener('scroll', scheduleStripMeasure);
      window.removeEventListener('resize', scheduleStripMeasure);
      if (measureRafRef.current !== null) {
        cancelAnimationFrame(measureRafRef.current);
        measureRafRef.current = null;
      }
    };
  }, [mode, loading, error, logicalPages.length, failedPages, scheduleStripMeasure]);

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

  // Background-prefetch the next chapter so clicking "Next Chapter" is instant
  useEffect(() => {
    if (!id || !nextChapter?.id || loading) return;
    mangaApi.prefetchChapter(id, nextChapter.id);
  }, [id, nextChapter?.id, loading]);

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

  const goToChapter = useCallback(
    (chapterId: string) => {
      if (!id) return;
      navigate(`/read/${encodeURIComponent(id)}/${encodeURIComponent(chapterId)}`);
    },
    [id, navigate]
  );

  const isOnLastPage =
    logicalPages.length > 0 && activePageIndex >= logicalPages.length - 1;

  const resetNextPull = useCallback(() => {
    wheelAccumRef.current = 0;
    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = null;
    }
    setNextPullProgress((prev) => (prev === 0 ? prev : 0));
  }, []);

  const goToNextChapter = useCallback(() => {
    if (!nextChapter || advancingRef.current) return;
    advancingRef.current = true;
    resetNextPull();
    goToChapter(nextChapter.id);
  }, [nextChapter, goToChapter, resetNextPull]);

  // Reset pull state if user leaves the last page, switches modes, or opens Settings
  useEffect(() => {
    if (!isOnLastPage || !nextChapter || settingsOpen) {
      resetNextPull();
      bottomReachedAtRef.current = null;
    }
  }, [isOnLastPage, nextChapter, settingsOpen, mode, resetNextPull]);

  // Scroll/pull-up past the bottom of the last page to advance to the next chapter
  useEffect(() => {
    if (loading || error || !nextChapter || settingsOpen || logicalPages.length === 0) {
      return;
    }

    const isAtBottom = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      return maxScroll <= 8 || window.scrollY >= maxScroll - 8;
    };

    const onScrollCheck = () => {
      if (isAtBottom()) {
        if (bottomReachedAtRef.current === null) {
          bottomReachedAtRef.current = Date.now();
        }
      } else {
        bottomReachedAtRef.current = null;
        if (wheelAccumRef.current > 0) {
          resetNextPull();
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (advancingRef.current) return;
      if (isSwipeMode && !isOnLastPage) return;

      const deltaY =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * window.innerHeight
            : e.deltaY;

      if (deltaY < 0) {
        if (wheelAccumRef.current > 0) {
          resetNextPull();
        }
        return;
      }
      if (deltaY === 0) return;

      if (!isAtBottom()) {
        bottomReachedAtRef.current = null;
        return;
      }

      const now = Date.now();
      if (bottomReachedAtRef.current === null) {
        bottomReachedAtRef.current = now;
        return;
      }
      if (now - bottomReachedAtRef.current < BOTTOM_SETTLE_MS) {
        return;
      }

      wheelAccumRef.current = Math.min(SCROLL_WHEEL_THRESHOLD, wheelAccumRef.current + deltaY);
      const progress = wheelAccumRef.current / SCROLL_WHEEL_THRESHOLD;
      setNextPullProgress(progress);

      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelResetTimerRef.current = null;
        setNextPullProgress(0);
      }, WHEEL_RESET_MS);

      if (wheelAccumRef.current >= SCROLL_WHEEL_THRESHOLD) {
        goToNextChapter();
      }
    };

    const onStripTouchStart = (e: TouchEvent) => {
      if (mode !== 'strip' || e.touches.length !== 1) return;
      const touch = e.touches[0];
      stripTouchStartRef.current = {
        y: touch.clientY,
        atBottom: isAtBottom(),
      };
    };

    const onStripTouchMove = (e: TouchEvent) => {
      if (mode !== 'strip' || advancingRef.current || e.touches.length !== 1) return;
      const start = stripTouchStartRef.current;
      if (!start || !start.atBottom) return;
      if (!isAtBottom()) {
        stripTouchStartRef.current = { y: start.y, atBottom: false };
        setNextPullProgress(0);
        return;
      }
      const dy = start.y - e.touches[0].clientY;
      if (dy <= 12) {
        setNextPullProgress(0);
        return;
      }
      setNextPullProgress(Math.min(1, (dy - 12) / TOUCH_PULL_UP_THRESHOLD));
    };

    const onStripTouchEnd = (e: TouchEvent) => {
      if (mode !== 'strip') return;
      const start = stripTouchStartRef.current;
      stripTouchStartRef.current = null;
      const touch = e.changedTouches[0];
      if (!start || !start.atBottom || !touch) {
        setNextPullProgress(0);
        return;
      }
      const dy = start.y - touch.clientY;
      if (dy - 12 >= TOUCH_PULL_UP_THRESHOLD && isAtBottom()) {
        goToNextChapter();
      } else {
        setNextPullProgress(0);
      }
    };

    const onStripTouchCancel = () => {
      stripTouchStartRef.current = null;
      setNextPullProgress(0);
    };

    // Initialize bottom timestamp if already at bottom (e.g. very short page)
    onScrollCheck();

    window.addEventListener('scroll', onScrollCheck, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('touchstart', onStripTouchStart, { passive: true });
    window.addEventListener('touchmove', onStripTouchMove, { passive: true });
    window.addEventListener('touchend', onStripTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onStripTouchCancel, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScrollCheck);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onStripTouchStart);
      window.removeEventListener('touchmove', onStripTouchMove);
      window.removeEventListener('touchend', onStripTouchEnd);
      window.removeEventListener('touchcancel', onStripTouchCancel);
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
        wheelResetTimerRef.current = null;
      }
    };
  }, [
    loading,
    error,
    nextChapter,
    settingsOpen,
    logicalPages.length,
    mode,
    isSwipeMode,
    isOnLastPage,
    resetNextPull,
    goToNextChapter,
  ]);

  const changePage = useCallback(
    (delta: number) => {
      if (logicalPages.length === 0) return;
      setPageIndex((prev) => {
        const clampedPrev = Math.min(logicalPages.length - 1, Math.max(0, prev));
        const next = Math.min(logicalPages.length - 1, Math.max(0, clampedPrev + delta));
        if (id && ch && chapterData && next !== clampedPrev) {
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

  useEffect(() => {
    if (!isSwipeMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') changePage(mode === 'swipe_rtl' ? -1 : 1);
      if (e.key === 'ArrowLeft') changePage(mode === 'swipe_rtl' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSwipeMode, mode, changePage]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (
        !isOnLastPage ||
        !nextChapter ||
        settingsOpen ||
        zoom > 1 ||
        e.touches.length !== 1
      ) {
        return;
      }
      const start = touchStartRef.current;
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) {
        setNextPullProgress(0);
        return;
      }
      const forwardDx = mode === 'swipe_rtl' ? dx : -dx;
      if (forwardDx <= 12) {
        setNextPullProgress(0);
        return;
      }
      setNextPullProgress(
        Math.min(1, (forwardDx - 12) / (SWIPE_NEXT_CHAPTER_THRESHOLD - 12))
      );
    },
    [isOnLastPage, nextChapter, settingsOpen, zoom, mode]
  );

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      const touch = e.changedTouches[0];
      if (!start || !touch) {
        setNextPullProgress(0);
        return;
      }
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.4) {
        setNextPullProgress(0);
        return;
      }
      const swipedLeft = dx < 0;
      const delta = mode === 'swipe_rtl' ? (swipedLeft ? -1 : 1) : swipedLeft ? 1 : -1;
      if (delta === 1 && isOnLastPage && nextChapter) {
        if (!settingsOpen && zoom <= 1 && Math.abs(dx) >= SWIPE_NEXT_CHAPTER_THRESHOLD) {
          goToNextChapter();
        } else {
          setNextPullProgress(0);
        }
        return;
      }
      setNextPullProgress(0);
      changePage(delta);
    },
    [mode, changePage, isOnLastPage, nextChapter, settingsOpen, zoom, goToNextChapter]
  );

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
    setNextPullProgress(0);
  }, []);

  const handleModeChange = useCallback(
    (nextMode: ReadingMode) => {
      setMode(nextMode);
      if (nextMode !== 'strip') {
        setAutoScroll(false);
        window.scrollTo({ top: 0 });
      }
    },
    [setMode]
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

  return (
    <div className="min-h-screen flex flex-col bg-[#faf9f7] text-zinc-900 dark:bg-[#111114] dark:text-zinc-100 amoled:bg-black amoled:text-zinc-50 transition-colors">
      {/* Compact Sticky Reader Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#111114]/95 amoled:bg-black/95 backdrop-blur border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 transition-colors">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={id ? `/manga/${encodeURIComponent(id)}` : '/'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:text-white dark:bg-zinc-900 dark:hover:bg-zinc-800 amoled:bg-[#0e0e11] amoled:hover:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 shrink-0 whitespace-nowrap transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Series</span>
            </Link>

            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-zinc-950 dark:text-white truncate">
                {chapterData?.title || 'Loading...'}
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono-nums">
                {chapterData?.currentChapter || ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {chapterOrder.length > 0 && (
              <select
                value={ch || ''}
                onChange={(e) => goToChapter(e.target.value)}
                aria-label="Select chapter"
                className="max-w-[140px] sm:max-w-[210px] px-2.5 py-1.5 text-xs bg-white border border-zinc-300 text-zinc-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 amoled:bg-black amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-rose-500"
              >
                {chapterOrder.map((opt, idx) => (
                  <option key={`${opt.id}-${idx}`} value={opt.id}>
                    {opt.name}
                  </option>
                ))}
              </select>
            )}

            <div ref={settingsRef} className="relative">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-expanded={settingsOpen}
                aria-haspopup="dialog"
                aria-label="Reader settings"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                  settingsOpen
                    ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white text-zinc-700 border-zinc-300 hover:text-zinc-950 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:border-zinc-700 dark:hover:text-white amoled:bg-black amoled:border-zinc-800'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Settings</span>
              </button>

              {settingsOpen && (
                <div
                  role="dialog"
                  aria-label="Reader settings"
                  className="absolute right-0 mt-2 w-72 sm:w-80 bg-white dark:bg-[#18181b] amoled:bg-[#050507] border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 rounded-xl shadow-2xl p-4 space-y-4 z-50"
                >
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-2.5">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Reader Settings
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      aria-label="Close settings"
                      className="p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 rounded-md cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Reading Mode */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      Reading Mode
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'strip', label: 'Scroll', icon: ScrollText },
                          { id: 'swipe_ltr', label: 'Swipe L→R', icon: Columns2 },
                          { id: 'swipe_rtl', label: 'Swipe R→L', icon: Columns2 },
                        ] as Array<{ id: ReadingMode; label: string; icon: typeof ScrollText }>
                      ).map(({ id: modeId, label, icon: Icon }) => {
                        const active = mode === modeId;
                        return (
                          <button
                            key={modeId}
                            type="button"
                            onClick={() => handleModeChange(modeId)}
                            className={`flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-600'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span className="whitespace-nowrap">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Page Width */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      Page Width
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'compact', label: 'Compact' },
                          { id: 'standard', label: 'Standard' },
                          { id: 'wide', label: 'Wide' },
                          { id: 'full', label: 'Full' },
                        ] as Array<{ id: PageWidth; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setWidth(opt.id)}
                          className={`py-1.5 px-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            width === opt.id
                              ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                              : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-300 dark:border-zinc-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Image Fit (Swipe modes) */}
                  {isSwipeMode && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Image Fit
                      </span>
                      <button
                        type="button"
                        onClick={() => setFitMode(fitMode === 'height' ? 'width' : 'height')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-800 rounded-lg hover:border-zinc-400 transition-colors cursor-pointer"
                      >
                        {fitMode === 'height' ? (
                          <>
                            <Maximize2 className="w-3.5 h-3.5" />
                            <span>Fit Height</span>
                          </>
                        ) : (
                          <>
                            <Minimize2 className="w-3.5 h-3.5" />
                            <span>Fit Width</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {/* Zoom */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      Zoom
                    </span>
                    <div className="inline-flex items-center bg-zinc-50 border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-800 rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setZoom(zoom - 0.15)}
                        disabled={zoom <= 0.75}
                        aria-label="Zoom out"
                        className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={resetZoom}
                        title="Reset zoom"
                        className="px-2.5 text-[11px] font-mono-nums font-semibold text-zinc-800 dark:text-zinc-100 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        {Math.round(zoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoom(zoom + 0.15)}
                        disabled={zoom >= 2}
                        aria-label="Zoom in"
                        className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:text-white dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Auto Scroll Toggle Switch */}
                  <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                          Auto Scroll
                        </p>
                        <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                          {mode === 'strip'
                            ? 'Show floating auto-scroll control'
                            : 'Available in Scroll mode'}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoScrollEnabled}
                        aria-label="Toggle auto scroll"
                        onClick={() => setAutoScrollEnabled(!autoScrollEnabled)}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          autoScrollEnabled ? 'bg-rose-600' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                            autoScrollEnabled ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>

                    {autoScrollEnabled && mode === 'strip' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                          Scroll Speed
                        </span>
                        <div className="inline-flex items-center gap-1">
                          {AUTO_SCROLL_SPEEDS.map((spd) => (
                            <button
                              key={spd}
                              type="button"
                              onClick={() => setAutoScrollSpeed(spd)}
                              className={`px-2 py-1 text-[10px] font-mono-nums font-semibold rounded-md border transition-colors cursor-pointer ${
                                autoScrollSpeed === spd
                                  ? 'bg-zinc-950 text-white border-zinc-950 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                                  : 'bg-zinc-50 text-zinc-600 border-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:border-zinc-800'
                              }`}
                            >
                              {spd}x
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <ThemeToggle variant="dropdown" compact />
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center px-2 sm:px-4 py-6">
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
                    loading={idx < 4 ? 'eager' : 'lazy'}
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

            {/* Floating Auto-Scroll Bar for vertical strip / manhwa reading */}
            {autoScrollEnabled && (
              <div className="fixed bottom-4 right-4 z-30 flex items-center gap-1.5 bg-white/95 dark:bg-[#18181b]/95 amoled:bg-black/95 backdrop-blur border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 rounded-full px-2.5 py-1.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => setAutoScroll((prev) => !prev)}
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
          <div className={`w-full ${widthClass} flex flex-col items-center gap-4`}>
            <div
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handleTouchCancel}
              className={`relative w-full shrink-0 bg-zinc-100 dark:bg-zinc-900 amoled:bg-black border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 rounded-lg touch-pan-y ${
                zoom > 1 ? 'overflow-x-auto overflow-y-hidden' : 'overflow-hidden'
              }`}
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

        {/* End-of-Chapter Navigation */}
        {!loading && !error && (
          <div className={`w-full ${widthClass} mt-8 pt-6 border-t border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 space-y-3`}>
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                disabled={!prevChapter}
                onClick={() => prevChapter && goToChapter(prevChapter.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white hover:bg-zinc-100 border border-zinc-300 text-zinc-900 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 amoled:bg-black amoled:hover:bg-zinc-900 amoled:border-zinc-800 rounded-lg disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous Chapter</span>
              </button>

              <button
                type="button"
                disabled={!nextChapter}
                onClick={() => nextChapter && goToChapter(nextChapter.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap transition-colors"
              >
                <span>Next Chapter</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            {nextChapter && (
              <p className="text-center text-[11px] text-zinc-400 dark:text-zinc-500">
                {isSwipeMode
                  ? `Swipe forward or keep scrolling on the last page for ${nextChapter.name}`
                  : `Keep scrolling past the end for ${nextChapter.name}`}
              </p>
            )}
          </div>
        )}

        {/* Transient Next-Chapter Scroll / Swipe Progress Indicator */}
        {!loading && !error && nextChapter && nextPullProgress > 0.05 && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-12 left-1/2 -translate-x-1/2 z-30 pointer-events-none w-56 max-w-[calc(100vw-2rem)] bg-white/95 dark:bg-[#18181b]/95 amoled:bg-black/95 backdrop-blur border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 shadow-lg space-y-1.5"
          >
            <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 truncate text-center">
              {nextPullProgress >= 1
                ? `Opening ${nextChapter.name}...`
                : `Next: ${nextChapter.name}`}
            </p>
            <div className="h-1 w-full bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-rose-600 transition-[width] duration-75"
                style={{ width: `${Math.min(100, Math.round(nextPullProgress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {/* Fixed Bottom-Center Page Counter */}
        {!loading && !error && totalPages > 0 && (
          <div
            aria-label={`Page ${activePageIndex + 1} of ${totalPages}`}
            style={{
              WebkitTextStroke: '1.5px #000',
              paintOrder: 'stroke fill',
              textShadow: '0 1px 2px rgba(0, 0, 0, 0.85)',
            }}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none text-sm font-mono-nums font-bold text-white tracking-wide"
          >
            {activePageIndex + 1}/{totalPages}
          </div>
        )}
      </main>
    </div>
  );
}
