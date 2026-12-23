import { useCallback, useEffect, useRef, useState, type TouchEvent as ReactTouchEvent } from 'react';
import type { ReadingMode } from '../../store/readerPrefs.ts';
import type { ChapterIdOption } from '../../types/manga.ts';

const SCROLL_WHEEL_THRESHOLD = 420;
const WHEEL_RESET_MS = 1200;
const TOUCH_PULL_UP_THRESHOLD = 110;
const SWIPE_NEXT_CHAPTER_THRESHOLD = 85;
const BOTTOM_SETTLE_MS = 200;

interface UseNextChapterGestureOptions {
  loading: boolean;
  error: string | null;
  mode: ReadingMode;
  isSwipeMode: boolean;
  isOnLastPage: boolean;
  logicalPageCount: number;
  nextChapter: ChapterIdOption | null;
  settingsOpen: boolean;
  zoom: number;
  onGoToChapter: (chapterId: string) => void;
  onChangePage: (delta: number) => void;
}

export function useNextChapterGesture({
  loading,
  error,
  mode,
  isSwipeMode,
  isOnLastPage,
  logicalPageCount,
  nextChapter,
  settingsOpen,
  zoom,
  onGoToChapter,
  onChangePage,
}: UseNextChapterGestureOptions) {
  const [nextPullProgress, setNextPullProgress] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const advancingRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const bottomReachedAtRef = useRef<number | null>(null);
  const stripTouchStartRef = useRef<{ y: number; atBottom: boolean } | null>(null);

  const resetNextPull = useCallback(() => {
    wheelAccumRef.current = 0;
    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = null;
    }
    setNextPullProgress((prev) => (prev === 0 ? prev : 0));
  }, []);

  const resetGestureState = useCallback(() => {
    advancingRef.current = false;
    bottomReachedAtRef.current = null;
    stripTouchStartRef.current = null;
    resetNextPull();
  }, [resetNextPull]);

  const goToNextChapter = useCallback(() => {
    if (!nextChapter || advancingRef.current) return;
    advancingRef.current = true;
    resetNextPull();
    onGoToChapter(nextChapter.id);
  }, [nextChapter, onGoToChapter, resetNextPull]);

  // Reset pull state if user leaves the last page, switches modes, or opens Settings
  useEffect(() => {
    if (!isOnLastPage || !nextChapter || settingsOpen) {
      resetNextPull();
      bottomReachedAtRef.current = null;
    }
  }, [isOnLastPage, nextChapter, settingsOpen, mode, resetNextPull]);

  // Scroll/pull-up past the bottom of the last page to advance to the next chapter
  useEffect(() => {
    if (loading || error || !nextChapter || settingsOpen || logicalPageCount === 0) {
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
      setNextPullProgress(wheelAccumRef.current / SCROLL_WHEEL_THRESHOLD);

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
    logicalPageCount,
    mode,
    isSwipeMode,
    isOnLastPage,
    resetNextPull,
    goToNextChapter,
  ]);

  const handleTouchStart = useCallback((e: ReactTouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchMove = useCallback(
    (e: ReactTouchEvent) => {
      if (!isOnLastPage || !nextChapter || settingsOpen || zoom > 1 || e.touches.length !== 1) {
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
    (e: ReactTouchEvent) => {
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
      onChangePage(delta);
    },
    [mode, onChangePage, isOnLastPage, nextChapter, settingsOpen, zoom, goToNextChapter]
  );

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
    setNextPullProgress(0);
  }, []);

  return {
    nextPullProgress,
    resetGestureState,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  };
}
