import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ChapterIdOption } from '../../types/manga.ts';

interface ReaderEndNavProps {
  widthClass: string;
  prevChapter: ChapterIdOption | null;
  nextChapter: ChapterIdOption | null;
  isSwipeMode: boolean;
  isFullscreen?: boolean;
  prevPullProgress?: number;
  nextPullProgress: number;
  activePageIndex: number;
  totalPages: number;
  onGoToChapter: (chapterId: string) => void;
}

export default function ReaderEndNav({
  widthClass,
  prevChapter,
  nextChapter,
  isSwipeMode,
  isFullscreen = false,
  prevPullProgress = 0,
  nextPullProgress,
  activePageIndex,
  totalPages,
  onGoToChapter,
}: ReaderEndNavProps) {
  return (
    <>
      {!isFullscreen && (
        <div className={`w-full ${widthClass} mt-8 pt-6 border-t border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 space-y-3`}>
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={!prevChapter}
              onClick={() => prevChapter && onGoToChapter(prevChapter.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-white hover:bg-zinc-100 border border-zinc-300 text-zinc-900 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 amoled:bg-black amoled:hover:bg-zinc-900 amoled:border-zinc-800 rounded-lg disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous Chapter</span>
            </button>

            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter && onGoToChapter(nextChapter.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap transition-colors"
            >
              <span>Next Chapter</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {(prevChapter || nextChapter) && (
            <p className="text-center text-[11px] text-zinc-400 dark:text-zinc-500">
              {isSwipeMode
                ? prevChapter && nextChapter
                  ? 'Swipe or scroll past the first/last page to switch chapters'
                  : nextChapter
                    ? `Swipe forward or keep scrolling on the last page for ${nextChapter.name}`
                    : `Swipe back or scroll up on the first page for ${prevChapter!.name}`
                : prevChapter && nextChapter
                  ? 'Keep scrolling past the top or end to switch chapters'
                  : nextChapter
                    ? `Keep scrolling past the end for ${nextChapter.name}`
                    : `Keep scrolling past the top for ${prevChapter!.name}`}
            </p>
          )}
        </div>
      )}

      {prevChapter && prevPullProgress > 0.05 && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed ${isFullscreen ? 'top-4' : 'top-16'} left-1/2 -translate-x-1/2 z-30 pointer-events-none w-56 max-w-[calc(100vw-2rem)] bg-white/95 dark:bg-[#18181b]/95 amoled:bg-black/95 backdrop-blur border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 shadow-lg space-y-1.5`}
        >
          <p className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 truncate text-center">
            {prevPullProgress >= 1
              ? `Opening ${prevChapter.name}...`
              : `Previous: ${prevChapter.name}`}
          </p>
          <div className="h-1 w-full bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-600 transition-[width] duration-75"
              style={{ width: `${Math.min(100, Math.round(prevPullProgress * 100))}%` }}
            />
          </div>
        </div>
      )}

      {nextChapter && nextPullProgress > 0.05 && (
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

      {totalPages > 0 && (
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
    </>
  );
}
