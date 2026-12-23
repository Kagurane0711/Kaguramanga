import { useCallback, useEffect, useRef, useState } from 'react';
import type { AutoScrollSpeed, ReadingMode } from '../../store/readerPrefs.ts';

interface UseAutoScrollOptions {
  enabled: boolean;
  mode: ReadingMode;
  speed: AutoScrollSpeed;
  loading: boolean;
  error: string | null;
}

export function useAutoScroll({ enabled, mode, speed, loading, error }: UseAutoScrollOptions) {
  const [autoScroll, setAutoScroll] = useState(false);
  const rafRef = useRef<number | null>(null);
  const remainderRef = useRef(0);

  const stopAutoScroll = useCallback(() => {
    setAutoScroll(false);
  }, []);

  const toggleAutoScroll = useCallback(() => {
    setAutoScroll((prev) => !prev);
  }, []);

  // Stop active auto-scrolling immediately if disabled in Settings
  useEffect(() => {
    if (!enabled && autoScroll) {
      setAutoScroll(false);
    }
  }, [enabled, autoScroll]);

  // Smooth auto-scroll loop for vertical strip / manhwa mode
  useEffect(() => {
    if (!autoScroll || !enabled || mode !== 'strip' || loading || error) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    let lastTime = performance.now();
    const pxPerSecond = speed * 42;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY >= maxScroll - 2) {
        setAutoScroll(false);
        return;
      }

      const delta = pxPerSecond * dt + remainderRef.current;
      const wholePx = Math.floor(delta);
      remainderRef.current = delta - wholePx;
      if (wholePx > 0) {
        window.scrollBy({ top: wholePx, behavior: 'auto' });
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [autoScroll, enabled, mode, speed, loading, error]);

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

  return { autoScroll, stopAutoScroll, toggleAutoScroll };
}
