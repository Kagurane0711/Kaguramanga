import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import type { ReadingMode } from '../../store/readerPrefs.ts';
import type { ChapterIdOption } from '../../types/manga.ts';

const SCROLL_WHEEL_THRESHOLD = 420;
const WHEEL_RESET_MS = 1200;
const TOUCH_PULL_THRESHOLD = 110;
const SWIPE_CHAPTER_THRESHOLD = 85;
const EDGE_SETTLE_MS = 200;

interface UseNextChapterGestureOptions {
  loading: boolean;
  error: string | null;
  mode: ReadingMode;
  isSwipeMode: boolean;
  isOnFirstPage: boolean;
  isOnLastPage: boolean;
  logicalPageCount: number;
  prevChapter: ChapterIdOption | null;
  nextChapter: ChapterIdOption | null;
  settingsOpen: boolean;
  zoom: number;
  resumePendingRef?: RefObject<number | null>;
  onGoToChapter: (chapterId: string) => void;
  onChangePage: (delta: number) => void;
}

export function useNextChapterGesture({
  loading,
  error,
  mode,
  isSwipeMode,
  isOnFirstPage,
  isOnLastPage,
  logicalPageCount,
  prevChapter,
  nextChapter,
  settingsOpen,
  zoom,
  resumePendingRef,
  onGoToChapter,
  onChangePage,
}: UseNextChapterGestureOptions) {
  const [nextPullProgress, setNextPullProgress] = useState(0);
  const [prevPullProgress, setPrevPullProgress] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const advancingRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const wheelDirRef = useRef<-1 | 0 | 1>(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const topReachedAtRef = useRef<number | null>(null);
  const bottomReachedAtRef = useRef<number | null>(null);
  const stripTouchStartRef = useRef<{
    y: number;
    atTop: boolean;
    atBottom: boolean;
  } | null>(null);

  const resetPullProgress = useCallback(() => {
    wheelAccumRef.current = 0;
    wheelDirRef.current = 0;
    if (wheelResetTimerRef.current !== null) {
      window.clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = null;
    }
    setNextPullProgress((prev) => (prev === 0 ? prev : 0));
    setPrevPullProgress((prev) => (prev === 0 ? prev : 0));
  }, []);

  const resetGestureState = useCallback(() => {
    advancingRef.current = false;
    topReachedAtRef.current = null;
    bottomReachedAtRef.current = null;
    stripTouchStartRef.current = null;
    resetPullProgress();
  }, [resetPullProgress]);

  const goToAdjacentChapter = useCallback(
    (chapter: ChapterIdOption | null) => {
      if (!chapter || advancingRef.current) return;
      advancingRef.current = true;
      resetPullProgress();
      onGoToChapter(chapter.id);
    },
    [onGoToChapter, resetPullProgress]
  );

  // Reset pull state if user switches modes, opens Settings, or has no adjacent chapters
  useEffect(() => {
    if (settingsOpen || (!nextChapter && !prevChapter)) {
      resetPullProgress();
      topReachedAtRef.current = null;
      bottomReachedAtRef.current = null;
      return;
    }
    if (!isOnLastPage || !nextChapter) {
      setNextPullProgress((prev) => (prev === 0 ? prev : 0));
      bottomReachedAtRef.current = null;
      if (wheelDirRef.current === 1) {
        wheelAccumRef.current = 0;
        wheelDirRef.current = 0;
      }
    }
    if (!isOnFirstPage || !prevChapter) {
      setPrevPullProgress((prev) => (prev === 0 ? prev : 0));
      topReachedAtRef.current = null;
      if (wheelDirRef.current === -1) {
        wheelAccumRef.current = 0;
        wheelDirRef.current = 0;
      }
    }
  }, [isOnFirstPage, isOnLastPage, prevChapter, nextChapter, settingsOpen, mode, resetPullProgress]);

  // Scroll/pull past top for previous chapter or past bottom for next chapter
  useEffect(() => {
    if (loading || error || (!nextChapter && !prevChapter) || settingsOpen || logicalPageCount === 0) {
      return;
    }

    const isAtTop = () => window.scrollY <= 8;
    const isAtBottom = () => {
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      return maxScroll <= 8 || window.scrollY >= maxScroll - 8;
    };

    const scheduleWheelReset = () => {
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
        wheelDirRef.current = 0;
        wheelResetTimerRef.current = null;
        setNextPullProgress(0);
        setPrevPullProgress(0);
      }, WHEEL_RESET_MS);
    };

    const onScrollCheck = () => {
      const atTop = isAtTop();
      const atBottom = isAtBottom();

      if (atTop) {
        if (topReachedAtRef.current === null) {
          topReachedAtRef.current = Date.now();
        }
      } else {
        topReachedAtRef.current = null;
        if (wheelDirRef.current === -1) {
          wheelAccumRef.current = 0;
          wheelDirRef.current = 0;
          setPrevPullProgress((prev) => (prev === 0 ? prev : 0));
        }
      }

      if (atBottom) {
        if (bottomReachedAtRef.current === null) {
          bottomReachedAtRef.current = Date.now();
        }
      } else {
        bottomReachedAtRef.current = null;
        if (wheelDirRef.current === 1) {
          wheelAccumRef.current = 0;
          wheelDirRef.current = 0;
          setNextPullProgress((prev) => (prev === 0 ? prev : 0));
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (advancingRef.current) return;
      if (resumePendingRef?.current !== null && resumePendingRef?.current !== undefined) return;

      const deltaY =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
            ? e.deltaY * window.innerHeight
            : e.deltaY;
      if (deltaY === 0) return;

      if (deltaY > 0) {
        if (wheelDirRef.current === -1) {
          wheelAccumRef.current = 0;
          wheelDirRef.current = 0;
          setPrevPullProgress((prev) => (prev === 0 ? prev : 0));
        }
        if (!nextChapter || (isSwipeMode && !isOnLastPage)) return;
        if (!isAtBottom()) {
          bottomReachedAtRef.current = null;
          return;
        }
        const now = Date.now();
        if (bottomReachedAtRef.current === null) {
          bottomReachedAtRef.current = now;
          return;
        }
        if (now - bottomReachedAtRef.current < EDGE_SETTLE_MS) return;

        wheelDirRef.current = 1;
        wheelAccumRef.current = Math.min(SCROLL_WHEEL_THRESHOLD, wheelAccumRef.current + deltaY);
        setNextPullProgress(wheelAccumRef.current / SCROLL_WHEEL_THRESHOLD);
        scheduleWheelReset();
        if (wheelAccumRef.current >= SCROLL_WHEEL_THRESHOLD) {
          goToAdjacentChapter(nextChapter);
        }
      } else {
        if (wheelDirRef.current === 1) {
          wheelAccumRef.current = 0;
          wheelDirRef.current = 0;
          setNextPullProgress((prev) => (prev === 0 ? prev : 0));
        }
        if (!prevChapter || (isSwipeMode && !isOnFirstPage)) return;
        if (!isAtTop()) {
          topReachedAtRef.current = null;
          return;
        }
        const now = Date.now();
        if (topReachedAtRef.current === null) {
          topReachedAtRef.current = now;
          return;
        }
        if (now - topReachedAtRef.current < EDGE_SETTLE_MS) return;

        wheelDirRef.current = -1;
        wheelAccumRef.current = Math.min(SCROLL_WHEEL_THRESHOLD, wheelAccumRef.current + Math.abs(deltaY));
        setPrevPullProgress(wheelAccumRef.current / SCROLL_WHEEL_THRESHOLD);
        scheduleWheelReset();
        if (wheelAccumRef.current >= SCROLL_WHEEL_THRESHOLD) {
          goToAdjacentChapter(prevChapter);
        }
      }
    };

    const onStripTouchStart = (e: TouchEvent) => {
      if (mode !== 'strip' || e.touches.length !== 1) return;
      const touch = e.touches[0];
      stripTouchStartRef.current = {
        y: touch.clientY,
        atTop: isAtTop(),
        atBottom: isAtBottom(),
      };
    };

    const onStripTouchMove = (e: TouchEvent) => {
      if (mode !== 'strip' || advancingRef.current || e.touches.length !== 1) return;
      if (resumePendingRef?.current !== null && resumePendingRef?.current !== undefined) return;
      const start = stripTouchStartRef.current;
      if (!start) return;

      const dy = start.y - e.touches[0].clientY;
      if (dy > 12 && start.atBottom && nextChapter) {
        if (!isAtBottom()) {
          stripTouchStartRef.current = { ...start, atBottom: false };
          setNextPullProgress(0);
          return;
        }
        setPrevPullProgress(0);
        setNextPullProgress(Math.min(1, (dy - 12) / TOUCH_PULL_THRESHOLD));
      } else if (dy < -12 && start.atTop && prevChapter) {
        if (!isAtTop()) {
          stripTouchStartRef.current = { ...start, atTop: false };
          setPrevPullProgress(0);
          return;
        }
        setNextPullProgress(0);
        setPrevPullProgress(Math.min(1, (-dy - 12) / TOUCH_PULL_THRESHOLD));
      } else {
        setNextPullProgress(0);
        setPrevPullProgress(0);
      }
    };

    const onStripTouchEnd = (e: TouchEvent) => {
      if (mode !== 'strip') return;
      const start = stripTouchStartRef.current;
      stripTouchStartRef.current = null;
      const touch = e.changedTouches[0];
      if (!start || !touch || (resumePendingRef?.current !== null && resumePendingRef?.current !== undefined)) {
        setNextPullProgress(0);
        setPrevPullProgress(0);
        return;
      }
      const dy = start.y - touch.clientY;
      if (start.atBottom && nextChapter && dy - 12 >= TOUCH_PULL_THRESHOLD && isAtBottom()) {
        goToAdjacentChapter(nextChapter);
      } else if (start.atTop && prevChapter && -dy - 12 >= TOUCH_PULL_THRESHOLD && isAtTop()) {
        goToAdjacentChapter(prevChapter);
      } else {
        setNextPullProgress(0);
        setPrevPullProgress(0);
      }
    };

    const onStripTouchCancel = () => {
      stripTouchStartRef.current = null;
      setNextPullProgress(0);
      setPrevPullProgress(0);
    };

    // Initialize edge timestamps if already at top/bottom (e.g. short chapter)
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
    prevChapter,
    nextChapter,
    settingsOpen,
    logicalPageCount,
    mode,
    isSwipeMode,
    isOnFirstPage,
    isOnLastPage,
    resumePendingRef,
    goToAdjacentChapter,
  ]);

  const handleTouchStart = useCallback((e: ReactTouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchMove = useCallback(
    (e: ReactTouchEvent) => {
      if (settingsOpen || zoom > 1 || e.touches.length !== 1) {
        return;
      }
      const start = touchStartRef.current;
      const touch = e.touches[0];
      if (!start || !touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) {
        setNextPullProgress(0);
        setPrevPullProgress(0);
        return;
      }
      const forwardDx = mode === 'swipe_rtl' ? dx : -dx;
      if (forwardDx > 12 && isOnLastPage && nextChapter) {
        setPrevPullProgress(0);
        setNextPullProgress(
          Math.min(1, (forwardDx - 12) / (SWIPE_CHAPTER_THRESHOLD - 12))
        );
      } else if (forwardDx < -12 && isOnFirstPage && prevChapter) {
        setNextPullProgress(0);
        setPrevPullProgress(
          Math.min(1, (-forwardDx - 12) / (SWIPE_CHAPTER_THRESHOLD - 12))
        );
      } else {
        setNextPullProgress(0);
        setPrevPullProgress(0);
      }
    },
    [isOnFirstPage, isOnLastPage, prevChapter, nextChapter, settingsOpen, zoom, mode]
  );

  const handleTouchEnd = useCallback(
    (e: ReactTouchEvent) => {
      const start = touchStartRef.current;
      touchStartRef.current = null;
      const touch = e.changedTouches[0];
      if (!start || !touch) {
        setNextPullProgress(0);
        setPrevPullProgress(0);
        return;
      }
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.4) {
        setNextPullProgress(0);
        setPrevPullProgress(0);
        return;
      }
      const swipedLeft = dx < 0;
      const delta = mode === 'swipe_rtl' ? (swipedLeft ? -1 : 1) : swipedLeft ? 1 : -1;
      if (delta === 1 && isOnLastPage && nextChapter) {
        if (!settingsOpen && zoom <= 1 && Math.abs(dx) >= SWIPE_CHAPTER_THRESHOLD) {
          goToAdjacentChapter(nextChapter);
        } else {
          setNextPullProgress(0);
        }
        return;
      }
      if (delta === -1 && isOnFirstPage && prevChapter) {
        if (!settingsOpen && zoom <= 1 && Math.abs(dx) >= SWIPE_CHAPTER_THRESHOLD) {
          goToAdjacentChapter(prevChapter);
        } else {
          setPrevPullProgress(0);
        }
        return;
      }
      setNextPullProgress(0);
      setPrevPullProgress(0);
      onChangePage(delta);
    },
    [
      mode,
      onChangePage,
      isOnFirstPage,
      isOnLastPage,
      prevChapter,
      nextChapter,
      settingsOpen,
      zoom,
      goToAdjacentChapter,
    ]
  );

  const handleTouchCancel = useCallback(() => {
    touchStartRef.current = null;
    setNextPullProgress(0);
    setPrevPullProgress(0);
  }, []);

  return {
    prevPullProgress,
    nextPullProgress,
    resetGestureState,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  };
}
