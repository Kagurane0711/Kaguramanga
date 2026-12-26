import type { RefObject } from 'react';
import { Pause, Play } from 'lucide-react';
import type { AutoScrollSpeed } from '../../store/readerPrefs.ts';
import type { ChapterImageItem } from '../../types/manga.ts';
import PageLoadError from './PageLoadError.tsx';
import { AUTO_SCROLL_SPEEDS } from './ReaderSettingsPopover.tsx';
import { getPageSrc } from './readerUtils.ts';

interface StripViewProps {
  images: ChapterImageItem[];
  widthClass: string;
  zoom: number;
  failedPages: Record<number, number>;
  stripContainerRef: RefObject<HTMLDivElement | null>;
  resumeTargetPage: number | null;
  autoScrollEnabled: boolean;
  autoScroll: boolean;
  autoScrollSpeed: AutoScrollSpeed;
  onToggleAutoScroll: () => void;
  onAutoScrollSpeedChange: (speed: AutoScrollSpeed) => void;
  onImageLoad: () => void;
  onRetryPage: (idx: number) => void;
  onMarkPageFailed: (idx: number) => void;
}

export default function StripView({
  images,
  widthClass,
  zoom,
  failedPages,
  stripContainerRef,
  resumeTargetPage,
  autoScrollEnabled,
  autoScroll,
  autoScrollSpeed,
  onToggleAutoScroll,
  onAutoScrollSpeedChange,
  onImageLoad,
  onRetryPage,
  onMarkPageFailed,
}: StripViewProps) {
  return (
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
          if ((failedPages[idx] || 0) < 0) {
            return (
              <PageLoadError
                key={`${img.image}-${idx}-err`}
                logicalPage={logicalIdx}
                pageNumber={logicalIdx + 1}
                onRetry={() => onRetryPage(idx)}
                compact
              />
            );
          }
          return (
            <img
              key={`${img.image}-${idx}-${failedPages[idx] || 0}`}
              data-logical-page={logicalIdx}
              src={getPageSrc(img.image, failedPages[idx] || 0)}
              alt={img.title || `Page ${logicalIdx + 1}`}
              width={img.width}
              height={img.height}
              style={
                img.width && img.height
                  ? { aspectRatio: `${img.width} / ${img.height}` }
                  : undefined
              }
              loading={
                idx < 4 ||
                (resumeTargetPage !== null && Math.abs(logicalIdx - resumeTargetPage) <= 1)
                  ? 'eager'
                  : 'lazy'
              }
              decoding="async"
              fetchPriority={idx === 0 ? 'high' : undefined}
              referrerPolicy="no-referrer"
              onLoad={onImageLoad}
              onError={() => onMarkPageFailed(idx)}
              className="w-full h-auto block select-none bg-zinc-100 dark:bg-zinc-900 amoled:bg-black"
            />
          );
        })}
      </div>

      {autoScrollEnabled && (
        <div className="fixed bottom-4 right-4 z-30 flex items-center gap-1.5 bg-white/95 dark:bg-[#18181b]/95 amoled:bg-black/95 backdrop-blur border border-zinc-200 dark:border-zinc-800 amoled:border-zinc-800 rounded-full px-2.5 py-1.5 shadow-lg">
          <button
            type="button"
            onClick={onToggleAutoScroll}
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
            onChange={(e) => onAutoScrollSpeedChange(Number(e.target.value) as AutoScrollSpeed)}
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
  );
}
