import { useEffect } from 'react';
import type { ReadingMode } from '../../store/readerPrefs.ts';
import type { ChapterIdOption } from '../../types/manga.ts';
import { isEditableTarget } from './readerUtils.ts';

interface UseReaderShortcutsOptions {
  mode: ReadingMode;
  isSwipeMode: boolean;
  autoScrollEnabled: boolean;
  loading: boolean;
  error: string | null;
  nextChapter: ChapterIdOption | null;
  prevChapter: ChapterIdOption | null;
  onChangePage: (delta: number) => void;
  onGoToChapter: (chapterId: string) => void;
  onToggleAutoScroll: () => void;
}

export function useReaderShortcuts({
  mode,
  isSwipeMode,
  autoScrollEnabled,
  loading,
  error,
  nextChapter,
  prevChapter,
  onChangePage,
  onGoToChapter,
  onToggleAutoScroll,
}: UseReaderShortcutsOptions): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;

      if (isSwipeMode) {
        if (e.key === 'ArrowRight') {
          onChangePage(mode === 'swipe_rtl' ? -1 : 1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          onChangePage(mode === 'swipe_rtl' ? 1 : -1);
          return;
        }
      }

      if ((e.key === 'n' || e.key === 'N' || e.key === ']') && nextChapter) {
        onGoToChapter(nextChapter.id);
        return;
      }
      if ((e.key === 'p' || e.key === 'P' || e.key === '[') && prevChapter) {
        onGoToChapter(prevChapter.id);
        return;
      }
      if (e.key === ' ' && mode === 'strip' && autoScrollEnabled && !loading && !error) {
        e.preventDefault();
        onToggleAutoScroll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    isSwipeMode,
    mode,
    onChangePage,
    nextChapter,
    prevChapter,
    onGoToChapter,
    autoScrollEnabled,
    loading,
    error,
    onToggleAutoScroll,
  ]);
}
