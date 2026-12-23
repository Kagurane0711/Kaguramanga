import { useCallback, useEffect, useRef, useState } from 'react';

interface UseFullscreenOptions {
  settingsOpen: boolean;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getFullscreenElement(): Element | null {
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

/**
 * Manages reader fullscreen mode using the native Fullscreen API when available,
 * gracefully falling back to CSS immersive mode (e.g. iOS Safari / embedded panes).
 */
export function useFullscreen({ settingsOpen }: UseFullscreenOptions) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const wasNativeRef = useRef(false);
  const nativeEnteredAtRef = useRef<number | null>(null);

  const exitNative = useCallback(() => {
    const doc = document as FullscreenDocument;
    if (!getFullscreenElement()) return;
    try {
      const result = doc.exitFullscreen?.() ?? doc.webkitExitFullscreen?.();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        void (result as Promise<void>).catch(() => {});
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    wasNativeRef.current = false;
    nativeEnteredAtRef.current = null;
    setIsFullscreen(false);
    exitNative();
  }, [exitNative]);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);
    const el = document.documentElement as FullscreenElement;
    try {
      const result = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      if (result && typeof (result as Promise<void>).then === 'function') {
        void (result as Promise<void>)
          .then(() => {
            if (getFullscreenElement()) {
              wasNativeRef.current = true;
              if (nativeEnteredAtRef.current === null) {
                nativeEnteredAtRef.current = Date.now();
              }
            }
          })
          .catch(() => {
            // Stay in CSS immersive mode if browser blocks native fullscreen
            wasNativeRef.current = false;
            nativeEnteredAtRef.current = null;
          });
      } else if (getFullscreenElement()) {
        wasNativeRef.current = true;
        nativeEnteredAtRef.current = Date.now();
      }
    } catch {
      // Stay in CSS immersive mode if API throws
      wasNativeRef.current = false;
      nativeEnteredAtRef.current = null;
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen || getFullscreenElement()) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  // Keep state synchronized when user exits native fullscreen via Esc or system gesture
  useEffect(() => {
    const onFullscreenChange = () => {
      if (getFullscreenElement()) {
        wasNativeRef.current = true;
        nativeEnteredAtRef.current = Date.now();
        setIsFullscreen(true);
      } else if (wasNativeRef.current) {
        wasNativeRef.current = false;
        const enteredAt = nativeEnteredAtRef.current;
        nativeEnteredAtRef.current = null;
        // If native fullscreen was revoked almost immediately (e.g. sandboxed webview), keep immersive mode
        if (enteredAt === null || Date.now() - enteredAt >= 400) {
          setIsFullscreen(false);
        }
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
    };
  }, []);

  // Keyboard shortcuts: F toggles fullscreen; Escape exits CSS fallback fullscreen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (e.key === 'Escape' && isFullscreen && !getFullscreenElement() && !settingsOpen) {
        exitFullscreen();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, settingsOpen, toggleFullscreen, exitFullscreen]);

  // Exit native fullscreen when navigating away from the reader
  useEffect(() => {
    return () => {
      if (wasNativeRef.current && getFullscreenElement()) {
        exitNative();
      }
    };
  }, [exitNative]);

  return { isFullscreen, toggleFullscreen, exitFullscreen };
}
