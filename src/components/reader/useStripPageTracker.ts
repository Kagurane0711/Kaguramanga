import {
  useCallback,
  useEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import type { ReadingMode } from '../../store/readerPrefs.ts';

interface UseStripPageTrackerOptions {
  mode: ReadingMode;
  loading: boolean;
  error: string | null;
  logicalPageCount: number;
  failedPages: Record<number, number>;
  setPageIndex: Dispatch<SetStateAction<number>>;
  suppressMeasureRef?: RefObject<number | null>;
}

export function useStripPageTracker({
  mode,
  loading,
  error,
  logicalPageCount,
  failedPages,
  setPageIndex,
  suppressMeasureRef,
}: UseStripPageTrackerOptions) {
  const stripContainerRef = useRef<HTMLDivElement | null>(null);
  const measureRafRef = useRef<number | null>(null);

  const measureCurrentStripPage = useCallback(() => {
    if (mode !== 'strip' || logicalPageCount === 0) return;
    if (suppressMeasureRef && suppressMeasureRef.current !== null) return;
    const container = stripContainerRef.current;
    if (!container) return;

    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (window.scrollY <= 2) {
      setPageIndex((prev) => (prev === 0 ? prev : 0));
      return;
    }
    if (maxScroll > 0 && window.scrollY >= maxScroll - 4) {
      const lastIdx = logicalPageCount - 1;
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
  }, [mode, logicalPageCount, setPageIndex]);

  const scheduleStripMeasure = useCallback(() => {
    if (measureRafRef.current !== null) return;
    measureRafRef.current = requestAnimationFrame(() => {
      measureRafRef.current = null;
      measureCurrentStripPage();
    });
  }, [measureCurrentStripPage]);

  // Track the currently visible logical page while scrolling in vertical strip mode
  useEffect(() => {
    if (mode !== 'strip' || loading || error || logicalPageCount === 0) return;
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
  }, [mode, loading, error, logicalPageCount, failedPages, scheduleStripMeasure]);

  return { stripContainerRef, scheduleStripMeasure };
}
