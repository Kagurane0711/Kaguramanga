import { Link } from 'react-router-dom';
import { ChevronLeft, Maximize } from 'lucide-react';
import ThemeToggle from '../ThemeToggle.tsx';
import type { AutoScrollSpeed, PageWidth, ReadingMode } from '../../store/readerPrefs.ts';
import type { ChapterIdOption } from '../../types/manga.ts';
import ReaderSettingsPopover from './ReaderSettingsPopover.tsx';

interface ReaderTopBarProps {
  mangaId?: string;
  chapterId?: string;
  title?: string;
  currentChapter?: string;
  chapterOrder: ChapterIdOption[];
  onGoToChapter: (chapterId: string) => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onCloseSettings: () => void;
  mode: ReadingMode;
  onModeChange: (nextMode: ReadingMode) => void;
  width: PageWidth;
  onWidthChange: (nextWidth: PageWidth) => void;
  fitMode: 'height' | 'width';
  onFitModeChange: (nextFit: 'height' | 'width') => void;
  zoom: number;
  onZoomChange: (nextZoom: number) => void;
  onResetZoom: () => void;
  currentPage: number;
  totalPages: number;
  onJumpToPage: (pageNumber: number) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  autoScrollEnabled: boolean;
  onAutoScrollEnabledChange: (enabled: boolean) => void;
  autoScrollSpeed: AutoScrollSpeed;
  onAutoScrollSpeedChange: (speed: AutoScrollSpeed) => void;
}

export default function ReaderTopBar({
  mangaId,
  chapterId,
  title,
  currentChapter,
  chapterOrder,
  onGoToChapter,
  settingsOpen,
  onToggleSettings,
  onCloseSettings,
  mode,
  onModeChange,
  width,
  onWidthChange,
  fitMode,
  onFitModeChange,
  zoom,
  onZoomChange,
  onResetZoom,
  currentPage,
  totalPages,
  onJumpToPage,
  isFullscreen,
  onToggleFullscreen,
  autoScrollEnabled,
  onAutoScrollEnabledChange,
  autoScrollSpeed,
  onAutoScrollSpeedChange,
}: ReaderTopBarProps) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#111114]/95 amoled:bg-black/95 backdrop-blur border-b border-zinc-200 dark:border-zinc-800 amoled:border-zinc-900 transition-colors">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={mangaId ? `/manga/${encodeURIComponent(mangaId)}` : '/'}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:text-white dark:bg-zinc-900 dark:hover:bg-zinc-800 amoled:bg-[#0e0e11] amoled:hover:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 shrink-0 whitespace-nowrap transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Series</span>
          </Link>

          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-zinc-950 dark:text-white truncate">
              {title || 'Loading...'}
            </p>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate font-mono-nums">
              {currentChapter || ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {chapterOrder.length > 0 && (
            <select
              value={chapterId || ''}
              onChange={(e) => onGoToChapter(e.target.value)}
              aria-label="Select chapter"
              className="max-w-[120px] sm:max-w-[210px] px-2.5 py-1.5 text-xs bg-white border border-zinc-300 text-zinc-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 amoled:bg-black amoled:border-zinc-800 rounded-lg focus:outline-none focus:border-rose-500"
            >
              {chapterOrder.map((opt, idx) => (
                <option key={`${opt.id}-${idx}`} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            title={isFullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)'}
            className="inline-flex items-center justify-center p-1.5 text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-300 hover:border-zinc-400 dark:bg-zinc-900 dark:text-zinc-200 dark:border-zinc-700 dark:hover:text-white amoled:bg-black amoled:border-zinc-800 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <Maximize className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <ReaderSettingsPopover
            open={settingsOpen}
            onToggle={onToggleSettings}
            onClose={onCloseSettings}
            mode={mode}
            onModeChange={onModeChange}
            width={width}
            onWidthChange={onWidthChange}
            fitMode={fitMode}
            onFitModeChange={onFitModeChange}
            zoom={zoom}
            onZoomChange={onZoomChange}
            onResetZoom={onResetZoom}
            currentPage={currentPage}
            totalPages={totalPages}
            onJumpToPage={onJumpToPage}
            isFullscreen={isFullscreen}
            onToggleFullscreen={onToggleFullscreen}
            autoScrollEnabled={autoScrollEnabled}
            onAutoScrollEnabledChange={onAutoScrollEnabledChange}
            autoScrollSpeed={autoScrollSpeed}
            onAutoScrollSpeedChange={onAutoScrollSpeedChange}
          />

          <ThemeToggle variant="dropdown" compact />
        </div>
      </div>
    </header>
  );
}
